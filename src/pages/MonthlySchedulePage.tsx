import { useEffect, useState } from "react"
import { ChevronLeft, ChevronRight, Save } from "lucide-react"
import { Field, PageHead, Panel, PrimaryButton, SecondaryButton, inputClass } from "../components/ui"
import ScheduleExportPanel from "../components/ScheduleExportPanel"
import { useModulePermissions } from "../context/PermissionContext"
import { getCurrentUser, type AppUser } from "../data/auth"
import { getStores } from "../data/settings"
import { deleteSchedule, getSchedulePeople, getScheduleShifts, getSchedules, saveSchedule, type ScheduleForm, type SchedulePerson, type ShiftOption } from "../data/schedules"
import { errorMessage } from "../lib/errors"
import { prepareScheduleExport } from "../lib/scheduleExport"
import { monthDates } from "../lib/scheduleCalendar"
import { todayLocalISO, type ScheduleRecord, type Store } from "../types/domain"

const weekdays = ["一", "二", "三", "四", "五", "六", "日"]
const toForm = (row: ScheduleRecord): ScheduleForm => ({ scheduleDate: row.scheduleDate, storeId: row.storeId, employeeId: row.employeeId, shiftName: row.shiftName, startTime: row.startTime, endTime: row.endTime, isLeave: row.isLeave, leaveType: row.leaveType ?? "休", note: row.note })
const newForm = (date: string, storeId: string, employeeId: string): ScheduleForm => ({ scheduleDate: date, storeId, employeeId, shiftName: "自訂", startTime: "", endTime: "", isLeave: false, leaveType: "休", note: "" })
function changeMonth(date: string, amount: number) { const [year, month] = date.split("-").map(Number); const next = new Date(year, month - 1 + amount, 1); return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-01` }

export default function MonthlySchedulePage() {
  const permissions = useModulePermissions("schedule")
  const [stores, setStores] = useState<Store[]>([]), [people, setPeople] = useState<SchedulePerson[]>([]), [shifts, setShifts] = useState<ShiftOption[]>([]), [records, setRecords] = useState<ScheduleRecord[]>([])
  const [user, setUser] = useState<AppUser | null>(null), [storeId, setStoreId] = useState(""), [date, setDate] = useState(todayLocalISO())
  const [drafts, setDrafts] = useState<Record<string, ScheduleForm | null>>({})
  const [busy, setBusy] = useState(false), [loading, setLoading] = useState(true), [message, setMessage] = useState("")
  useEffect(() => { void Promise.all([getStores(), getSchedulePeople(), getScheduleShifts(), getSchedules(), getCurrentUser()]).then(([s, p, sh, r, u]) => { setStores(s); setStoreId(s[0]?.id ?? ""); setPeople(p); setShifts(sh); setRecords(r); setUser(u) }).catch(error => setMessage(errorMessage(error, "班表載入失敗"))).finally(() => setLoading(false)) }, [])
  const days = monthDates(date), month = date.slice(0, 7), offset = (new Date(`${days[0]}T12:00:00`).getDay() + 6) % 7
  const dayRecords = records.filter(row => row.storeId === storeId && row.scheduleDate === date)
  const roster = people.filter(person => person.primaryStoreId === storeId || person.supportStoreIds.includes(storeId))
  const dailyPeople = [...roster, ...people.filter(person => dayRecords.some(row => row.employeeId === person.id) && !roster.some(member => member.id === person.id))]
  const hasDrafts = Object.keys(drafts).length > 0
  const navigate = (nextDate: string, nextStore = storeId) => { if (hasDrafts && !window.confirm("當日排班尚未儲存，確定放棄修改？")) return; setDrafts({}); setDate(nextDate); setStoreId(nextStore); setMessage("") }
  const updateDraft = (personId: string, value: ScheduleForm | null) => setDrafts(current => ({ ...current, [personId]: value }))
  const chooseMode = (personId: string, mode: string, existing?: ScheduleRecord) => {
    if (mode === "none") { updateDraft(personId, null); return }
    const base = drafts[personId] ?? (existing ? toForm(existing) : newForm(date, storeId, personId))
    const shift = shifts.find(item => item.name === mode)
    updateDraft(personId, mode === "leave" ? { ...base, isLeave: true, shiftName: "休假", startTime: "", endTime: "" } : { ...base, isLeave: false, shiftName: shift?.name ?? "自訂", startTime: shift?.startTime ?? base.startTime, endTime: shift?.endTime ?? base.endTime })
  }
  const saveDay = async () => {
    if (busy || !hasDrafts) return
    setBusy(true); setMessage("")
    const successful: string[] = [], errors: string[] = []
    const nextRecords = [...records]
    for (const [personId, form] of Object.entries(drafts)) {
      const existing = dayRecords.find(row => row.employeeId === personId)
      const personName = people.find(person => person.id === personId)?.name ?? "人員"
      try {
        if (form === null) { if (existing) { if (!permissions.delete) throw new Error("沒有移除權限"); await deleteSchedule(existing.id); nextRecords.splice(nextRecords.findIndex(row => row.id === existing.id), 1) } }
        else { if (existing ? !permissions.update : !permissions.create) throw new Error("沒有儲存權限"); const saved = await saveSchedule(form, existing?.id); const index = nextRecords.findIndex(row => row.id === saved.id); if (index >= 0) nextRecords[index] = saved; else nextRecords.push(saved) }
        successful.push(personId)
      } catch (error) { errors.push(`${personName}：${errorMessage(error, "儲存失敗")}`) }
    }
    setRecords(nextRecords)
    setDrafts(current => Object.fromEntries(Object.entries(current).filter(([id]) => !successful.includes(id))))
    setMessage(`已完成 ${successful.length} 筆。${errors.length ? `未成功 ${errors.length} 筆，資料仍保留在畫面上，可修正後重試：\n${errors.join("\n")}` : "當日班表已儲存。"}`)
    setBusy(false)
  }
  return <div className="schedule-page">
    <PageHead eyebrow="SCHEDULE" title="門市排班" text="先選月份與門市，再點日期。為每人選班別、調整時間，最後儲存當日排班。" />
    {message && <div role="status" className="mt-4 whitespace-pre-wrap rounded-lg border border-zinc-700 p-4 text-sm text-zinc-200">{message}</div>}
    {loading ? <p className="py-8 text-zinc-400">載入班表中…</p> : <>
      <Panel className="mt-5" title="整月班表" subtitle="點選日期即可安排當天；格內顯示已儲存的上班人數。">
        <div className="grid gap-4 p-4 sm:grid-cols-2"><Field label="排班門市"><select className={inputClass} disabled={busy} value={storeId} onChange={event => navigate(date, event.target.value)}>{!stores.length && <option value="">沒有可查看的門市</option>}{stores.map(store => <option key={store.id} value={store.id}>{store.name}</option>)}</select></Field><Field label="選擇月份"><input className={inputClass} disabled={busy} type="month" value={month} onChange={event => event.target.value && navigate(`${event.target.value}-01`)}/></Field></div>
        <div className="schedule-month-controls px-4 pb-4"><SecondaryButton aria-label="上個月" disabled={busy} onClick={() => navigate(changeMonth(date, -1))}><ChevronLeft size={18}/></SecondaryButton><div className="text-center text-lg font-semibold text-white">{days[0].slice(0, 4)} 年 {Number(days[0].slice(5, 7))} 月<button className="block w-full text-xs font-normal text-green-400" disabled={busy} onClick={() => navigate(todayLocalISO())}>回到本月</button></div><SecondaryButton aria-label="下個月" disabled={busy} onClick={() => navigate(changeMonth(date, 1))}><ChevronRight size={18}/></SecondaryButton></div>
        <div className="schedule-month-grid px-3 pb-4">{weekdays.map(day => <span className="schedule-month-weekday" key={day}>{day}</span>)}{Array.from({ length: offset }, (_, index) => <span key={`blank-${index}`} />)}{days.map(day => { const count = records.filter(row => row.storeId === storeId && row.scheduleDate === day && !row.isLeave).length; return <button key={day} type="button" disabled={busy} aria-pressed={day === date} aria-label={`${day}，${count} 人上班`} onClick={() => navigate(day)} className={`schedule-month-day ${day === date ? "schedule-month-day-active" : ""}`}><span className="font-semibold">{Number(day.slice(-2))}</span><span className="text-[11px]">{count ? `${count} 人` : "未排班"}</span></button> })}</div>
        {permissions.view && permissions.export && <ScheduleExportPanel key={`${storeId}:${month}`} disabled={busy || !storeId} load={async () => { const [freshRecords, freshPeople] = await Promise.all([getSchedules(), getSchedulePeople()]); setRecords(freshRecords); setPeople(freshPeople); return prepareScheduleExport(storeId, stores.find(store => store.id === storeId)?.name ?? "門市", date, freshPeople, freshRecords) }}/ >}
      </Panel>
      {user?.role === "manager" && !roster.some(person => person.profileId === user.id) && <p className="mt-4 rounded-lg border border-amber-500/40 p-4 text-sm text-amber-300">請管理員在員工管理建立店長資料並綁定店長帳號，店長就能一起排入班表。</p>}
      <Panel className="mt-5" title={`${date} · 當日安排`} subtitle={`${dayRecords.filter(row => !row.isLeave).length} 人上班 · ${dayRecords.filter(row => row.isLeave).length} 人休假`}>
        <div className="grid gap-3 p-4 lg:grid-cols-2">{dailyPeople.map(person => { const existing = dayRecords.find(row => row.employeeId === person.id); const elsewhere = records.some(row => row.employeeId === person.id && row.scheduleDate === date && row.storeId !== storeId); const form = person.id in drafts ? drafts[person.id] : existing ? toForm(existing) : null; const mode = form ? form.isLeave ? "leave" : shifts.some(shift => shift.name === form.shiftName) ? form.shiftName : "custom" : "none"; const editable = !elsewhere && (existing ? permissions.update || permissions.delete : permissions.create)
          return <article className="min-w-0 rounded-lg border border-zinc-800 p-4" key={person.id}><div className="mb-3 flex items-center gap-2"><span className="font-medium text-white">{person.name}</span>{person.position === "manager" && <span className="text-xs text-green-400">店長</span>}{person.profileId === user?.id && <span className="text-xs text-green-400">我</span>}</div>{elsewhere ? <p className="text-sm text-amber-400">當日已在其他門市排班</p> : <div className="grid gap-3 sm:grid-cols-2"><Field label="班別"><select className={inputClass} disabled={busy || !editable} value={mode} onChange={event => chooseMode(person.id, event.target.value, existing)}><option value="none">未排班</option>{shifts.map(shift => <option key={shift.id} value={shift.name}>{shift.name}</option>)}<option value="custom">自訂時間</option><option value="leave">休假</option></select></Field>{form?.isLeave ? <Field label="假別"><select className={inputClass} disabled={busy || !editable} value={form.leaveType} onChange={event => updateDraft(person.id, { ...form, leaveType: event.target.value })}>{[...new Set(["休", "事", "特", "病", form.leaveType])].map(value => <option key={value} value={value}>{value}假</option>)}</select></Field> : form && <><Field label="上班時間"><input className={inputClass} disabled={busy || !editable} type="time" value={form.startTime} onChange={event => updateDraft(person.id, { ...form, startTime: event.target.value })}/></Field><Field label="下班時間" hint={form.endTime && form.startTime && form.endTime < form.startTime ? "跨夜班：下班時間為隔日" : undefined}><input className={inputClass} disabled={busy || !editable} type="time" value={form.endTime} onChange={event => updateDraft(person.id, { ...form, endTime: event.target.value })}/></Field></>}{form && <Field label="備註" wide><input className={inputClass} disabled={busy || !editable} value={form.note} onChange={event => updateDraft(person.id, { ...form, note: event.target.value })} placeholder="選填，僅供內部查看"/></Field>}</div>}</article>
        })}{!dailyPeople.length && <p className="text-sm text-zinc-400">此門市尚無在職人員。請先在員工管理設定店長與店員的所屬門市。</p>}</div>
        {(permissions.create || permissions.update || permissions.delete) && <div className="flex flex-wrap items-center gap-3 border-t border-zinc-800 p-4"><PrimaryButton disabled={busy || !hasDrafts} onClick={() => void saveDay()}><Save size={16}/>{busy ? "儲存中…" : `儲存當日排班${hasDrafts ? `（${Object.keys(drafts).length} 筆）` : ""}`}</PrimaryButton>{hasDrafts && <SecondaryButton disabled={busy} onClick={() => setDrafts({})}>放棄修改</SecondaryButton>}<span className="text-xs text-zinc-500">只有按「儲存當日排班」才會寫入資料。</span></div>}
      </Panel>
    </>}
  </div>
}
