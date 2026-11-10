import { useEffect, useState } from "react"
import { ChevronLeft, ChevronRight, Copy, CalendarPlus } from "lucide-react"
import {
  Field,
  PageHead,
  Panel,
  PrimaryButton,
  SecondaryButton,
  DangerButton,
  inputClass,
} from "../components/ui"
import { useModulePermissions } from "../context/PermissionContext"
import { getCurrentUser, type AppUser } from "../data/auth"
import { getStores } from "../data/settings"
import {
  getSchedules,
  getSchedulePeople,
  getScheduleShifts,
  saveSchedule,
  deleteSchedule,
  scheduleHours,
  type ScheduleForm,
  type SchedulePerson,
  type ShiftOption,
} from "../data/schedules"
import { todayLocalISO, type Store, type ScheduleRecord } from "../types/domain"
import { moveDate, weekDates, copyCandidates } from "../lib/scheduleCalendar"
import { errorMessage } from "../lib/errors"
import SchedulePage from "./SchedulePage"
import ScheduleExportPanel from "../components/ScheduleExportPanel"
import { prepareScheduleExport } from "../lib/scheduleExport"

export default function MobileSchedulePage() {
  const permissions = useModulePermissions("schedule")
  const [legacy, setLegacy] = useState(false)
  const [stores, setStores] = useState<Store[]>([]),
    [people, setPeople] = useState<SchedulePerson[]>([]),
    [shifts, setShifts] = useState<ShiftOption[]>([]),
    [records, setRecords] = useState<ScheduleRecord[]>([])
  const [user, setUser] = useState<AppUser | null>(null),
    [storeId, setStoreId] = useState(""),
    [date, setDate] = useState(todayLocalISO())
  const [form, setForm] = useState<ScheduleForm | null>(null),
    [editingId, setEditingId] = useState<string>(),
    [copyRows, setCopyRows] = useState<ScheduleRecord[] | null>(null),
    [skipped, setSkipped] = useState(0)
  const [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [message, setMessage] = useState("")
  useEffect(() => {
    if (form || copyRows)
      document
        .getElementById("schedule-editor")
        ?.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [form !== null, copyRows !== null])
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
  const days = weekDates(date)
  const roster = people.filter(
    (person) => person.primaryStoreId === storeId || person.supportStoreIds.includes(storeId),
  )
  const me = roster.find((person) => person.profileId === user?.id)
  const dayRecords = records.filter((row) => row.scheduleDate === date && row.storeId === storeId)
  const personName = (id: string) =>
    people.find((person) => person.id === id)?.name ?? "未在目前名單的人員"
  const close = () => {
    setForm(null)
    setCopyRows(null)
  }
  const navigate = (next: string) => {
    if (next) {
      setDate(next)
      close()
    }
  }
  const open = (employeeId = "", row?: ScheduleRecord) => {
    if (row ? !permissions.update : !permissions.create) return
    setEditingId(row?.id)
    setCopyRows(null)
    setMessage("")
    setForm(
      row
        ? { ...row, leaveType: row.leaveType ?? "休" }
        : {
            scheduleDate: date,
            storeId,
            employeeId,
            shiftName: shifts[0]?.name ?? "一般班",
            startTime: shifts[0]?.startTime ?? "08:00",
            endTime: shifts[0]?.endTime ?? "17:00",
            isLeave: false,
            leaveType: "休",
            note: "",
          },
    )
  }
  const save = async () => {
    if (!form || busy || (editingId ? !permissions.update : !permissions.create)) return
    setBusy(true)
    try {
      const row = await saveSchedule(form, editingId)
      setRecords((current) => [...current.filter((item) => item.id !== row.id), row])
      setDate(form.scheduleDate)
      close()
      setMessage("班次已儲存，營業紀錄可預帶出勤人員。")
    } catch (error) {
      setMessage(errorMessage(error, "儲存失敗"))
    } finally {
      setBusy(false)
    }
  }
  const remove = async (row: ScheduleRecord) => {
    if (
      busy ||
      !permissions.delete ||
      !window.confirm(`移除 ${personName(row.employeeId)} ${row.scheduleDate} 的班次？`)
    )
      return
    setBusy(true)
    try {
      await deleteSchedule(row.id)
      setRecords((current) => current.filter((item) => item.id !== row.id))
      setMessage("已移除班次")
    } catch (error) {
      setMessage(errorMessage(error, "移除失敗"))
    } finally {
      setBusy(false)
    }
  }
  const prepareCopy = async () => {
    if (busy || !permissions.create) return
    setBusy(true)
    try {
      const fresh = await getSchedules()
      setRecords(fresh)
      const preview = copyCandidates(
        fresh,
        days[0],
        storeId,
        roster.map((person) => person.id),
      )
      setCopyRows(preview.rows)
      setSkipped(preview.skipped)
      setForm(null)
      setMessage("")
    } catch (error) {
      setMessage(errorMessage(error, "無法載入上週班表"))
    } finally {
      setBusy(false)
    }
  }
  const confirmCopy = async () => {
    if (busy || !copyRows?.length || !permissions.create) return
    setBusy(true)
    const failed: ScheduleRecord[] = [],
      saved: ScheduleRecord[] = [],
      errors: string[] = []
    for (const row of copyRows) {
      try {
        saved.push(await saveSchedule({ ...row, leaveType: row.leaveType ?? "休" }))
      } catch (error) {
        failed.push(row)
        errors.push(
          `${row.scheduleDate} ${personName(row.employeeId)}：${errorMessage(error, "儲存失敗")}`,
        )
      }
    }
    setRecords((current) => [...current, ...saved])
    setCopyRows(failed.length ? failed : null)
    setMessage(
      `成功新增 ${saved.length} 筆。${failed.length ? `剩餘 ${failed.length} 筆未成功；重試不會重複儲存成功項目。\n${errors.join("\n")}` : "複製完成。"}`,
    )
    setBusy(false)
  }
  if (legacy)
    return (
      <div>
        <SecondaryButton
          onClick={() => {
            setLegacy(false)
            close()
            void getSchedules()
              .then(setRecords)
              .catch((error) => setMessage(errorMessage(error, "班表更新失敗")))
          }}
        >
          回到手機週班表
        </SecondaryButton>
        <SchedulePage />
      </div>
    )
  return (
    <div className="schedule-page">
      <PageHead
        eyebrow="SCHEDULE"
        title="門市排班"
        text="手機就能排一整週；店長、店員一起排班，當日出勤再確認實際工時。"
      >
        <SecondaryButton disabled={busy} onClick={() => setLegacy(true)}>
          月班表與明細
        </SecondaryButton>
      </PageHead>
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
          <Panel className="mt-5" title="本週班表">
            <div className="grid gap-4 p-4 sm:grid-cols-2">
              <Field label="排班門市">
                <select
                  className={inputClass}
                  disabled={busy}
                  value={storeId}
                  onChange={(event) => {
                    setStoreId(event.target.value)
                    close()
                  }}
                >
                  {!stores.length && <option value="">沒有可查看的門市</option>}
                  {stores.map((store) => (
                    <option key={store.id} value={store.id}>
                      {store.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="選擇日期">
                <input
                  className={inputClass}
                  disabled={busy}
                  type="date"
                  value={date}
                  onChange={(event) => navigate(event.target.value)}
                />
              </Field>
            </div>
            <div className="schedule-week-controls px-4 pb-3">
              <SecondaryButton
                aria-label="上一週"
                disabled={busy}
                onClick={() => navigate(moveDate(date, -7))}
              >
                <ChevronLeft size={18} />
              </SecondaryButton>
              <div className="text-center text-sm">
                {days[0]} ～ {days[6]}
                <button
                  className="block w-full text-green-400"
                  disabled={busy}
                  onClick={() => navigate(todayLocalISO())}
                >
                  回到本週
                </button>
              </div>
              <SecondaryButton
                aria-label="下一週"
                disabled={busy}
                onClick={() => navigate(moveDate(date, 7))}
              >
                <ChevronRight size={18} />
              </SecondaryButton>
            </div>
            <div className="schedule-week-days px-3 pb-4">
              {days.map((day, index) => (
                <button
                  key={day}
                  disabled={busy}
                  aria-pressed={day === date}
                  aria-label={`${day} 星期${["一", "二", "三", "四", "五", "六", "日"][index]}`}
                  onClick={() => navigate(day)}
                  className={`rounded-lg border px-1 py-3 text-center ${day === date ? "border-green-500 text-green-400" : "border-zinc-800 text-zinc-400"}`}
                >
                  <span className="block text-xs">
                    {["一", "二", "三", "四", "五", "六", "日"][index]}
                  </span>
                  <span className="my-1 block font-semibold">{Number(day.slice(-2))}</span>
                  <span className="block text-xs">
                    {
                      records.filter(
                        (row) =>
                          row.storeId === storeId && row.scheduleDate === day && !row.isLeave,
                      ).length
                    }
                    人
                  </span>
                </button>
              ))}
            </div>
            <div className="schedule-actions border-t border-zinc-800 p-4">
              {permissions.create && (
                <>
                  <PrimaryButton disabled={busy || !storeId} onClick={() => open()}>
                    <CalendarPlus size={16} />
                    新增班次
                  </PrimaryButton>
                  <SecondaryButton disabled={busy || !storeId} onClick={() => void prepareCopy()}>
                    <Copy size={16} />
                    複製上週
                  </SecondaryButton>
                  {me && (
                    <SecondaryButton
                      disabled={busy}
                      onClick={() =>
                        open(
                          me.id,
                          dayRecords.find((row) => row.employeeId === me.id),
                        )
                      }
                    >
                      排我自己
                    </SecondaryButton>
                  )}
                </>
              )}
            </div>
            {permissions.view && permissions.export && (
              <ScheduleExportPanel
                key={`${storeId}:${days[0]}`}
                disabled={busy || !storeId}
                load={async () => {
                  if (!permissions.view || !permissions.export)
                    throw new Error("你沒有排班匯出權限。")
                  const [freshRecords, freshPeople] = await Promise.all([
                    getSchedules(),
                    getSchedulePeople(),
                  ])
                  setRecords(freshRecords)
                  setPeople(freshPeople)
                  return prepareScheduleExport(
                    storeId,
                    stores.find((store) => store.id === storeId)?.name ?? "門市",
                    date,
                    freshPeople,
                    freshRecords,
                  )
                }}
              />
            )}
          </Panel>
          {user?.role === "manager" && !me && (
            <p className="mt-4 rounded-lg border border-amber-500/40 p-4 text-sm text-amber-300">
              請管理員確認你的員工資料與所屬門市，並在「權限管理」綁定店長帳號，即可使用「排我自己」。
            </p>
          )}
          {!roster.some((person) => person.position === "manager") && (
            <p className="mt-3 text-sm text-zinc-400">
              此門市尚無「店長」人員資料。管理員可在員工管理設定職位與所屬門市，店長就會一起列入班表。
            </p>
          )}
          <div id="schedule-editor" className="scroll-mt-24" />
          {form && (
            <Panel className="mt-5" title={editingId ? "修改班次" : "新增班次"}>
              <div className="grid gap-4 p-4 sm:grid-cols-2">
                <Field label="班次日期">
                  <input
                    className={inputClass}
                    disabled={busy}
                    type="date"
                    value={form.scheduleDate}
                    onChange={(event) => setForm({ ...form, scheduleDate: event.target.value })}
                  />
                </Field>
                <Field label="排班人員">
                  <select
                    className={inputClass}
                    disabled={busy}
                    value={form.employeeId}
                    onChange={(event) => setForm({ ...form, employeeId: event.target.value })}
                  >
                    <option value="">請選擇人員（包含店長）</option>
                    {roster.map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.name}
                        {person.position === "manager" ? " · 店長" : ""}
                        {person.profileId === user?.id ? "（我）" : ""}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="常用班別">
                  <select
                    className={inputClass}
                    disabled={busy}
                    value={form.isLeave ? "leave" : form.shiftName}
                    onChange={(event) => {
                      const shift = shifts.find((item) => item.name === event.target.value)
                      setForm({
                        ...form,
                        isLeave: event.target.value === "leave",
                        ...(shift
                          ? {
                              shiftName: shift.name,
                              startTime: shift.startTime,
                              endTime: shift.endTime,
                            }
                          : {}),
                      })
                    }}
                  >
                    {!shifts.some((shift) => shift.name === form.shiftName) && (
                      <option value={form.shiftName}>{form.shiftName}</option>
                    )}
                    {shifts.map((shift) => (
                      <option key={shift.id} value={shift.name}>
                        {shift.name} {shift.startTime}–{shift.endTime}
                      </option>
                    ))}
                    <option value="leave">休假</option>
                  </select>
                </Field>
                {form.isLeave ? (
                  <Field label="假別">
                    <select
                      className={inputClass}
                      disabled={busy}
                      value={form.leaveType}
                      onChange={(event) => setForm({ ...form, leaveType: event.target.value })}
                    >
                      {[...new Set(["休", "事", "特", "病", form.leaveType])].map((value) => (
                        <option key={value} value={value}>
                          {value}假
                        </option>
                      ))}
                    </select>
                  </Field>
                ) : (
                  <>
                    <Field label="上班時間">
                      <input
                        className={inputClass}
                        disabled={busy}
                        type="time"
                        value={form.startTime}
                        onChange={(event) => setForm({ ...form, startTime: event.target.value })}
                      />
                    </Field>
                    <Field
                      label="下班時間"
                      hint={
                        form.endTime < form.startTime
                          ? "下班時間為隔日（跨夜班）"
                          : "可調整本次時間，不影響常用班別"
                      }
                    >
                      <input
                        className={inputClass}
                        disabled={busy}
                        type="time"
                        value={form.endTime}
                        onChange={(event) => setForm({ ...form, endTime: event.target.value })}
                      />
                    </Field>
                  </>
                )}
                <Field label="備註" wide>
                  <textarea
                    className={`${inputClass} h-24 py-3`}
                    disabled={busy}
                    value={form.note}
                    onChange={(event) => setForm({ ...form, note: event.target.value })}
                  />
                </Field>
              </div>
              <div className="schedule-actions border-t border-zinc-800 p-4">
                <PrimaryButton
                  disabled={busy || (editingId ? !permissions.update : !permissions.create)}
                  onClick={() => void save()}
                >
                  {busy ? "儲存中…" : "儲存班次"}
                </PrimaryButton>
                <SecondaryButton disabled={busy} onClick={close}>
                  取消
                </SecondaryButton>
              </div>
            </Panel>
          )}
          {copyRows && (
            <Panel
              className="mt-5"
              title="確認複製上週"
              subtitle={`將新增 ${copyRows.length} 筆；已排班或休假的 ${skipped} 筆會跳過。`}
            >
              <div className="max-h-80 overflow-y-auto p-4">
                {copyRows.length ? (
                  copyRows.map((row) => (
                    <div className="border-b border-zinc-800 py-3 text-sm" key={row.id}>
                      {row.scheduleDate} · {personName(row.employeeId)}
                      <div className="mt-1 text-zinc-400">
                        {row.isLeave
                          ? `${row.leaveType}假`
                          : `${row.shiftName} ${row.startTime}–${row.endTime}`}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-zinc-400">上週沒有可複製的班次，或本週已排好。</p>
                )}
              </div>
              <div className="schedule-actions border-t border-zinc-800 p-4">
                <PrimaryButton
                  disabled={busy || !copyRows.length}
                  onClick={() => void confirmCopy()}
                >
                  {busy ? "儲存中…" : `確認新增 ${copyRows.length} 筆`}
                </PrimaryButton>
                <SecondaryButton disabled={busy} onClick={close}>
                  取消
                </SecondaryButton>
              </div>
            </Panel>
          )}
          <Panel
            className="mt-5"
            title={`${date} · 當日安排`}
            subtitle={`${dayRecords.filter((row) => !row.isLeave).length} 人上班 · ${dayRecords.filter((row) => row.isLeave).length} 人休假 · ${dayRecords.reduce((sum, row) => sum + scheduleHours(row), 0).toFixed(1)} 排班小時`}
          >
            <div className="grid gap-3 p-4 md:grid-cols-2">
              {[
                ...roster,
                ...people.filter(
                  (person) =>
                    dayRecords.some((row) => row.employeeId === person.id) &&
                    !roster.some((member) => member.id === person.id),
                ),
              ].map((person) => {
                const row = dayRecords.find((item) => item.employeeId === person.id),
                  elsewhere = records.some(
                    (item) =>
                      item.employeeId === person.id &&
                      item.scheduleDate === date &&
                      item.storeId !== storeId,
                  )
                return (
                  <article className="rounded-lg border border-zinc-800 p-4" key={person.id}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-white">{person.name}</span>
                      {person.position === "manager" && (
                        <span className="text-xs text-green-400">店長</span>
                      )}
                      {person.profileId === user?.id && (
                        <span className="text-xs text-green-400">我</span>
                      )}
                    </div>
                    <p className="mt-2 text-sm text-zinc-400">
                      {row
                        ? row.isLeave
                          ? `${row.leaveType}假`
                          : `${row.shiftName} · ${row.startTime}–${row.endTime}${row.endTime < row.startTime ? "（隔日）" : ""}`
                        : elsewhere
                          ? "已在其他門市排班／休假"
                          : "尚未排班"}
                    </p>
                    {row?.note && (
                      <p className="mt-2 whitespace-pre-wrap text-sm text-zinc-400">{row.note}</p>
                    )}
                    <div className="schedule-actions mt-3">
                      {row ? (
                        <>
                          {permissions.update && (
                            <SecondaryButton disabled={busy} onClick={() => open(person.id, row)}>
                              修改班次
                            </SecondaryButton>
                          )}
                          {permissions.delete && (
                            <DangerButton disabled={busy} onClick={() => void remove(row)}>
                              移除
                            </DangerButton>
                          )}
                        </>
                      ) : (
                        permissions.create && (
                          <SecondaryButton
                            disabled={busy || elsewhere}
                            onClick={() => open(person.id)}
                          >
                            安排班次
                          </SecondaryButton>
                        )
                      )}
                    </div>
                  </article>
                )
              })}
              {!roster.length && !dayRecords.length && (
                <p className="text-sm text-zinc-400">請先在員工管理設定此門市的在職人員。</p>
              )}
            </div>
          </Panel>
        </>
      )}
    </div>
  )
}
