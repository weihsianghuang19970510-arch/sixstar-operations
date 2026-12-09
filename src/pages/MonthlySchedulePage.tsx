import { useEffect, useState } from "react"
import { ChevronLeft, ChevronRight, Save } from "lucide-react"
import {
  Field,
  PageHead,
  Panel,
  PrimaryButton,
  SecondaryButton,
  inputClass,
} from "../components/ui"
import ScheduleExportPanel from "../components/ScheduleExportPanel"
import ScheduleImportPanel from "../components/ScheduleImportPanel"
import { useModulePermissions } from "../context/PermissionContext"
import { getCurrentUser, type AppUser } from "../data/auth"
import { getStores } from "../data/settings"
import {
  deleteSchedule,
  getSchedulePeople,
  getScheduleShifts,
  getSchedules,
  importScheduleDays,
  saveSchedule,
  subscribeSchedules,
  type ScheduleForm,
  type SchedulePerson,
  type ShiftOption,
} from "../data/schedules"
import {
  getScheduleDaySettings,
  saveScheduleDaySetting,
  subscribeScheduleDaySettings,
  type ScheduleDaySetting,
} from "../data/scheduleDaySettings"
import { errorMessage } from "../lib/errors"
import { prepareScheduleExport, scheduleWeeks } from "../lib/scheduleExport"
import { monthDates } from "../lib/scheduleCalendar"
import { readJSON, writeJSON } from "../data/storage"
import { todayLocalISO, type ScheduleRecord, type Store } from "../types/domain"

const weekdays = ["一", "二", "三", "四", "五", "六", "日"]
const toForm = (row: ScheduleRecord): ScheduleForm => ({
  scheduleDate: row.scheduleDate,
  storeId: row.storeId,
  employeeId: row.employeeId,
  shiftName: row.shiftName,
  startTime: row.startTime,
  endTime: row.endTime,
  isLeave: row.isLeave,
  leaveType: row.leaveType ?? "休",
  note: row.note,
})
const newForm = (date: string, storeId: string, employeeId: string): ScheduleForm => ({
  scheduleDate: date,
  storeId,
  employeeId,
  shiftName: "自訂",
  startTime: "",
  endTime: "",
  isLeave: false,
  leaveType: "休",
  note: "",
})
type StaffShiftPreset = { shiftName: string; startTime: string; endTime: string }
const PRESET_KEY = "sixstar_schedule_staff_shift_presets_v1"
const presetKey = (storeId: string, employeeId: string) => `${storeId}:${employeeId}`
function changeMonth(date: string, amount: number) {
  const [year, month] = date.split("-").map(Number)
  const next = new Date(year, month - 1 + amount, 1)
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-01`
}

export default function MonthlySchedulePage() {
  const permissions = useModulePermissions("schedule")
  const [stores, setStores] = useState<Store[]>([]),
    [people, setPeople] = useState<SchedulePerson[]>([]),
    [shifts, setShifts] = useState<ShiftOption[]>([]),
    [records, setRecords] = useState<ScheduleRecord[]>([])
  const [user, setUser] = useState<AppUser | null>(null),
    [storeId, setStoreId] = useState(""),
    [date, setDate] = useState(todayLocalISO())
  const [drafts, setDrafts] = useState<Record<string, ScheduleForm | null>>({})
  const [daySettings, setDaySettings] = useState<ScheduleDaySetting[]>([])
  const [dayDraft, setDayDraft] = useState<ScheduleDaySetting | null>(null)
  const [presets, setPresets] = useState<Record<string, StaffShiftPreset>>(() =>
    readJSON(PRESET_KEY, {}),
  )
  const [customizing, setCustomizing] = useState<Record<string, boolean>>({})
  const [exportVersion, setExportVersion] = useState(0)
  const [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [message, setMessage] = useState("")
  useEffect(() => {
    void Promise.all([
      getStores(),
      getSchedulePeople(),
      getScheduleShifts(),
      getSchedules(),
      getCurrentUser(),
    ])
      .then(([s, p, sh, r, u]) => {
        setStores(s)
        setStoreId(s[0]?.id ?? "")
        setPeople(p)
        setShifts(sh)
        setRecords(r)
        setUser(u)
      })
      .catch((error) => setMessage(errorMessage(error, "班表載入失敗")))
      .finally(() => setLoading(false))
  }, [])
  useEffect(() => {
    if (!storeId) return
    const refresh = () =>
      void getSchedules()
        .then(setRecords)
        .catch((error) => setMessage(errorMessage(error, "班表更新失敗")))
    const unsubscribe = subscribeSchedules(refresh)
    window.addEventListener("focus", refresh)
    return () => {
      unsubscribe()
      window.removeEventListener("focus", refresh)
    }
  }, [storeId])
  const days = monthDates(date),
    month = date.slice(0, 7),
    offset = (new Date(`${days[0]}T12:00:00`).getDay() + 6) % 7
  useEffect(() => {
    if (!storeId) return
    let active = true
    const refresh = () =>
      void getScheduleDaySettings(storeId, month)
        .then((rows) => {
          if (active) setDaySettings(rows)
        })
        .catch((error) => {
          if (active) setMessage(errorMessage(error, "門市日期設定載入失敗"))
        })
    refresh()
    const unsubscribe = subscribeScheduleDaySettings(refresh)
    window.addEventListener("focus", refresh)
    return () => {
      active = false
      unsubscribe()
      window.removeEventListener("focus", refresh)
    }
  }, [storeId, month])
  const dayRecords = records.filter((row) => row.storeId === storeId && row.scheduleDate === date)
  const savedDaySetting = daySettings.find(
    (row) => row.storeId === storeId && row.workDate === date,
  )
  const currentDaySetting = dayDraft ??
    savedDaySetting ?? { storeId, workDate: date, isClosed: false, mealTime: "" }
  const roster = people.filter(
    (person) => person.primaryStoreId === storeId || person.supportStoreIds.includes(storeId),
  )
  const dailyPeople = [
    ...roster,
    ...people.filter(
      (person) =>
        dayRecords.some((row) => row.employeeId === person.id) &&
        !roster.some((member) => member.id === person.id),
    ),
  ]
  const preview = storeId
    ? prepareScheduleExport(
        storeId,
        stores.find((store) => store.id === storeId)?.name ?? "門市",
        date,
        people,
        records,
        daySettings,
      )
    : null
  const hasDrafts = Object.keys(drafts).length > 0 || dayDraft !== null
  const navigate = (nextDate: string, nextStore = storeId) => {
    if (hasDrafts && !window.confirm("當日排班與門市設定尚未儲存，確定放棄修改？")) return false
    setDrafts({})
    setDayDraft(null)
    setCustomizing({})
    setDate(nextDate)
    setStoreId(nextStore)
    setMessage("")
    return true
  }
  const updateDraft = (personId: string, value: ScheduleForm | null) =>
    setDrafts((current) => ({ ...current, [personId]: value }))
  const updatePreset = (personId: string, patch: Partial<StaffShiftPreset>) => {
    const key = presetKey(storeId, personId)
    const next = {
      ...presets,
      [key]: { ...(presets[key] ?? { shiftName: "", startTime: "", endTime: "" }), ...patch },
    }
    setPresets(next)
    writeJSON(PRESET_KEY, next)
  }
  const applyPreset = (personId: string, existing?: ScheduleRecord) => {
    if (currentDaySetting.isClosed) {
      setMessage("紅底休息日不能排班；請先取消不營業設定。")
      return
    }
    const preset = presets[presetKey(storeId, personId)]
    if (
      !preset?.shiftName ||
      !preset.startTime ||
      !preset.endTime ||
      preset.startTime === preset.endTime
    ) {
      setMessage("請先在「員工常用班別」設定此人員的班別與上下班時間。")
      return
    }
    const base =
      drafts[personId] ?? (existing ? toForm(existing) : newForm(date, storeId, personId))
    updateDraft(personId, {
      ...base,
      isLeave: false,
      shiftName: preset.shiftName,
      startTime: preset.startTime,
      endTime: preset.endTime,
    })
    setCustomizing((current) => ({ ...current, [personId]: false }))
    setMessage("")
  }
  const openCustom = (personId: string, existing?: ScheduleRecord) => {
    if (currentDaySetting.isClosed) {
      setMessage("紅底休息日不能排班；請先取消不營業設定。")
      return
    }
    updateDraft(
      personId,
      drafts[personId] ?? (existing ? toForm(existing) : newForm(date, storeId, personId)),
    )
    setCustomizing((current) => ({ ...current, [personId]: true }))
    setMessage("")
  }
  const editPreviewCell = (targetDate: string, personId?: string) => {
    if (!navigate(targetDate)) return
    if (personId) {
      const existing = records.find(
        (row) =>
          row.storeId === storeId && row.scheduleDate === targetDate && row.employeeId === personId,
      )
      if (existing ? permissions.update : permissions.create) {
        setDrafts({
          [personId]: existing ? toForm(existing) : newForm(targetDate, storeId, personId),
        })
        setCustomizing({ [personId]: true })
      }
    }
    requestAnimationFrame(() =>
      document
        .getElementById("schedule-day-editor")
        ?.scrollIntoView({ behavior: "smooth", block: "start" }),
    )
  }
  const saveDay = async () => {
    if (busy || !hasDrafts) return
    setBusy(true)
    setMessage("")
    const successful: string[] = [],
      errors: string[] = []
    let daySettingSaved = false
    const nextRecords = [...records]
    for (const [personId, form] of Object.entries(drafts)) {
      const existing = dayRecords.find((row) => row.employeeId === personId)
      const personName = people.find((person) => person.id === personId)?.name ?? "人員"
      try {
        if (form === null) {
          if (existing) {
            if (!permissions.delete) throw new Error("沒有移除權限")
            await deleteSchedule(existing.id)
            nextRecords.splice(
              nextRecords.findIndex((row) => row.id === existing.id),
              1,
            )
          }
        } else {
          if (currentDaySetting.isClosed) throw new Error("紅底休息日不能排班")
          if (existing ? !permissions.update : !permissions.create) throw new Error("沒有儲存權限")
          const saved = await saveSchedule(form, existing?.id)
          const index = nextRecords.findIndex((row) => row.id === saved.id)
          if (index >= 0) nextRecords[index] = saved
          else nextRecords.push(saved)
        }
        successful.push(personId)
      } catch (error) {
        errors.push(`${personName}：${errorMessage(error, "儲存失敗")}`)
      }
    }
    if (dayDraft) {
      try {
        if (savedDaySetting ? !permissions.update : !permissions.create)
          throw new Error("沒有修改門市日期設定的權限")
        if (
          dayDraft.isClosed &&
          nextRecords.some((row) => row.storeId === storeId && row.scheduleDate === date)
        )
          throw new Error("當日已有班次，請先移除班次後再標為紅底休息日")
        const saved = await saveScheduleDaySetting(
          { ...dayDraft, mealTime: dayDraft.isClosed ? "" : dayDraft.mealTime },
          Boolean(savedDaySetting),
        )
        const savedSettings = [saved]
        if (
          !saved.isClosed &&
          saved.mealTime !== (savedDaySetting?.mealTime ?? "") &&
          new Date(`${date}T12:00:00`).getDay() >= 1 &&
          new Date(`${date}T12:00:00`).getDay() <= 5
        ) {
          const week = scheduleWeeks(days).find((group) => group.includes(date)) ?? []
          for (const otherDate of week.slice(0, 5)) {
            if (!otherDate || otherDate === date) continue
            const existingSetting = daySettings.find(
              (row) => row.storeId === storeId && row.workDate === otherDate,
            )
            if (existingSetting?.isClosed) continue
            savedSettings.push(
              await saveScheduleDaySetting(
                { storeId, workDate: otherDate, isClosed: false, mealTime: saved.mealTime },
                Boolean(existingSetting),
              ),
            )
          }
        }
        setDaySettings((current) => [
          ...current.filter(
            (row) =>
              !savedSettings.some(
                (savedRow) =>
                  savedRow.storeId === row.storeId && savedRow.workDate === row.workDate,
              ),
          ),
          ...savedSettings,
        ])
        setDayDraft(null)
        daySettingSaved = true
      } catch (error) {
        errors.push(`門市日期設定：${errorMessage(error, "儲存失敗")}`)
      }
    }
    setRecords(nextRecords)
    if (successful.length || daySettingSaved) setExportVersion((version) => version + 1)
    setDrafts((current) =>
      Object.fromEntries(Object.entries(current).filter(([id]) => !successful.includes(id))),
    )
    setCustomizing((current) =>
      Object.fromEntries(Object.entries(current).filter(([id]) => !successful.includes(id))),
    )
    setMessage(
      `已完成 ${successful.length + Number(daySettingSaved)} 筆。${errors.length ? `未成功 ${errors.length} 筆，資料仍保留在畫面上，可修正後重試：\n${errors.join("\n")}` : "當日班表已儲存。"}`,
    )
    setBusy(false)
  }
  return (
    <div className="schedule-page">
      <PageHead
        eyebrow="SCHEDULE"
        title="門市排班"
        text="先替員工設定常用班別，再點日期套用；特殊時間按「自訂」，最後儲存當日排班。"
      />
      {message && (
        <div
          role="status"
          className="mt-4 whitespace-pre-wrap rounded-lg border border-zinc-700 p-4 text-sm text-zinc-200"
        >
          {message}
        </div>
      )}
      {loading ? (
        <p className="py-8 text-zinc-400">載入班表中…</p>
      ) : (
        <>
          {(permissions.create || permissions.update) && (
            <Panel
              className="mt-5"
              title="員工常用班別"
              subtitle="先設定每人的班別與時間。設定保存在目前裝置，當日可一鍵套用。"
            >
              <details key={`${storeId}:${roster.length}`} className="p-4">
                <summary className="text-sm text-green-400">
                  已設定{" "}
                  {
                    roster.filter((person) =>
                      Boolean(presets[presetKey(storeId, person.id)]?.shiftName),
                    ).length
                  }{" "}
                  / {roster.length} 人 · 點此展開或收起
                </summary>
                <div className="grid gap-3 pt-4 lg:grid-cols-2">
                  {roster.map((person) => {
                    const preset = presets[presetKey(storeId, person.id)] ?? {
                      shiftName: "",
                      startTime: "",
                      endTime: "",
                    }
                    return (
                      <div className="rounded-lg border border-zinc-800 p-4" key={person.id}>
                        <div className="mb-3 font-medium text-white">
                          {person.name}
                          {person.position === "manager" && (
                            <span className="ml-2 text-xs text-green-400">店長</span>
                          )}
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field label="常用班別">
                            <select
                              className={inputClass}
                              value={preset.shiftName}
                              disabled={busy}
                              onChange={(event) => {
                                const shift = shifts.find(
                                  (item) => item.name === event.target.value,
                                )
                                updatePreset(person.id, {
                                  shiftName: event.target.value,
                                  startTime: shift?.startTime ?? "",
                                  endTime: shift?.endTime ?? "",
                                })
                              }}
                            >
                              <option value="">請選擇班別</option>
                              {shifts.map((shift) => (
                                <option value={shift.name} key={shift.id}>
                                  {shift.name}
                                </option>
                              ))}
                            </select>
                          </Field>
                          <Field label="上班時間">
                            <input
                              className={inputClass}
                              type="time"
                              value={preset.startTime}
                              disabled={busy}
                              onChange={(event) =>
                                updatePreset(person.id, { startTime: event.target.value })
                              }
                            />
                          </Field>
                          <Field label="下班時間">
                            <input
                              className={inputClass}
                              type="time"
                              value={preset.endTime}
                              disabled={busy}
                              onChange={(event) =>
                                updatePreset(person.id, { endTime: event.target.value })
                              }
                            />
                          </Field>
                        </div>
                      </div>
                    )
                  })}
                  {!roster.length && (
                    <p className="text-sm text-zinc-400">
                      此門市尚無在職人員，請先在員工管理設定所屬門市。
                    </p>
                  )}
                </div>
              </details>
            </Panel>
          )}
          <Panel
            className="mt-5"
            title="整月班表"
            subtitle="點選日期即可安排當天；格內顯示已儲存的上班人數。"
          >
            <div className="grid gap-4 p-4 sm:grid-cols-2">
              <Field label="排班門市">
                <select
                  className={inputClass}
                  disabled={busy}
                  value={storeId}
                  onChange={(event) => navigate(date, event.target.value)}
                >
                  {!stores.length && <option value="">沒有可查看的門市</option>}
                  {stores.map((store) => (
                    <option key={store.id} value={store.id}>
                      {store.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="選擇月份">
                <input
                  className={inputClass}
                  disabled={busy}
                  type="month"
                  value={month}
                  onChange={(event) => event.target.value && navigate(`${event.target.value}-01`)}
                />
              </Field>
            </div>
            <div className="schedule-month-controls px-4 pb-4">
              <SecondaryButton
                aria-label="上個月"
                disabled={busy}
                onClick={() => navigate(changeMonth(date, -1))}
              >
                <ChevronLeft size={18} />
              </SecondaryButton>
              <div className="text-center text-lg font-semibold text-white">
                {days[0].slice(0, 4)} 年 {Number(days[0].slice(5, 7))} 月
                <button
                  className="block w-full text-xs font-normal text-green-400"
                  disabled={busy}
                  onClick={() => navigate(todayLocalISO())}
                >
                  回到本月
                </button>
              </div>
              <SecondaryButton
                aria-label="下個月"
                disabled={busy}
                onClick={() => navigate(changeMonth(date, 1))}
              >
                <ChevronRight size={18} />
              </SecondaryButton>
            </div>
            <div className="schedule-month-grid px-3 pb-4">
              {weekdays.map((day) => (
                <span className="schedule-month-weekday" key={day}>
                  {day}
                </span>
              ))}
              {Array.from({ length: offset }, (_, index) => (
                <span key={`blank-${index}`} />
              ))}
              {days.map((day) => {
                const count = records.filter(
                  (row) => row.storeId === storeId && row.scheduleDate === day && !row.isLeave,
                ).length
                const closed = daySettings.some(
                  (setting) =>
                    setting.storeId === storeId && setting.workDate === day && setting.isClosed,
                )
                return (
                  <button
                    key={day}
                    type="button"
                    disabled={busy}
                    aria-pressed={day === date}
                    aria-label={`${day}，${closed ? "不營業，" : ""}${count} 人上班`}
                    onClick={() => editPreviewCell(day)}
                    className={`schedule-month-day ${day === date ? "schedule-month-day-active" : ""} ${closed ? "schedule-month-day-closed" : ""}`}
                  >
                    <span className="font-semibold">{Number(day.slice(-2))}</span>
                    <span className="text-[11px]">
                      {closed ? `不營業 · ${count} 人` : count ? `${count} 人` : "未排班"}
                    </span>
                  </button>
                )
              })}
            </div>
          </Panel>
          {preview && (
            <Panel
              className="mt-5"
              title="整月班表預覽"
              subtitle="每列週一至週日；點日期或格子可修改，儲存後再匯出。"
            >
              <div className="space-y-4 p-4">
                {scheduleWeeks(preview.days).map((week, weekIndex) => (
                  <div
                    key={weekIndex}
                    className="responsive-data-scroll overflow-x-auto rounded-lg border border-zinc-300 bg-white"
                  >
                    <table className="w-full min-w-[900px] table-fixed border-collapse text-xs text-zinc-900">
                      <thead>
                        <tr>
                          <th className="sticky left-0 z-20 w-40 bg-zinc-900 p-2 text-left text-white">
                            人員
                          </th>
                          {week.map((day, index) => (
                            <th
                              key={index}
                              className={`w-[calc((100%-10rem)/7)] border-l border-zinc-600 p-2 text-center text-white ${day && preview.closedDates.includes(day) ? "bg-red-800" : "bg-zinc-900"}`}
                            >
                              {day && (
                                <button
                                  type="button"
                                  onClick={() => editPreviewCell(day)}
                                  className="w-full"
                                  aria-label={`${day} 編輯當日設定`}
                                >
                                  {Number(day.slice(-2))} 日<br />
                                  {
                                    ["日", "一", "二", "三", "四", "五", "六"][
                                      new Date(`${day}T12:00:00`).getDay()
                                    ]
                                  }
                                </button>
                              )}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {preview.rows.map((person, personIndex) => (
                          <tr
                            key={person.id}
                            className={Math.floor(personIndex / 2) % 2 ? "bg-zinc-50" : "bg-white"}
                          >
                            <th className="sticky left-0 z-10 border-b border-zinc-200 bg-zinc-100 p-2 text-left font-semibold text-zinc-900">
                              {personIndex + 1}. {person.name}
                            </th>
                            {week.map((day, dayIndex) => {
                              const cell = day ? person.cells[preview.days.indexOf(day)] : ""
                              const closedColumn = Boolean(
                                day &&
                                  preview.closedDates.includes(day) &&
                                  preview.rows.every(
                                    (row) => !row.cells[preview.days.indexOf(day)],
                                  ),
                              )
                              if (closedColumn && personIndex > 0) return null
                              return (
                                <td
                                  key={dayIndex}
                                  rowSpan={closedColumn ? preview.rows.length : undefined}
                                  className={`h-9 border-b border-l border-zinc-200 p-1 text-center ${day && preview.closedDates.includes(day) ? "bg-red-50" : ""}`}
                                >
                                  {closedColumn ? (
                                    <span className="font-bold text-red-700">休</span>
                                  ) : (
                                    day && (
                                      <button
                                        type="button"
                                        onClick={() => editPreviewCell(day, person.id)}
                                        className={`w-full whitespace-pre-line ${cell === "休" ? "font-bold text-red-700" : "font-medium text-emerald-800"}`}
                                        aria-label={`${person.name} ${day} ${cell || "空白"}，編輯班次`}
                                      >
                                        {cell}
                                      </button>
                                    )
                                  )}
                                </td>
                              )
                            })}
                          </tr>
                        ))}
                        <tr className="bg-zinc-200">
                          <th className="sticky left-0 z-10 bg-zinc-200 p-2 text-left font-bold text-zinc-900">
                            供餐時間
                          </th>
                          {week.map((day, index) => (
                            <td
                              key={index}
                              className={`border-l border-zinc-300 p-2 text-center font-semibold text-zinc-900 ${day && preview.closedDates.includes(day) ? "bg-red-100" : ""}`}
                            >
                              {day && !preview.closedDates.includes(day) && (
                                <button type="button" onClick={() => editPreviewCell(day)}>
                                  {preview.mealTimes[day] || ""}
                                </button>
                              )}
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            </Panel>
          )}
          {user?.role === "manager" && !roster.some((person) => person.profileId === user.id) && (
            <p className="mt-4 rounded-lg border border-amber-500/40 p-4 text-sm text-amber-300">
              請管理員在員工管理建立店長資料並綁定店長帳號，店長就能一起排入班表。
            </p>
          )}
          <div id="schedule-day-editor" className="scroll-mt-20">
            <Panel
              className="mt-5"
              title={`${date} · 當日安排`}
              subtitle={`${dayRecords.filter((row) => !row.isLeave).length} 人上班 · ${dayRecords.filter((row) => row.isLeave).length} 人休假`}
            >
              <div className="grid gap-3 border-b border-zinc-800 p-4 sm:grid-cols-2">
                <div className="rounded-lg border border-zinc-800 p-4">
                  <div className="text-xs text-zinc-400">營業狀態</div>
                  <label className="mt-3 flex cursor-pointer items-center gap-3 text-sm text-white">
                    <input
                      type="checkbox"
                      disabled={
                        busy || !(savedDaySetting ? permissions.update : permissions.create)
                      }
                      checked={currentDaySetting.isClosed}
                      onChange={(event) =>
                        setDayDraft({
                          ...currentDaySetting,
                          isClosed: event.target.checked,
                          mealTime: event.target.checked ? "" : currentDaySetting.mealTime,
                        })
                      }
                    />
                    標示為不營業（紅底）
                  </label>
                  <p className="mt-2 text-xs text-zinc-500">
                    紅底不能排班或設定供餐時間。若當日已有班次，請先移除；週末不會自動標紅。
                  </p>
                </div>
                <Field
                  label="供餐時間"
                  hint="週一至週五修改後套用到同一週；週六、週日各自設定。紅底不可設定。"
                >
                  <input
                    id="schedule-meal-time"
                    className={inputClass}
                    maxLength={120}
                    disabled={
                      busy ||
                      currentDaySetting.isClosed ||
                      !(savedDaySetting ? permissions.update : permissions.create)
                    }
                    value={currentDaySetting.mealTime}
                    onChange={(event) =>
                      setDayDraft({ ...currentDaySetting, mealTime: event.target.value })
                    }
                    placeholder="例：11:00-13:30"
                  />
                </Field>
              </div>
              <div className="grid gap-3 p-4 lg:grid-cols-2">
                {dailyPeople.map((person) => {
                  const existing = dayRecords.find((row) => row.employeeId === person.id)
                  const elsewhere = records.some(
                    (row) =>
                      row.employeeId === person.id &&
                      row.scheduleDate === date &&
                      row.storeId !== storeId,
                  )
                  const form =
                    person.id in drafts ? drafts[person.id] : existing ? toForm(existing) : null
                  const preset = presets[presetKey(storeId, person.id)]
                  const canWrite =
                    !elsewhere &&
                    !currentDaySetting.isClosed &&
                    (existing ? permissions.update : permissions.create)
                  const custom = customizing[person.id]
                  return (
                    <article
                      className="min-w-0 rounded-lg border border-zinc-800 p-4"
                      key={person.id}
                    >
                      <div className="mb-2 flex items-center gap-2">
                        <span className="font-medium text-white">{person.name}</span>
                        {person.position === "manager" && (
                          <span className="text-xs text-green-400">店長</span>
                        )}
                        {person.profileId === user?.id && (
                          <span className="text-xs text-green-400">我</span>
                        )}
                      </div>
                      <p className="mb-3 text-sm text-zinc-400">
                        {elsewhere
                          ? "當日已在其他門市排班"
                          : form
                            ? form.isLeave
                              ? `${form.leaveType}假`
                              : `${form.shiftName} ${form.startTime || "未填"}–${form.endTime || "未填"}${form.endTime && form.startTime && form.endTime < form.startTime ? "（隔日）" : ""}`
                            : "尚未排班"}
                        {person.id in drafts && <span className="ml-2 text-green-400">待儲存</span>}
                      </p>
                      {!elsewhere && (
                        <>
                          <div className="grid grid-cols-2 gap-2">
                            <SecondaryButton
                              disabled={
                                busy ||
                                !canWrite ||
                                !preset?.shiftName ||
                                !preset.startTime ||
                                !preset.endTime
                              }
                              onClick={() => applyPreset(person.id, existing)}
                            >
                              套用班別
                            </SecondaryButton>
                            <SecondaryButton
                              disabled={busy || !canWrite}
                              onClick={() => openCustom(person.id, existing)}
                            >
                              自訂
                            </SecondaryButton>
                          </div>
                          {custom && form && (
                            <div className="mt-4 grid gap-3 sm:grid-cols-2">
                              <Field label="當日狀態">
                                <select
                                  className={inputClass}
                                  disabled={busy || !canWrite}
                                  value={form.isLeave ? "leave" : "work"}
                                  onChange={(event) =>
                                    updateDraft(person.id, {
                                      ...form,
                                      isLeave: event.target.value === "leave",
                                      shiftName: event.target.value === "leave" ? "休假" : "自訂",
                                    })
                                  }
                                >
                                  <option value="work">上班</option>
                                  <option value="leave">休假</option>
                                </select>
                              </Field>
                              {form.isLeave ? (
                                <Field label="假別">
                                  <select
                                    className={inputClass}
                                    disabled={busy || !canWrite}
                                    value={form.leaveType}
                                    onChange={(event) =>
                                      updateDraft(person.id, {
                                        ...form,
                                        leaveType: event.target.value,
                                      })
                                    }
                                  >
                                    {[...new Set(["休", "事", "特", "病", form.leaveType])].map(
                                      (value) => (
                                        <option key={value} value={value}>
                                          {value}假
                                        </option>
                                      ),
                                    )}
                                  </select>
                                </Field>
                              ) : (
                                <>
                                  <Field label="上班時間">
                                    <input
                                      className={inputClass}
                                      disabled={busy || !canWrite}
                                      type="time"
                                      value={form.startTime}
                                      onChange={(event) =>
                                        updateDraft(person.id, {
                                          ...form,
                                          startTime: event.target.value,
                                        })
                                      }
                                    />
                                  </Field>
                                  <Field
                                    label="下班時間"
                                    hint={
                                      form.endTime &&
                                      form.startTime &&
                                      form.endTime < form.startTime
                                        ? "跨夜班：下班時間為隔日"
                                        : undefined
                                    }
                                  >
                                    <input
                                      className={inputClass}
                                      disabled={busy || !canWrite}
                                      type="time"
                                      value={form.endTime}
                                      onChange={(event) =>
                                        updateDraft(person.id, {
                                          ...form,
                                          endTime: event.target.value,
                                        })
                                      }
                                    />
                                  </Field>
                                </>
                              )}
                              <Field label="備註" wide>
                                <input
                                  className={inputClass}
                                  disabled={busy || !canWrite}
                                  value={form.note}
                                  onChange={(event) =>
                                    updateDraft(person.id, { ...form, note: event.target.value })
                                  }
                                  placeholder="選填，僅供內部查看"
                                />
                              </Field>
                            </div>
                          )}
                          {existing && permissions.delete && (
                            <button
                              type="button"
                              className="mt-3 text-xs text-red-400"
                              disabled={busy}
                              onClick={() => {
                                updateDraft(person.id, null)
                                setCustomizing((current) => ({ ...current, [person.id]: false }))
                              }}
                            >
                              移除當日排班
                            </button>
                          )}
                        </>
                      )}
                    </article>
                  )
                })}
                {!dailyPeople.length && (
                  <p className="text-sm text-zinc-400">
                    此門市尚無在職人員。請先在員工管理設定店長與店員的所屬門市。
                  </p>
                )}
              </div>
              {(permissions.create || permissions.update || permissions.delete) && (
                <div className="flex flex-wrap items-center gap-3 border-t border-zinc-800 p-4">
                  <PrimaryButton disabled={busy || !hasDrafts} onClick={() => void saveDay()}>
                    <Save size={16} />
                    {busy
                      ? "儲存中…"
                      : `儲存當日排班${hasDrafts ? `（${Object.keys(drafts).length + Number(Boolean(dayDraft))} 筆）` : ""}`}
                  </PrimaryButton>
                  {hasDrafts && (
                    <SecondaryButton
                      disabled={busy}
                      onClick={() => {
                        setDrafts({})
                        setDayDraft(null)
                        setCustomizing({})
                      }}
                    >
                      放棄修改
                    </SecondaryButton>
                  )}
                  <span className="text-xs text-zinc-500">
                    只有按「儲存當日排班」才會寫入資料。
                  </span>
                </div>
              )}
            </Panel>
          </div>
          {permissions.create && (
            <Panel
              className="mt-5"
              title="上傳班表"
              subtitle="各店可上傳 Excel（.xlsx）或 CSV 整月班表；先預覽，確認後才寫入。"
            >
              <ScheduleImportPanel
                key={storeId}
                storeName={stores.find((store) => store.id === storeId)?.name ?? "門市"}
                month={month}
                disabled={busy || !storeId || hasDrafts}
                canOverwrite={permissions.update || permissions.delete}
                downloadTemplate={async () => {
                  const exporter = await import("../lib/scheduleExport")
                  const storeName = stores.find((store) => store.id === storeId)?.name ?? "門市"
                  const [file] = await exporter.createScheduleExcel(
                    prepareScheduleExport(storeId, storeName, `${month}-01`, people, [], []),
                  )
                  return { ...file, name: file.name.replace("六星班表_", "六星班表範本_") }
                }}
                preview={async (file) => {
                  const importer = await import("../lib/scheduleImport")
                  const storeName = stores.find((store) => store.id === storeId)?.name ?? ""
                  const parsed = await importer.readScheduleFile(file, month)
                  const label = parsed.storeLabel.replace(/\s+/g, "")
                  if (label && label !== storeName.replace(/\s+/g, ""))
                    throw new Error(
                      `檔案標題寫的是「${parsed.storeLabel}」，與目前選擇的門市「${storeName}」不同。請切換門市，或修改檔案第 2 列的標題。`,
                    )
                  const [freshRecords, freshPeople, freshSettings] = await Promise.all([
                    getSchedules(),
                    getSchedulePeople(),
                    getScheduleDaySettings(storeId, parsed.month),
                  ])
                  setRecords(freshRecords)
                  setPeople(freshPeople)
                  return importer.buildScheduleImportPlan(
                    parsed,
                    storeId,
                    freshPeople,
                    freshRecords,
                    freshSettings,
                  )
                }}
                apply={async (plan, overwrite) => {
                  setBusy(true)
                  try {
                    const result = await importScheduleDays(
                      storeId,
                      plan.days.filter((day) => overwrite || !day.overwrites),
                    )
                    const [freshRecords, freshSettings] = await Promise.all([
                      getSchedules(),
                      getScheduleDaySettings(storeId, month),
                    ])
                    setRecords(freshRecords)
                    setDaySettings(freshSettings)
                    setExportVersion((version) => version + 1)
                    return result
                  } finally {
                    setBusy(false)
                  }
                }}
              />
            </Panel>
          )}
          {permissions.view && permissions.export && (
            <Panel className="mt-5" title="匯出整月班表">
              <ScheduleExportPanel
                key={`${storeId}:${month}:${exportVersion}`}
                disabled={busy || !storeId || hasDrafts}
                load={async () => {
                  const [freshRecords, freshPeople, freshSettings] = await Promise.all([
                    getSchedules(),
                    getSchedulePeople(),
                    getScheduleDaySettings(storeId, month),
                  ])
                  setRecords(freshRecords)
                  setPeople(freshPeople)
                  setDaySettings(freshSettings)
                  return prepareScheduleExport(
                    storeId,
                    stores.find((store) => store.id === storeId)?.name ?? "門市",
                    date,
                    freshPeople,
                    freshRecords,
                    freshSettings,
                  )
                }}
              />
            </Panel>
          )}
        </>
      )}
    </div>
  )
}
