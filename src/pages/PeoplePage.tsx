import { Fragment, useEffect, useMemo, useState } from "react"
import { Edit3, Plus, Save, Trash2, UserRound, X } from "lucide-react"
import {
  Field,
  PageHead,
  Panel,
  PrimaryButton,
  SecondaryButton,
  inputClass,
} from "../components/ui"
import { useSystemNoticeState } from "../lib/systemNotice"
import { errorMessage } from "../lib/errors"
import { deleteEmployee, getEmployees, saveEmployee, type EmployeeForm } from "../data/employees"
import { getSettings, getStores } from "../data/settings"
import { useModulePermissions } from "../context/PermissionContext"
import {
  EMPLOYEE_POSITION_LABELS,
  EMPLOYEE_STATUS_LABELS,
  EMPLOYEE_TYPE_LABELS,
  formatMoney,
  type Employee,
  type EmployeePosition,
  type EmployeeStatus,
  type EmployeeType,
  type Store,
  type SystemSettings,
} from "../types/domain"

const blank = (settings?: SystemSettings | null): EmployeeForm => ({
  name: "",
  employeeType: "full_time",
  position: "staff",
  status: "active",
  primaryStoreId: "",
  supportStoreIds: [],
  monthlySalary: settings ? String(settings.labor.defaultMonthlySalary) : "",
  hourlyRate: settings ? String(settings.labor.defaultHourlyRate) : "",
  costMultiplierOverride: "",
  email: "",
})

export default function PeoplePage() {
  const permissions = useModulePermissions("people")
  const [stores, setStores] = useState<Store[]>([])
  const [settings, setSettings] = useState<SystemSettings | null>(null)
  const [employees, setEmployees] = useState<Employee[]>([])
  const [form, setForm] = useState<EmployeeForm>(blank())
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [storeFilter, setStoreFilter] = useState("")
  const [message, setMessage] = useSystemNoticeState()

  const load = async () => {
    setStores(await getStores())
    setSettings(await getSettings())
    setEmployees(await getEmployees())
  }
  useEffect(() => {
    void load()
  }, [])
  useEffect(() => {
    if (!showForm) return
    requestAnimationFrame(() =>
      document
        .querySelector(".people-form-panel")
        ?.scrollIntoView({ behavior: "smooth", block: "start" }),
    )
  }, [showForm])

  const storeName = (id?: string) => stores.find((store) => store.id === id)?.name ?? "尚未綁定"
  const resolvedMultiplier = (employee: Employee) => {
    if (employee.costMultiplierOverride) return employee.costMultiplierOverride
    const role = settings?.labor.roleMultipliers[employee.position]
    if (role) return role
    return employee.employeeType === "full_time"
      ? (settings?.labor.fullTimeMultiplier ?? 1)
      : (settings?.labor.partTimeMultiplier ?? 1)
  }
  const monthlyEstimate = (employee: Employee) =>
    employee.employeeType === "full_time"
      ? (employee.monthlySalary ?? 0) * resolvedMultiplier(employee)
      : 0
  const groupedEmployees = useMemo(() => {
    const visible = employees.filter(
      (employee) => !storeFilter || employee.primaryStoreId === storeFilter,
    )
    const storeGroups = stores
      .filter((store) => store.active && (!storeFilter || store.id === storeFilter))
      .map((store) => ({
        id: store.id,
        name: store.name,
        employees: visible.filter((employee) => employee.primaryStoreId === store.id),
      }))
      .filter((group) => group.employees.length > 0)
    const unassigned = visible.filter(
      (employee) =>
        !employee.primaryStoreId || !stores.some((store) => store.id === employee.primaryStoreId),
    )
    return unassigned.length
      ? [...storeGroups, { id: "unassigned", name: "尚未綁定門市", employees: unassigned }]
      : storeGroups
  }, [employees, stores, storeFilter])

  const save = async () => {
    try {
      if (editingId && !permissions.update) throw new Error("你沒有修改人員的權限")
      if (!editingId && !permissions.create) throw new Error("你沒有建立人員的權限")
      await saveEmployee(form, editingId ?? undefined)
      await load()
      setForm(blank(settings))
      setEditingId(null)
      setShowForm(false)
      setMessage("已儲存")
    } catch (error) {
      setMessage(errorMessage(error, "儲存失敗"))
    }
  }

  const edit = (employee: Employee) => {
    if (!permissions.update) return
    setEditingId(employee.id)
    setForm({
      name: employee.name,
      employeeType: employee.employeeType,
      position: employee.position,
      status: employee.status,
      primaryStoreId: employee.primaryStoreId ?? "",
      supportStoreIds: employee.supportStoreIds,
      monthlySalary: employee.monthlySalary ? String(employee.monthlySalary) : "",
      hourlyRate: employee.hourlyRate ? String(employee.hourlyRate) : "",
      costMultiplierOverride: employee.costMultiplierOverride
        ? String(employee.costMultiplierOverride)
        : "",
      email: employee.email ?? "",
    })
    setShowForm(true)
    setMessage("")
  }

  const remove = async (employee: Employee) => {
    if (!permissions.delete) return
    if (!window.confirm(`確定刪除 ${employee.name}？建議正式營運時改用「離職」保留歷史。`)) return
    await deleteEmployee(employee.id)
    await load()
    setMessage("人員已刪除")
  }

  return (
    <div>
      <PageHead
        eyebrow="PEOPLE"
        title="人員"
        text="先建立人員，再綁定門市、薪資與排班；登入帳號可另外綁定。"
      >
        {permissions.create && !showForm && (
          <PrimaryButton
            onClick={() => {
              setForm(blank(settings))
              setEditingId(null)
              setShowForm(true)
            }}
          >
            <Plus size={17} />
            建立人員
          </PrimaryButton>
        )}
      </PageHead>

      {showForm && (
        <Panel
          className="people-form-panel mt-6"
          title={editingId ? "修改人員" : "建立人員"}
          subtitle="基本資料先建立；門市與成本設定可同時填，也可之後補。"
        >
          <div className="grid gap-5 p-6 md:grid-cols-2 xl:grid-cols-3">
            <Field label="姓名">
              <input
                className={inputClass}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
            <Field label="員工類型">
              <select
                className={inputClass}
                value={form.employeeType}
                onChange={(e) => {
                  const employeeType = e.target.value as EmployeeType
                  setForm({
                    ...form,
                    employeeType,
                    monthlySalary:
                      employeeType === "full_time" && settings
                        ? String(settings.labor.defaultMonthlySalary)
                        : form.monthlySalary,
                    hourlyRate:
                      employeeType === "part_time" && settings
                        ? String(settings.labor.defaultHourlyRate)
                        : form.hourlyRate,
                  })
                }}
              >
                {(Object.keys(EMPLOYEE_TYPE_LABELS) as EmployeeType[]).map((key) => (
                  <option key={key} value={key}>
                    {EMPLOYEE_TYPE_LABELS[key]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="職位">
              <select
                className={inputClass}
                value={form.position}
                onChange={(e) => setForm({ ...form, position: e.target.value as EmployeePosition })}
              >
                {(Object.keys(EMPLOYEE_POSITION_LABELS) as EmployeePosition[]).map((key) => (
                  <option key={key} value={key}>
                    {EMPLOYEE_POSITION_LABELS[key]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="狀態">
              <select
                className={inputClass}
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as EmployeeStatus })}
              >
                {(Object.keys(EMPLOYEE_STATUS_LABELS) as EmployeeStatus[]).map((key) => (
                  <option key={key} value={key}>
                    {EMPLOYEE_STATUS_LABELS[key]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="主要門市">
              <select
                className={inputClass}
                value={form.primaryStoreId}
                onChange={(e) => setForm({ ...form, primaryStoreId: e.target.value })}
              >
                <option value="">稍後綁定</option>
                {stores.map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Email（可選）">
              <input
                className={inputClass}
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="未來綁定登入帳號"
              />
            </Field>
            {form.employeeType === "full_time" ? (
              <Field label="月薪">
                <input
                  className={inputClass}
                  type="number"
                  min="0"
                  value={form.monthlySalary}
                  onChange={(e) => setForm({ ...form, monthlySalary: e.target.value })}
                />
              </Field>
            ) : (
              <Field label="時薪">
                <input
                  className={inputClass}
                  type="number"
                  min="0"
                  value={form.hourlyRate}
                  onChange={(e) => setForm({ ...form, hourlyRate: e.target.value })}
                />
              </Field>
            )}
            <Field
              label="個人成本倍數（可選）"
              hint="留空即依職位設定，再沒有就依全公司正職/工讀預設。"
            >
              <input
                className={inputClass}
                type="number"
                min="0.01"
                step="0.01"
                value={form.costMultiplierOverride}
                onChange={(e) => setForm({ ...form, costMultiplierOverride: e.target.value })}
                placeholder="例如 1.25"
              />
            </Field>
            <Field label="支援門市" wide>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {stores.map((store) => (
                  <label
                    key={store.id}
                    className="flex items-center gap-2 rounded-md border border-zinc-800 bg-[#050505] px-3 py-3 text-sm text-zinc-300"
                  >
                    <input
                      type="checkbox"
                      checked={form.supportStoreIds.includes(store.id)}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          supportStoreIds: e.target.checked
                            ? [...form.supportStoreIds, store.id]
                            : form.supportStoreIds.filter((id) => id !== store.id),
                        })
                      }
                    />
                    {store.name}
                  </label>
                ))}
              </div>
            </Field>
          </div>
          <div className="flex flex-col gap-3 border-t border-zinc-800 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-sm text-white">{message}</span>
            <div className="flex gap-2">
              <SecondaryButton
                onClick={() => {
                  setShowForm(false)
                  setEditingId(null)
                  setForm(blank(settings))
                }}
              >
                <X size={16} />
                取消
              </SecondaryButton>
              <PrimaryButton onClick={save}>
                <Save size={16} />
                儲存人員
              </PrimaryButton>
            </div>
          </div>
        </Panel>
      )}

      <Panel
        className="mt-6"
        title="人員名單"
        subtitle={`共 ${employees.length} 人；依主要門市分類，正職成本依月薪 × 成本倍數，工讀依時薪 × 倍數 × 實際工時。`}
      >
        <div className="border-b border-zinc-800 p-5">
          <select
            className={`${inputClass} max-w-64`}
            value={storeFilter}
            onChange={(e) => setStoreFilter(e.target.value)}
          >
            <option value="">所有門市</option>
            {stores
              .filter((store) => store.active)
              .map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
          </select>
        </div>
        <div className="overflow-x-auto">
          {groupedEmployees.length === 0 ? (
            <div className="px-6 py-16 text-center text-sm text-zinc-500">
              目前沒有符合門市條件的人員
            </div>
          ) : (
            <table className="w-full min-w-[980px] text-sm">
              <thead className="bg-[#050505] text-left text-xs text-zinc-500">
                <tr>
                  <th className="px-5 py-4">姓名</th>
                  <th className="px-5 py-4">類型 / 職位</th>
                  <th className="px-5 py-4">主要門市</th>
                  <th className="px-5 py-4 text-right">薪資</th>
                  <th className="px-5 py-4 text-right">成本倍數</th>
                  <th className="px-5 py-4 text-right">正職月成本估算</th>
                  <th className="px-5 py-4">狀態</th>
                  <th className="px-5 py-4 text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {groupedEmployees.map((group) => (
                  <Fragment key={group.id}>
                    <tr className="border-t border-zinc-700 bg-white/[0.04]">
                      <td colSpan={8} className="px-5 py-3 font-medium text-white">
                        {group.name}
                        <span className="ml-2 text-xs font-normal text-zinc-500">
                          {group.employees.length} 人
                        </span>
                      </td>
                    </tr>
                    {group.employees.map((employee) => (
                      <tr
                        key={employee.id}
                        className="border-t border-zinc-800 hover:bg-white/[0.02]"
                      >
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-zinc-800 text-zinc-300">
                              <UserRound size={17} />
                            </div>
                            <div>
                              <div className="font-medium text-white">{employee.name}</div>
                              <div className="text-xs text-zinc-600">
                                {employee.email ?? "尚未綁定登入 Email"}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-4 text-zinc-300">
                          {EMPLOYEE_TYPE_LABELS[employee.employeeType]} ·{" "}
                          {EMPLOYEE_POSITION_LABELS[employee.position]}
                        </td>
                        <td className="px-5 py-4 text-zinc-300">
                          {storeName(employee.primaryStoreId)}
                        </td>
                        <td className="px-5 py-4 text-right text-zinc-300">
                          {employee.employeeType === "full_time"
                            ? formatMoney(employee.monthlySalary ?? 0)
                            : `${formatMoney(employee.hourlyRate ?? 0)}/時`}
                        </td>
                        <td className="px-5 py-4 text-right text-white">
                          × {resolvedMultiplier(employee).toFixed(2)}
                        </td>
                        <td className="px-5 py-4 text-right font-medium text-white">
                          {employee.employeeType === "full_time"
                            ? formatMoney(monthlyEstimate(employee))
                            : "依實際工時"}
                        </td>
                        <td className="px-5 py-4">
                          <span
                            className={
                              employee.status === "active" ? "text-white" : "text-zinc-500"
                            }
                          >
                            {EMPLOYEE_STATUS_LABELS[employee.status]}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-right">
                          {permissions.update && (
                            <button
                              onClick={() => edit(employee)}
                              className="mr-1 rounded-lg p-2 text-zinc-500 hover:bg-zinc-800 hover:text-white"
                            >
                              <Edit3 size={15} />
                            </button>
                          )}
                          {permissions.delete && (
                            <button
                              onClick={() => remove(employee)}
                              className="rounded-lg p-2 text-zinc-500 hover:bg-red-500/10 hover:text-red-400"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Panel>
    </div>
  )
}
