import { type ScheduleRecord, createId, hoursBetween, nowISO, todayLocalISO } from "../types/domain"
import { supabase, supabaseConfigured } from "../lib/supabase"
import { readJSON, subscribeStorage, writeJSON } from "./storage"

const KEY = "sixstar_operations_schedules_v2"
const EVENT = "sixstar-schedules-updated"

export interface ScheduleForm {
  scheduleDate: string
  storeId: string
  employeeId: string
  shiftName: string
  startTime: string
  endTime: string
  isLeave: boolean
  leaveType: string
  note: string
}

export interface SchedulePerson {
  id: string
  name: string
  position: string
  primaryStoreId: string
  supportStoreIds: string[]
  profileId: string | null
}
export interface ShiftOption {
  id: string
  name: string
  startTime: string
  endTime: string
}
const leaveCodes: Record<string, string> = {
  休: "other",
  事: "personal",
  特: "annual",
  病: "sick",
  喪: "funeral",
  公: "official",
}
const leaveLabels = Object.fromEntries(
  Object.entries(leaveCodes).map(([label, code]) => [code, label]),
)

// Scheduling does not need salary records or employee cost rules.
export async function getSchedulePeople(): Promise<SchedulePerson[]> {
  if (!supabaseConfigured || !supabase) {
    const { getEmployees } = await import("./employees")
    return (await getEmployees())
      .filter((person) => person.status === "active")
      .map((person) => ({
        ...person,
        primaryStoreId: person.primaryStoreId ?? "",
        profileId: null,
      }))
  }
  const [people, assignments] = await Promise.all([
    supabase
      .from("employees")
      .select("id,full_name,primary_store_id,profile_id,positions(code)")
      .eq("is_active", true)
      .is("deleted_at", null)
      .order("full_name"),
    supabase
      .from("employee_store_assignments")
      .select("employee_id,store_id,start_date,end_date")
      .eq("is_active", true),
  ])
  if (people.error) throw people.error
  if (assignments.error) throw assignments.error
  return (people.data ?? []).map((person) => ({
    id: String(person.id),
    name: String(person.full_name),
    position: joinedName(
      (Array.isArray(person.positions) ? person.positions : [person.positions]).map((position) => ({
        name: position?.code,
      })),
    ),
    primaryStoreId: String(person.primary_store_id ?? ""),
    profileId: person.profile_id ? String(person.profile_id) : null,
    supportStoreIds: (assignments.data ?? [])
      .filter(
        (row) =>
          row.employee_id === person.id &&
          (!row.start_date || row.start_date <= todayLocalISO()) &&
          (!row.end_date || row.end_date >= todayLocalISO()),
      )
      .map((row) => String(row.store_id)),
  }))
}

export async function getScheduleShifts(): Promise<ShiftOption[]> {
  if (!supabaseConfigured || !supabase)
    return [
      { id: "morning", name: "早班", startTime: "08:00", endTime: "17:00" },
      { id: "evening", name: "晚班", startTime: "13:00", endTime: "22:00" },
    ]
  const { data, error } = await supabase
    .from("shifts")
    .select("id,name,default_start_time,default_end_time")
    .eq("is_active", true)
    .is("deleted_at", null)
    .order("sort_order")
  if (error) throw error
  return (data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    startTime: String(row.default_start_time ?? "").slice(0, 5),
    endTime: String(row.default_end_time ?? "").slice(0, 5),
  }))
}

function joinedName(value: unknown): string {
  if (Array.isArray(value))
    return String((value[0] as Record<string, unknown> | undefined)?.name ?? "")
  if (value && typeof value === "object")
    return String((value as Record<string, unknown>).name ?? "")
  return ""
}

const fromRow = (row: Record<string, unknown>): ScheduleRecord => ({
  id: String(row.id),
  scheduleDate: String(row.work_date),
  storeId: String(row.store_id),
  employeeId: String(row.employee_id),
  shiftName: joinedName(row.shifts) || "自訂時間",
  startTime: row.actual_start_time ? String(row.actual_start_time).slice(0, 5) : "",
  endTime: row.actual_end_time ? String(row.actual_end_time).slice(0, 5) : "",
  isLeave: Boolean(row.leave_type),
  leaveType: row.leave_type
    ? (leaveLabels[String(row.leave_type)] ?? String(row.leave_type))
    : undefined,
  note: String(row.note ?? ""),
  createdAt: String(row.created_at),
  updatedAt: String(row.updated_at),
})

export async function getSchedules(): Promise<ScheduleRecord[]> {
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("schedules")
      .select(
        "id,work_date,store_id,employee_id,shift_id,actual_start_time,actual_end_time,leave_type,note,created_at,updated_at,shifts(name)",
      )
      .is("deleted_at", null)
      .order("work_date", { ascending: false })
    if (error) throw error
    return (data ?? []).map((row) => fromRow(row as unknown as Record<string, unknown>))
  }
  return readJSON<ScheduleRecord[]>(KEY, []).sort(
    (a, b) =>
      b.scheduleDate.localeCompare(a.scheduleDate) || a.startTime.localeCompare(b.startTime),
  )
}

async function resolveShiftId(name: string): Promise<string | null> {
  if (!supabase) return null
  const cleaned = name.trim()
  if (!cleaned) return null
  const { data, error } = await supabase
    .from("shifts")
    .select("id")
    .is("deleted_at", null)
    .eq("is_active", true)
    .or(`name.eq.${cleaned},code.eq.${cleaned}`)
    .limit(1)
    .maybeSingle()
  if (error) throw error
  return data?.id ? String(data.id) : null
}

export async function saveSchedule(
  form: ScheduleForm,
  editingId?: string,
): Promise<ScheduleRecord> {
  if (!form.scheduleDate || !form.storeId || !form.employeeId)
    throw new Error("請選擇日期、門市與員工")
  const { getScheduleDaySettings } = await import("./scheduleDaySettings")
  const daySettings = await getScheduleDaySettings(form.storeId, form.scheduleDate.slice(0, 7))
  if (daySettings.some((setting) => setting.workDate === form.scheduleDate && setting.isClosed))
    throw new Error("紅底休息日不能排班，請先取消不營業設定")
  if (!form.isLeave && (!form.startTime || !form.endTime)) throw new Error("請填寫開始與結束時間")
  if (!form.isLeave && form.startTime === form.endTime) throw new Error("開始與結束時間不能相同")

  if (supabaseConfigured && supabase) {
    const { data: duplicate, error: checkError } = await supabase
      .from("schedules")
      .select("id")
      .eq("work_date", form.scheduleDate)
      .eq("employee_id", form.employeeId)
      .is("deleted_at", null)
      .maybeSingle()
    if (checkError) throw checkError
    if (duplicate && duplicate.id !== editingId) throw new Error("此員工當日已有排班或休假紀錄")
    const shiftId = form.isLeave ? null : await resolveShiftId(form.shiftName)
    const crossesMidnight =
      !form.isLeave && form.startTime && form.endTime ? form.endTime < form.startTime : false
    const payload = {
      work_date: form.scheduleDate,
      store_id: form.storeId,
      employee_id: form.employeeId,
      shift_id: shiftId,
      actual_start_time: form.isLeave ? null : form.startTime,
      actual_end_time: form.isLeave ? null : form.endTime,
      crosses_midnight: crossesMidnight,
      break_minutes: 0,
      leave_type: form.isLeave
        ? (leaveCodes[form.leaveType.trim()] ??
          (Object.values(leaveCodes).includes(form.leaveType) ? form.leaveType : "other"))
        : null,
      note: form.note.trim() || null,
    }
    const result = editingId
      ? await supabase
          .from("schedules")
          .update(payload)
          .eq("id", editingId)
          .select(
            "id,work_date,store_id,employee_id,shift_id,actual_start_time,actual_end_time,leave_type,note,created_at,updated_at,shifts(name)",
          )
          .single()
      : await supabase
          .from("schedules")
          .insert(payload)
          .select(
            "id,work_date,store_id,employee_id,shift_id,actual_start_time,actual_end_time,leave_type,note,created_at,updated_at,shifts(name)",
          )
          .single()
    if (result.error) throw result.error
    const row = fromRow(result.data as unknown as Record<string, unknown>)
    return row
  }

  const records = readJSON<ScheduleRecord[]>(KEY, [])
  const duplicate = records.find(
    (record) =>
      record.id !== editingId &&
      record.scheduleDate === form.scheduleDate &&
      record.employeeId === form.employeeId,
  )
  if (duplicate) throw new Error("此員工當日已有排班或休假紀錄")
  const index = editingId ? records.findIndex((record) => record.id === editingId) : -1
  const timestamp = nowISO()
  const record: ScheduleRecord = {
    id: editingId ?? createId("schedule"),
    scheduleDate: form.scheduleDate,
    storeId: form.storeId,
    employeeId: form.employeeId,
    shiftName: form.isLeave ? "休假" : form.shiftName.trim() || "一般班",
    startTime: form.isLeave ? "" : form.startTime,
    endTime: form.isLeave ? "" : form.endTime,
    isLeave: form.isLeave,
    leaveType: form.isLeave ? form.leaveType.trim() || "事" : undefined,
    note: form.note.trim(),
    createdAt: index >= 0 ? records[index].createdAt : timestamp,
    updatedAt: timestamp,
  }
  if (index >= 0) records[index] = record
  else records.push(record)
  writeJSON(KEY, records, EVENT)
  return record
}

export async function deleteSchedule(id: string): Promise<void> {
  if (supabaseConfigured && supabase) {
    const { error } = await supabase
      .from("schedules")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id)
    if (error) throw error
    return
  }
  writeJSON(
    KEY,
    readJSON<ScheduleRecord[]>(KEY, []).filter((record) => record.id !== id),
    EVENT,
  )
}

export function scheduleHours(record: ScheduleRecord): number {
  return record.isLeave ? 0 : hoursBetween(record.startTime, record.endTime)
}

export function subscribeSchedules(callback: () => void): () => void {
  if (supabaseConfigured && supabase) {
    const client = supabase
    const channel = client
      .channel(`schedules-watch-${Date.now()}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "schedules" }, callback)
      .subscribe()
    return () => {
      void client.removeChannel(channel)
    }
  }
  return subscribeStorage(KEY, EVENT, callback)
}

export type ScheduleImportDay = {
  date: string
  closed: boolean
  mealTime: string
  entries: (
    | { employeeId: string; kind: "shift"; startTime: string; endTime: string }
    | { employeeId: string; kind: "leave"; leaveType: string }
  )[]
  existingRecordIds: string[]
  existingSetting: { isClosed: boolean; mealTime: string } | null
}
export type ScheduleImportResult = { written: string[]; failed: string[] }

/** Server-side store scope check: store accounts may only write their own store. */
async function assertScheduleStoreAccess(storeId: string, action: "create" | "update") {
  if (!supabaseConfigured || !supabase) return
  const { data, error } = await supabase.rpc("can_access_store", {
    p_store_id: storeId,
    p_module_key: "schedule",
    p_action_key: action,
  })
  // Row-level security still guards every write if the helper is unavailable.
  if (!error && data === false)
    throw new Error(
      action === "create" ? "你只能上傳自己門市的班表" : "你沒有覆蓋這間門市既有排班的權限",
    )
}

/**
 * Writes previewed days one at a time. A day whose new rows fail is put back the
 * way it was, so a partly broken file never leaves a day half replaced.
 */
export async function importScheduleDays(
  storeId: string,
  days: ScheduleImportDay[],
): Promise<ScheduleImportResult> {
  if (!storeId) throw new Error("請先選擇門市")
  await assertScheduleStoreAccess(storeId, "create")
  if (days.some((day) => day.existingRecordIds.length))
    await assertScheduleStoreAccess(storeId, "update")
  const { saveScheduleDaySetting } = await import("./scheduleDaySettings")
  const shifts = supabaseConfigured && supabase ? await getScheduleShifts() : []
  const result: ScheduleImportResult = { written: [], failed: [] }
  for (const day of days) {
    const previous = day.existingSetting
    const settingChanged =
      day.closed !== Boolean(previous?.isClosed) ||
      Boolean(day.mealTime && day.mealTime !== previous?.mealTime)
    const setting = {
      storeId,
      workDate: day.date,
      isClosed: day.closed,
      mealTime: day.mealTime || previous?.mealTime || "",
    }
    const leaveCode = (label: string) => leaveCodes[label] ?? "other"
    if (supabaseConfigured && supabase) {
      const client = supabase
      let deleted = false
      let settingSaved = false
      try {
        if (day.existingRecordIds.length) {
          const { error } = await client
            .from("schedules")
            .update({ deleted_at: new Date().toISOString() })
            .eq("store_id", storeId)
            .in("id", day.existingRecordIds)
          if (error) throw error
          deleted = true
        }
        if (settingChanged) {
          await saveScheduleDaySetting(setting, Boolean(previous))
          settingSaved = true
        }
        if (day.entries.length) {
          const { error } = await client.from("schedules").insert(
            day.entries.map((entry) => ({
              work_date: day.date,
              store_id: storeId,
              employee_id: entry.employeeId,
              shift_id:
                entry.kind === "shift"
                  ? (shifts.find(
                      (shift) =>
                        shift.startTime === entry.startTime && shift.endTime === entry.endTime,
                    )?.id ?? null)
                  : null,
              actual_start_time: entry.kind === "shift" ? entry.startTime : null,
              actual_end_time: entry.kind === "shift" ? entry.endTime : null,
              crosses_midnight: entry.kind === "shift" && entry.endTime < entry.startTime,
              break_minutes: 0,
              leave_type: entry.kind === "leave" ? leaveCode(entry.leaveType) : null,
              note: "上傳班表",
            })),
          )
          if (error) throw error
        }
        result.written.push(day.date)
      } catch (cause) {
        if (deleted)
          await client
            .from("schedules")
            .update({ deleted_at: null })
            .eq("store_id", storeId)
            .in("id", day.existingRecordIds)
        if (settingSaved)
          await saveScheduleDaySetting(
            { storeId, workDate: day.date, isClosed: false, mealTime: "", ...previous },
            true,
          ).catch(() => undefined)
        const reason =
          cause instanceof Error
            ? cause.message
            : String((cause as { message?: string })?.message ?? cause)
        result.failed.push(`${day.date}：${reason}`)
      }
      continue
    }
    const records = readJSON<ScheduleRecord[]>(KEY, []).filter(
      (record) => !day.existingRecordIds.includes(record.id),
    )
    const timestamp = nowISO()
    for (const entry of day.entries) {
      if (
        records.some((row) => row.employeeId === entry.employeeId && row.scheduleDate === day.date)
      )
        continue
      records.push({
        id: createId("schedule"),
        scheduleDate: day.date,
        storeId,
        employeeId: entry.employeeId,
        shiftName: entry.kind === "leave" ? "休假" : "自訂時間",
        startTime: entry.kind === "shift" ? entry.startTime : "",
        endTime: entry.kind === "shift" ? entry.endTime : "",
        isLeave: entry.kind === "leave",
        leaveType: entry.kind === "leave" ? entry.leaveType : undefined,
        note: "上傳班表",
        createdAt: timestamp,
        updatedAt: timestamp,
      })
    }
    if (settingChanged) await saveScheduleDaySetting(setting, Boolean(previous))
    writeJSON(KEY, records, EVENT)
    result.written.push(day.date)
  }
  return result
}
