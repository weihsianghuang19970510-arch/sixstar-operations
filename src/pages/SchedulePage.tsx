import { useEffect, useMemo, useState } from "react"
import { CalendarPlus, Edit3, Save, Trash2, X } from "lucide-react"
import {
  Field,
  PageHead,
  Panel,
  PrimaryButton,
  SecondaryButton,
  Tabs,
  inputClass,
} from "../components/ui"
import { useSystemNoticeState } from "../lib/systemNotice"
import { errorMessage } from "../lib/errors"
import { getEmployees } from "../data/employees"
import {
  deleteSchedule,
  getSchedules,
  saveSchedule,
  scheduleHours,
  type ScheduleForm,
} from "../data/schedules"
import { getStores } from "../data/settings"
import { useModulePermissions } from "../context/PermissionContext"
import {
  currentMonthLocal,
  todayLocalISO,
  type Employee,
  type ScheduleRecord,
  type Store,
} from "../types/domain"

const blank = (): ScheduleForm => ({
  scheduleDate: todayLocalISO(),
  storeId: "",
  employeeId: "",
  shiftName: "早班",
  startTime: "08:00",
  endTime: "17:00",
  isLeave: false,
  leaveType: "事",
  note: "",
})

export default function SchedulePage() {
  const permissions = useModulePermissions("schedule")
  const [stores, setStores] = useState<Store[]>([])
  const [employees, setEmployees] = useState<Employee[]>([])
  const [records, setRecords] = useState<ScheduleRecord[]>([])
  const [form, setForm] = useState<ScheduleForm>(blank())
  const [editingId, setEditingId] = useState<string | null>(null)
  const [tab, setTab] = useState("calendar")
  const [month, setMonth] = useState(currentMonthLocal())
  const [storeFilter, setStoreFilter] = useState("")
  const [message, setMessage] = useSystemNoticeState()
  const load = async () => {
    setStores(await getStores())
    setEmployees(await getEmployees())
    setRecords(await getSchedules())
  }
  useEffect(() => {
    void load()
  }, [])
  const employeeName = (id: string) => employees.find((employee) => employee.id === id)?.name ?? id
  const storeName = (id: string) => stores.find((store) => store.id === id)?.name ?? id
  const filtered = useMemo(
    () =>
      records.filter(
        (record) =>
          (!month || record.scheduleDate.startsWith(month)) &&
          (!storeFilter || record.storeId === storeFilter),
      ),
    [records, month, storeFilter],
  )
  const save = async () => {
    try {
      if (editingId && !permissions.update) throw new Error("你沒有修改排班的權限")
      if (!editingId && !permissions.create) throw new Error("你沒有新增排班的權限")
      await saveSchedule(form, editingId ?? undefined)
      await load()
      setForm(blank())
      setEditingId(null)
      setMessage("已儲存")
      setTab("calendar")
    } catch (error) {
      setMessage(errorMessage(error, "儲存失敗"))
    }
  }
  const edit = (record: ScheduleRecord) => {
    if (!permissions.update) return
    setEditingId(record.id)
    setForm({
      scheduleDate: record.scheduleDate,
      storeId: record.storeId,
      employeeId: record.employeeId,
      shiftName: record.shiftName,
      startTime: record.startTime || "08:00",
      endTime: record.endTime || "17:00",
      isLeave: record.isLeave,
      leaveType: record.leaveType ?? "事",
      note: record.note,
    })
    setTab("add")
  }
  const remove = async (record: ScheduleRecord) => {
    if (!permissions.delete) return
    if (!window.confirm("確定刪除這筆排班？")) return
    try {
      await deleteSchedule(record.id)
      await load()
      setMessage("排班已刪除")
    } catch (error) {
      setMessage(errorMessage(error, "刪除失敗"))
    }
  }
  const days = month
    ? new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()
    : 31
  const activeEmployees = employees.filter(
    (employee) =>
      employee.status === "active" &&
      (!storeFilter ||
        employee.primaryStoreId === storeFilter ||
        employee.supportStoreIds.includes(storeFilter)),
  )
  const recordFor = (employeeId: string, day: number) => {
    const date = `${month}-${String(day).padStart(2, "0")}`
    return filtered.find(
      (record) => record.employeeId === employeeId && record.scheduleDate === date,
    )
  }
  return (
    <div>
      <PageHead
        eyebrow="SCHEDULE"
        title="排班"
        text="先建立人員，再安排門市班次；工讀人事成本直接依實際排班工時計算。"
      >
        {permissions.create && tab !== "add" && (
          <PrimaryButton
            onClick={() => {
              setEditingId(null)
              setForm(blank())
              setTab("add")
            }}
          >
            <CalendarPlus size={17} />
            新增班次
          </PrimaryButton>
        )}
      </PageHead>
      <Tabs
        active={tab}
        onChange={setTab}
        items={[
          { id: "calendar", label: "月班表" },
          ...(permissions.create || permissions.update
            ? [{ id: "add", label: editingId ? "修改班次" : "新增班次" }]
            : []),
          { id: "list", label: "明細" },
        ]}
      />
      {tab === "add" ? (
        <Panel className="mt-5" title={editingId ? "修改班次" : "新增班次"}>
          <div className="grid gap-5 p-6 md:grid-cols-2 xl:grid-cols-3">
            <Field label="日期">
              <input
                className={inputClass}
                type="date"
                value={form.scheduleDate}
                onChange={(e) => setForm({ ...form, scheduleDate: e.target.value })}
              />
            </Field>
            <Field label="門市">
              <select
                className={inputClass}
                value={form.storeId}
                onChange={(e) => setForm({ ...form, storeId: e.target.value })}
              >
                <option value="">請選擇門市</option>
                {stores.map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="員工">
              <select
                className={inputClass}
                value={form.employeeId}
                onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
              >
                <option value="">請選擇員工</option>
                {employees
                  .filter((employee) => employee.status === "active")
                  .map((employee) => (
                    <option key={employee.id} value={employee.id}>
                      {employee.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="是否休假">
              <select
                className={inputClass}
                value={form.isLeave ? "yes" : "no"}
                onChange={(e) => setForm({ ...form, isLeave: e.target.value === "yes" })}
              >
                <option value="no">上班</option>
                <option value="yes">休假</option>
              </select>
            </Field>
            {form.isLeave ? (
              <Field label="假別顯示">
                <input
                  className={inputClass}
                  value={form.leaveType}
                  onChange={(e) => setForm({ ...form, leaveType: e.target.value })}
                  placeholder="事 / 特 / 病"
                />
              </Field>
            ) : (
              <>
                <Field label="班別名稱">
                  <input
                    className={inputClass}
                    value={form.shiftName}
                    onChange={(e) => setForm({ ...form, shiftName: e.target.value })}
                  />
                </Field>
                <Field label="開始時間">
                  <input
                    className={inputClass}
                    type="time"
                    value={form.startTime}
                    onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                  />
                </Field>
                <Field label="結束時間">
                  <input
                    className={inputClass}
                    type="time"
                    value={form.endTime}
                    onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                  />
                </Field>
              </>
            )}
            <Field label="備註" wide>
              <input
                className={inputClass}
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
              />
            </Field>
          </div>
          <div className="flex items-center justify-between border-t border-zinc-800 px-6 py-5">
            <span className="text-sm text-white">{message}</span>
            <div className="flex gap-2">
              <SecondaryButton
                onClick={() => {
                  setEditingId(null)
                  setForm(blank())
                  setTab("calendar")
                }}
              >
                <X size={16} />
                取消
              </SecondaryButton>
              <PrimaryButton onClick={save}>
                <Save size={16} />
                儲存
              </PrimaryButton>
            </div>
          </div>
        </Panel>
      ) : tab === "calendar" ? (
        <Panel className="mt-5">
          <div className="flex flex-col gap-3 border-b border-zinc-800 p-5 sm:flex-row">
            <input
              className={`${inputClass} max-w-52`}
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
            <select
              className={`${inputClass} max-w-56`}
              value={storeFilter}
              onChange={(e) => setStoreFilter(e.target.value)}
            >
              <option value="">所有門市</option>
              {stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-max text-xs">
              <thead>
                <tr className="bg-[#050505] text-zinc-500">
                  <th className="sticky left-0 z-10 min-w-32 bg-[#050505] px-4 py-3 text-left">
                    人員
                  </th>
                  {Array.from({ length: days }, (_, index) => (
                    <th key={index} className="min-w-16 px-2 py-3 text-center">
                      {index + 1}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {activeEmployees.map((employee) => (
                  <tr key={employee.id} className="border-t border-zinc-800">
                    <td className="sticky left-0 z-10 bg-[#070707] px-4 py-3 font-medium text-zinc-200">
                      {employee.name}
                    </td>
                    {Array.from({ length: days }, (_, index) => {
                      const record = recordFor(employee.id, index + 1)
                      return (
                        <td key={index} className="px-1 py-2 text-center">
                          <button
                            disabled={!record}
                            onClick={() => record && permissions.update && edit(record)}
                            className={`w-full rounded-lg px-2 py-2 ${record?.isLeave ? "bg-zinc-800 text-zinc-400" : record ? "bg-white/10 text-white hover:bg-white/20" : "text-zinc-700"}`}
                          >
                            {record
                              ? record.isLeave
                                ? (record.leaveType ?? "休")
                                : record.shiftName
                              : "·"}
                          </button>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            {activeEmployees.length === 0 && (
              <div className="p-12 text-center text-sm text-zinc-500">
                請先建立人員，或選擇有綁定人員的門市。
              </div>
            )}
          </div>
        </Panel>
      ) : (
        <Panel className="mt-5">
          <div className="grid gap-3 border-b border-zinc-800 p-5 md:grid-cols-2">
            <input
              className={inputClass}
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
            <select
              className={inputClass}
              value={storeFilter}
              onChange={(e) => setStoreFilter(e.target.value)}
            >
              <option value="">所有門市</option>
              {stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-sm">
              <thead className="bg-[#050505] text-left text-xs text-zinc-500">
                <tr>
                  <th className="px-5 py-4">日期</th>
                  <th className="px-5 py-4">門市</th>
                  <th className="px-5 py-4">員工</th>
                  <th className="px-5 py-4">班別</th>
                  <th className="px-5 py-4 text-right">工時</th>
                  <th className="px-5 py-4 text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((record) => (
                  <tr key={record.id} className="border-t border-zinc-800">
                    <td className="px-5 py-4">{record.scheduleDate}</td>
                    <td className="px-5 py-4">{storeName(record.storeId)}</td>
                    <td className="px-5 py-4 text-white">{employeeName(record.employeeId)}</td>
                    <td className="px-5 py-4">
                      {record.isLeave
                        ? `${record.leaveType ?? "休"}假`
                        : `${record.shiftName} ${record.startTime}–${record.endTime}`}
                    </td>
                    <td className="px-5 py-4 text-right">
                      {record.isLeave ? "—" : `${scheduleHours(record).toFixed(1)}h`}
                    </td>
                    <td className="px-5 py-4 text-right">
                      {permissions.update && (
                        <button
                          onClick={() => edit(record)}
                          className="mr-1 rounded-lg p-2 text-zinc-500 hover:text-white"
                        >
                          <Edit3 size={15} />
                        </button>
                      )}
                      {permissions.delete && (
                        <button
                          onClick={() => remove(record)}
                          className="rounded-lg p-2 text-zinc-500 hover:text-red-400"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  )
}
