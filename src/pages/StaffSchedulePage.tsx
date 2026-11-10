import { useEffect, useMemo, useState } from "react"
import { Save, Search, UserRoundPlus, X } from "lucide-react"
import { deleteEmployee, getEmployees, saveEmployee, type EmployeeForm } from "../data/employees"
import { deleteSchedule, getSchedules, saveSchedule, type ScheduleForm } from "../data/schedules"
import { getStores } from "../data/settings"
import {
  currentMonthLocal,
  EMPLOYEE_POSITION_LABELS,
  EMPLOYEE_STATUS_LABELS,
  EMPLOYEE_TYPE_LABELS,
  formatMoney,
  hoursBetween,
  todayLocalISO,
  type Employee,
  type EmployeePosition,
  type EmployeeStatus,
  type EmployeeType,
  type ScheduleRecord,
  type Store,
} from "../types/domain"
import {
  DeleteButton,
  EditButton,
  EmptyRow,
  Field,
  PageHead,
  Panel,
  PrimaryButton,
  SecondaryButton,
  StatusPill,
  Tabs,
  TableWrap,
  Td,
  Th,
  inputClass,
} from "../components/ui"

function emptyEmployeeForm(): EmployeeForm {
  return {
    name: "",
    employeeType: "full_time",
    position: "staff",
    status: "active",
    primaryStoreId: "",
    supportStoreIds: [],
    monthlySalary: "",
    hourlyRate: "",
    lineUserId: "",
  }
}

function emptyScheduleForm(): ScheduleForm {
  return {
    scheduleDate: todayLocalISO(),
    storeId: "",
    employeeId: "",
    shiftName: "早班",
    startTime: "08:00",
    endTime: "17:00",
    isLeave: false,
    leaveType: "事",
    note: "",
  }
}

export default function StaffSchedulePage() {
  const [tab, setTab] = useState<"staff" | "schedule">("staff")
  const [stores, setStores] = useState<Store[]>([])
  const [employees, setEmployees] = useState<Employee[]>([])
  const [schedules, setSchedules] = useState<ScheduleRecord[]>([])

  const [employeeForm, setEmployeeForm] = useState<EmployeeForm>(emptyEmployeeForm())
  const [employeeEditingId, setEmployeeEditingId] = useState<string | null>(null)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [employeeMessage, setEmployeeMessage] = useState("")
  const [employeeSearch, setEmployeeSearch] = useState("")

  const [scheduleForm, setScheduleForm] = useState<ScheduleForm>(emptyScheduleForm())
  const [scheduleEditingId, setScheduleEditingId] = useState<string | null>(null)
  const [scheduleMessage, setScheduleMessage] = useState("")
  const [scheduleMonth, setScheduleMonth] = useState(currentMonthLocal())
  const [scheduleStore, setScheduleStore] = useState("")

  const load = async () => {
    setStores(await getStores())
    setEmployees(await getEmployees())
    setSchedules(await getSchedules())
  }

  useEffect(() => {
    void load()
  }, [])

  const storeName = (id?: string) =>
    id ? stores.find((store) => store.id === id)?.name || id : "未綁定"
  const employeeName = (id: string) => employees.find((employee) => employee.id === id)?.name || id

  const filteredEmployees = useMemo(() => {
    const keyword = employeeSearch.trim().toLowerCase()
    return employees.filter(
      (employee) =>
        !keyword ||
        employee.name.toLowerCase().includes(keyword) ||
        storeName(employee.primaryStoreId).toLowerCase().includes(keyword) ||
        EMPLOYEE_POSITION_LABELS[employee.position].includes(keyword),
    )
  }, [employees, employeeSearch, stores])

  const filteredSchedules = useMemo(
    () =>
      schedules.filter(
        (schedule) =>
          (!scheduleMonth || schedule.scheduleDate.startsWith(scheduleMonth)) &&
          (!scheduleStore || schedule.storeId === scheduleStore),
      ),
    [schedules, scheduleMonth, scheduleStore],
  )

  const saveEmployeeRecord = async () => {
    try {
      setEmployeeMessage("")
      await saveEmployee(employeeForm, employeeEditingId || undefined)
      await load()
      setEmployeeEditingId(null)
      setEmployeeForm(emptyEmployeeForm())
      setShowAdvanced(false)
      setEmployeeMessage("已儲存")
    } catch (error) {
      setEmployeeMessage(error instanceof Error ? error.message : "儲存失敗")
    }
  }

  const editEmployee = (employee: Employee) => {
    setEmployeeEditingId(employee.id)
    setEmployeeForm({
      name: employee.name,
      employeeType: employee.employeeType,
      position: employee.position,
      status: employee.status,
      primaryStoreId: employee.primaryStoreId || "",
      supportStoreIds: employee.supportStoreIds || [],
      monthlySalary: employee.monthlySalary !== undefined ? String(employee.monthlySalary) : "",
      hourlyRate: employee.hourlyRate !== undefined ? String(employee.hourlyRate) : "",
      lineUserId: employee.lineUserId || "",
    })
    setShowAdvanced(true)
    setEmployeeMessage("")
  }

  const removeEmployee = async (employee: Employee) => {
    if (!window.confirm(`確定刪除員工「${employee.name}」？`)) return
    await deleteEmployee(employee.id)
    await load()
  }

  const saveScheduleRecord = async () => {
    try {
      setScheduleMessage("")
      await saveSchedule(scheduleForm, scheduleEditingId || undefined)
      await load()
      setScheduleEditingId(null)
      setScheduleForm(emptyScheduleForm())
      setScheduleMessage("已儲存")
    } catch (error) {
      setScheduleMessage(error instanceof Error ? error.message : "儲存失敗")
    }
  }

  const editSchedule = (schedule: ScheduleRecord) => {
    setScheduleEditingId(schedule.id)
    setScheduleForm({
      scheduleDate: schedule.scheduleDate,
      storeId: schedule.storeId,
      employeeId: schedule.employeeId,
      shiftName: schedule.shiftName,
      startTime: schedule.startTime || "08:00",
      endTime: schedule.endTime || "17:00",
      isLeave: schedule.isLeave,
      leaveType: schedule.leaveType || "事",
      note: schedule.note,
    })
    setScheduleMessage("")
  }

  const removeSchedule = async (schedule: ScheduleRecord) => {
    if (
      !window.confirm(
        `確定刪除 ${schedule.scheduleDate}「${employeeName(schedule.employeeId)}」班表？`,
      )
    )
      return
    await deleteSchedule(schedule.id)
    await load()
  }

  const toggleSupportStore = (storeId: string) => {
    setEmployeeForm((current) => ({
      ...current,
      supportStoreIds: current.supportStoreIds.includes(storeId)
        ? current.supportStoreIds.filter((id) => id !== storeId)
        : [...current.supportStoreIds, storeId],
    }))
  }

  return (
    <div className="page-enter">
      <PageHead
        eyebrow="PEOPLE & SCHEDULE"
        title="人員與排班"
        text="先建立人員，再依需要綁定門市、薪資與班表。"
      />

      <Tabs
        active={tab}
        onChange={(id) => setTab(id as "staff" | "schedule")}
        items={[
          { id: "staff", label: "人員管理", count: employees.length },
          { id: "schedule", label: "排班", count: schedules.length },
        ]}
      />

      {tab === "staff" ? (
        <div className="mt-5 grid gap-5 xl:grid-cols-[420px_1fr]">
          <Panel
            title={employeeEditingId ? "修改人員" : "新增人員"}
            subtitle="可以先建立基本資料，之後再補門市與薪資"
          >
            <div className="grid gap-5 p-6">
              <Field label="姓名">
                <input
                  className={inputClass}
                  placeholder="員工姓名"
                  value={employeeForm.name}
                  onChange={(e) => setEmployeeForm({ ...employeeForm, name: e.target.value })}
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="員工類型">
                  <select
                    className={inputClass}
                    value={employeeForm.employeeType}
                    onChange={(e) =>
                      setEmployeeForm({
                        ...employeeForm,
                        employeeType: e.target.value as EmployeeType,
                      })
                    }
                  >
                    <option value="full_time">正職</option>
                    <option value="part_time">工讀</option>
                  </select>
                </Field>
                <Field label="職位">
                  <select
                    className={inputClass}
                    value={employeeForm.position}
                    onChange={(e) =>
                      setEmployeeForm({
                        ...employeeForm,
                        position: e.target.value as EmployeePosition,
                      })
                    }
                  >
                    <option value="staff">店員</option>
                    <option value="manager">店長</option>
                    <option value="admin">管理員</option>
                  </select>
                </Field>
              </div>
              <Field label="狀態">
                <select
                  className={inputClass}
                  value={employeeForm.status}
                  onChange={(e) =>
                    setEmployeeForm({ ...employeeForm, status: e.target.value as EmployeeStatus })
                  }
                >
                  <option value="active">在職</option>
                  <option value="inactive">離職</option>
                </select>
              </Field>

              <button
                onClick={() => setShowAdvanced((value) => !value)}
                className="rounded-xl border border-dashed border-slate-700 px-4 py-3 text-left text-sm text-slate-400 transition hover:border-slate-600 hover:text-white"
              >
                {showAdvanced ? "收合進階設定" : "＋ 綁定門市 / 薪資 / LINE"}
              </button>

              {showAdvanced && (
                <div className="space-y-5 rounded-xl border border-slate-800 bg-[#0d141f] p-4">
                  <Field label="主要門市">
                    <select
                      className={inputClass}
                      value={employeeForm.primaryStoreId}
                      onChange={(e) =>
                        setEmployeeForm({ ...employeeForm, primaryStoreId: e.target.value })
                      }
                    >
                      <option value="">尚未綁定</option>
                      {stores.map((store) => (
                        <option key={store.id} value={store.id}>
                          {store.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <div>
                    <div className="mb-2 text-xs font-medium text-slate-400">支援門市</div>
                    <div className="flex flex-wrap gap-2">
                      {stores.map((store) => (
                        <button
                          key={store.id}
                          type="button"
                          onClick={() => toggleSupportStore(store.id)}
                          className={`rounded-lg border px-3 py-2 text-xs transition ${employeeForm.supportStoreIds.includes(store.id) ? "border-amber-400/30 bg-amber-400/10 text-amber-300" : "border-slate-700 text-slate-500 hover:text-white"}`}
                        >
                          {store.name}
                        </button>
                      ))}
                    </div>
                  </div>
                  {employeeForm.employeeType === "full_time" ? (
                    <Field label="月薪">
                      <input
                        className={inputClass}
                        type="number"
                        min="0"
                        placeholder="0"
                        value={employeeForm.monthlySalary}
                        onChange={(e) =>
                          setEmployeeForm({ ...employeeForm, monthlySalary: e.target.value })
                        }
                      />
                    </Field>
                  ) : (
                    <Field label="時薪">
                      <input
                        className={inputClass}
                        type="number"
                        min="0"
                        placeholder="0"
                        value={employeeForm.hourlyRate}
                        onChange={(e) =>
                          setEmployeeForm({ ...employeeForm, hourlyRate: e.target.value })
                        }
                      />
                    </Field>
                  )}
                  <Field label="LINE User ID">
                    <input
                      className={inputClass}
                      placeholder="選填"
                      value={employeeForm.lineUserId}
                      onChange={(e) =>
                        setEmployeeForm({ ...employeeForm, lineUserId: e.target.value })
                      }
                    />
                  </Field>
                </div>
              )}
            </div>
            <div className="flex flex-col gap-3 border-t border-slate-800 px-6 py-5">
              <span
                className={
                  employeeMessage === "已儲存"
                    ? "text-sm text-emerald-400"
                    : "text-sm text-amber-300"
                }
              >
                {employeeMessage}
              </span>
              <div className="flex gap-2">
                {employeeEditingId && (
                  <SecondaryButton
                    onClick={() => {
                      setEmployeeEditingId(null)
                      setEmployeeForm(emptyEmployeeForm())
                      setShowAdvanced(false)
                      setEmployeeMessage("")
                    }}
                  >
                    <X size={16} />
                    取消
                  </SecondaryButton>
                )}
                <PrimaryButton className="flex-1" onClick={saveEmployeeRecord}>
                  <UserRoundPlus size={16} />
                  {employeeEditingId ? "儲存修改" : "建立人員"}
                </PrimaryButton>
              </div>
            </div>
          </Panel>

          <Panel>
            <div className="border-b border-slate-800 p-5">
              <div className="relative">
                <Search
                  size={16}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500"
                />
                <input
                  className={`${inputClass} pl-11`}
                  placeholder="搜尋姓名、門市或職位..."
                  value={employeeSearch}
                  onChange={(e) => setEmployeeSearch(e.target.value)}
                />
              </div>
            </div>
            <TableWrap>
              <table className="w-full min-w-[900px]">
                <thead className="bg-[#0e151f]">
                  <tr>
                    <Th>姓名</Th>
                    <Th>類型</Th>
                    <Th>職位</Th>
                    <Th>主要門市</Th>
                    <Th right>薪資</Th>
                    <Th>狀態</Th>
                    <Th right>操作</Th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEmployees.length === 0 ? (
                    <EmptyRow colSpan={7} text="目前尚未建立人員" />
                  ) : (
                    filteredEmployees.map((employee) => (
                      <tr
                        key={employee.id}
                        className="border-t border-slate-800 hover:bg-white/[0.02]"
                      >
                        <Td strong>{employee.name}</Td>
                        <Td>{EMPLOYEE_TYPE_LABELS[employee.employeeType]}</Td>
                        <Td>{EMPLOYEE_POSITION_LABELS[employee.position]}</Td>
                        <Td>{storeName(employee.primaryStoreId)}</Td>
                        <Td right>
                          {employee.employeeType === "full_time"
                            ? formatMoney(employee.monthlySalary || 0)
                            : `${formatMoney(employee.hourlyRate || 0)} / 時`}
                        </Td>
                        <Td>
                          <StatusPill
                            active={employee.status === "active"}
                            activeText={EMPLOYEE_STATUS_LABELS.active}
                            inactiveText={EMPLOYEE_STATUS_LABELS.inactive}
                          />
                        </Td>
                        <Td right>
                          <EditButton onClick={() => editEmployee(employee)} />
                          <DeleteButton onClick={() => void removeEmployee(employee)} />
                        </Td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </TableWrap>
          </Panel>
        </div>
      ) : (
        <div className="mt-5 grid gap-5 xl:grid-cols-[420px_1fr]">
          <Panel
            title={scheduleEditingId ? "修改班表" : "新增班表"}
            subtitle="基本排班功能；之後可再加入自動排班規則"
          >
            <div className="grid gap-5 p-6">
              <Field label="日期">
                <input
                  className={inputClass}
                  type="date"
                  value={scheduleForm.scheduleDate}
                  onChange={(e) =>
                    setScheduleForm({ ...scheduleForm, scheduleDate: e.target.value })
                  }
                />
              </Field>
              <Field label="門市">
                <select
                  className={inputClass}
                  value={scheduleForm.storeId}
                  onChange={(e) => setScheduleForm({ ...scheduleForm, storeId: e.target.value })}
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
                  value={scheduleForm.employeeId}
                  onChange={(e) => setScheduleForm({ ...scheduleForm, employeeId: e.target.value })}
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
              <label className="flex items-center gap-3 rounded-xl border border-slate-700 bg-[#0d141f] px-4 py-3 text-sm text-slate-300">
                <input
                  type="checkbox"
                  checked={scheduleForm.isLeave}
                  onChange={(e) => setScheduleForm({ ...scheduleForm, isLeave: e.target.checked })}
                />
                今天休假
              </label>
              {scheduleForm.isLeave ? (
                <Field label="假別">
                  <select
                    className={inputClass}
                    value={scheduleForm.leaveType}
                    onChange={(e) =>
                      setScheduleForm({ ...scheduleForm, leaveType: e.target.value })
                    }
                  >
                    <option value="事">事</option>
                    <option value="特">特</option>
                    <option value="病">病</option>
                    <option value="公">公</option>
                  </select>
                </Field>
              ) : (
                <>
                  <Field label="班別名稱">
                    <input
                      className={inputClass}
                      placeholder="早班 / 中班 / 晚班"
                      value={scheduleForm.shiftName}
                      onChange={(e) =>
                        setScheduleForm({ ...scheduleForm, shiftName: e.target.value })
                      }
                    />
                  </Field>
                  <div className="grid grid-cols-2 gap-4">
                    <Field label="開始">
                      <input
                        className={inputClass}
                        type="time"
                        value={scheduleForm.startTime}
                        onChange={(e) =>
                          setScheduleForm({ ...scheduleForm, startTime: e.target.value })
                        }
                      />
                    </Field>
                    <Field label="結束">
                      <input
                        className={inputClass}
                        type="time"
                        value={scheduleForm.endTime}
                        onChange={(e) =>
                          setScheduleForm({ ...scheduleForm, endTime: e.target.value })
                        }
                      />
                    </Field>
                  </div>
                </>
              )}
              <Field label="備註">
                <textarea
                  className={`${inputClass} h-auto min-h-20 py-3`}
                  placeholder="選填"
                  value={scheduleForm.note}
                  onChange={(e) => setScheduleForm({ ...scheduleForm, note: e.target.value })}
                />
              </Field>
            </div>
            <div className="flex flex-col gap-3 border-t border-slate-800 px-6 py-5">
              <span
                className={
                  scheduleMessage === "已儲存"
                    ? "text-sm text-emerald-400"
                    : "text-sm text-amber-300"
                }
              >
                {scheduleMessage}
              </span>
              <div className="flex gap-2">
                {scheduleEditingId && (
                  <SecondaryButton
                    onClick={() => {
                      setScheduleEditingId(null)
                      setScheduleForm(emptyScheduleForm())
                      setScheduleMessage("")
                    }}
                  >
                    <X size={16} />
                    取消
                  </SecondaryButton>
                )}
                <PrimaryButton className="flex-1" onClick={saveScheduleRecord}>
                  <Save size={16} />
                  儲存班表
                </PrimaryButton>
              </div>
            </div>
          </Panel>

          <Panel>
            <div className="grid gap-3 border-b border-slate-800 p-5 md:grid-cols-2">
              <input
                className={inputClass}
                type="month"
                value={scheduleMonth}
                onChange={(e) => setScheduleMonth(e.target.value)}
              />
              <select
                className={inputClass}
                value={scheduleStore}
                onChange={(e) => setScheduleStore(e.target.value)}
              >
                <option value="">所有門市</option>
                {stores.map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.name}
                  </option>
                ))}
              </select>
            </div>
            <TableWrap>
              <table className="w-full min-w-[900px]">
                <thead className="bg-[#0e151f]">
                  <tr>
                    <Th>日期</Th>
                    <Th>門市</Th>
                    <Th>員工</Th>
                    <Th>班別 / 假別</Th>
                    <Th>時間</Th>
                    <Th right>時數</Th>
                    <Th>備註</Th>
                    <Th right>操作</Th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSchedules.length === 0 ? (
                    <EmptyRow colSpan={8} text="目前沒有班表資料" />
                  ) : (
                    filteredSchedules.map((schedule) => (
                      <tr
                        key={schedule.id}
                        className="border-t border-slate-800 hover:bg-white/[0.02]"
                      >
                        <Td>{schedule.scheduleDate}</Td>
                        <Td>{storeName(schedule.storeId)}</Td>
                        <Td strong>{employeeName(schedule.employeeId)}</Td>
                        <Td>
                          {schedule.isLeave
                            ? `${schedule.leaveType || "事"}假`
                            : schedule.shiftName}
                        </Td>
                        <Td>
                          {schedule.isLeave ? "—" : `${schedule.startTime}–${schedule.endTime}`}
                        </Td>
                        <Td right>
                          {schedule.isLeave
                            ? "—"
                            : `${hoursBetween(schedule.startTime, schedule.endTime).toFixed(1)}h`}
                        </Td>
                        <Td>{schedule.note || "—"}</Td>
                        <Td right>
                          <EditButton onClick={() => editSchedule(schedule)} />
                          <DeleteButton onClick={() => void removeSchedule(schedule)} />
                        </Td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </TableWrap>
          </Panel>
        </div>
      )}
    </div>
  )
}
