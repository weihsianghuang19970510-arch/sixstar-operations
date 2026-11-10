import {
  type Employee,
  type EmployeePosition,
  type EmployeeStatus,
  type EmployeeType,
  createId,
  nowISO,
  todayLocalISO,
} from "../types/domain"
import { supabase, supabaseConfigured } from "../lib/supabase"
import { readJSON, subscribeStorage, writeJSON } from "./storage"

const KEY = "sixstar_operations_employees_v2"
const EVENT = "sixstar-employees-updated"

export interface EmployeeForm {
  name: string
  employeeType: EmployeeType
  position: EmployeePosition
  status: EmployeeStatus
  primaryStoreId: string
  supportStoreIds: string[]
  monthlySalary: string
  hourlyRate: string
  costMultiplierOverride: string
  email: string
}

const codeFromJoin = (value: unknown): string => {
  if (Array.isArray(value))
    return String((value[0] as Record<string, unknown> | undefined)?.code ?? "")
  if (value && typeof value === "object")
    return String((value as Record<string, unknown>).code ?? "")
  return ""
}

const fromRow = (
  row: Record<string, unknown>,
  supportStoreIds: string[] = [],
  multiplier?: number,
): Employee => ({
  id: String(row.id),
  name: String(row.full_name),
  employeeType: (codeFromJoin(row.employee_types) || "full_time") as EmployeeType,
  position: (codeFromJoin(row.positions) || "staff") as EmployeePosition,
  status: row.is_active ? "active" : "inactive",
  primaryStoreId: row.primary_store_id ? String(row.primary_store_id) : undefined,
  supportStoreIds,
  monthlySalary: row.monthly_salary == null ? undefined : Number(row.monthly_salary),
  hourlyRate: row.hourly_rate == null ? undefined : Number(row.hourly_rate),
  costMultiplierOverride: multiplier,
  email: undefined,
  createdAt: String(row.created_at),
  updatedAt: String(row.updated_at),
})

async function lookupId(table: "employee_types" | "positions", code: string): Promise<string> {
  if (!supabase) throw new Error("Supabase 未連線")
  const { data, error } = await supabase
    .from(table)
    .select("id")
    .eq("code", code)
    .is("deleted_at", null)
    .maybeSingle()
  if (error) throw error
  if (!data?.id) throw new Error(`找不到設定：${code}`)
  return String(data.id)
}

export async function getEmployees(): Promise<Employee[]> {
  if (supabaseConfigured && supabase) {
    const [
      { data, error },
      { data: assignments, error: assignmentError },
      { data: rules, error: ruleError },
    ] = await Promise.all([
      supabase
        .from("employees")
        .select(
          "id,full_name,employee_type_id,position_id,primary_store_id,monthly_salary,hourly_rate,is_active,created_at,updated_at,employee_types(code),positions(code)",
        )
        .is("deleted_at", null)
        .order("full_name"),
      supabase
        .from("employee_store_assignments")
        .select("employee_id,store_id,is_active,start_date,end_date"),
      supabase
        .from("labor_cost_rules")
        .select("employee_id,multiplier,effective_from,effective_to,is_active")
        .eq("rule_scope", "employee")
        .eq("is_active", true)
        .is("deleted_at", null)
        .order("effective_from", { ascending: false }),
    ])
    if (error) throw error
    if (assignmentError) throw assignmentError
    if (ruleError) throw ruleError
    const today = todayLocalISO()
    return (data ?? [])
      .map((row) => {
        const id = String(row.id)
        const support = (assignments ?? [])
          .filter(
            (a) =>
              String(a.employee_id) === id &&
              Boolean(a.is_active) &&
              (!a.start_date || String(a.start_date) <= today) &&
              (!a.end_date || String(a.end_date) >= today),
          )
          .map((a) => String(a.store_id))
        const rule = (rules ?? []).find(
          (r) =>
            String(r.employee_id) === id &&
            (!r.effective_from || String(r.effective_from) <= today) &&
            (!r.effective_to || String(r.effective_to) >= today),
        )
        return fromRow(
          row as unknown as Record<string, unknown>,
          support,
          rule ? Number(rule.multiplier) : undefined,
        )
      })
      .sort((a, b) =>
        a.status !== b.status
          ? a.status === "active"
            ? -1
            : 1
          : a.name.localeCompare(b.name, "zh-TW"),
      )
  }
  return readJSON<Employee[]>(KEY, []).sort((a, b) =>
    a.status !== b.status
      ? a.status === "active"
        ? -1
        : 1
      : a.name.localeCompare(b.name, "zh-TW"),
  )
}

async function syncSupportStores(employeeId: string, storeIds: string[]) {
  if (!supabase) return
  const today = todayLocalISO()
  const { data: rows, error } = await supabase
    .from("employee_store_assignments")
    .select("id,store_id,is_active")
    .eq("employee_id", employeeId)
  if (error) throw error
  const wanted = new Set(storeIds)
  for (const row of rows ?? []) {
    const storeId = String(row.store_id)
    const shouldBeActive = wanted.has(storeId)
    if (Boolean(row.is_active) !== shouldBeActive) {
      const { error: updateError } = await supabase
        .from("employee_store_assignments")
        .update({ is_active: shouldBeActive, end_date: shouldBeActive ? null : today })
        .eq("id", row.id)
      if (updateError) throw updateError
    }
    if (shouldBeActive) wanted.delete(storeId)
  }
  for (const storeId of wanted) {
    const { error: insertError } = await supabase
      .from("employee_store_assignments")
      .insert({ employee_id: employeeId, store_id: storeId, start_date: today, is_active: true })
    if (insertError) throw insertError
  }
}

async function syncMultiplier(employeeId: string, multiplier?: number) {
  if (!supabase) return
  const { data: rows, error } = await supabase
    .from("labor_cost_rules")
    .select("id,multiplier")
    .eq("rule_scope", "employee")
    .eq("employee_id", employeeId)
    .eq("is_active", true)
    .is("deleted_at", null)
    .order("effective_from", { ascending: false })
  if (error) throw error
  const current = rows?.[0]
  if (multiplier === undefined) {
    for (const row of rows ?? []) {
      const { error: updateError } = await supabase
        .from("labor_cost_rules")
        .update({ is_active: false, effective_to: todayLocalISO() })
        .eq("id", row.id)
      if (updateError) throw updateError
    }
    return
  }
  if (current) {
    const { error: updateError } = await supabase
      .from("labor_cost_rules")
      .update({ multiplier, is_active: true })
      .eq("id", current.id)
    if (updateError) throw updateError
    return
  }
  const { error: insertError } = await supabase.from("labor_cost_rules").insert({
    rule_scope: "employee",
    employee_id: employeeId,
    multiplier,
    effective_from: todayLocalISO(),
    is_active: true,
  })
  if (insertError) throw insertError
}

async function syncCompensationHistory(
  employeeId: string,
  employeeTypeId: string,
  positionId: string,
  monthlySalary?: number,
  hourlyRate?: number,
) {
  if (!supabase) return
  const today = todayLocalISO()
  const { data: current, error } = await supabase
    .from("employee_compensation_history")
    .select(
      "id,effective_from,effective_to,employee_type_id,position_id,monthly_salary,hourly_rate",
    )
    .eq("employee_id", employeeId)
    .is("deleted_at", null)
    .order("effective_from", { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  const same =
    current &&
    String(current.employee_type_id) === employeeTypeId &&
    String(current.position_id) === positionId &&
    Number(current.monthly_salary ?? 0) === Number(monthlySalary ?? 0) &&
    Number(current.hourly_rate ?? 0) === Number(hourlyRate ?? 0)
  if (same) return
  if (current && String(current.effective_from) === today) {
    const { error: updateError } = await supabase
      .from("employee_compensation_history")
      .update({
        employee_type_id: employeeTypeId,
        position_id: positionId,
        monthly_salary: monthlySalary ?? null,
        hourly_rate: hourlyRate ?? null,
      })
      .eq("id", current.id)
    if (updateError) throw updateError
    return
  }
  if (current && !current.effective_to) {
    const d = new Date(`${today}T12:00:00`)
    d.setDate(d.getDate() - 1)
    const yesterday = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
    const { error: closeError } = await supabase
      .from("employee_compensation_history")
      .update({ effective_to: yesterday })
      .eq("id", current.id)
    if (closeError) throw closeError
  }
  const { error: insertError } = await supabase.from("employee_compensation_history").insert({
    employee_id: employeeId,
    employee_type_id: employeeTypeId,
    position_id: positionId,
    monthly_salary: monthlySalary ?? null,
    hourly_rate: hourlyRate ?? null,
    effective_from: today,
  })
  if (insertError) throw insertError
}

export async function saveEmployee(form: EmployeeForm, editingId?: string): Promise<Employee> {
  if (!form.name.trim()) throw new Error("請輸入姓名")
  const monthlySalary = form.monthlySalary ? Number(form.monthlySalary) : undefined
  const hourlyRate = form.hourlyRate ? Number(form.hourlyRate) : undefined
  const multiplier = form.costMultiplierOverride ? Number(form.costMultiplierOverride) : undefined
  if (form.employeeType === "full_time" && (!monthlySalary || monthlySalary < 0))
    throw new Error("正職請設定月薪")
  if (form.employeeType === "part_time" && (!hourlyRate || hourlyRate < 0))
    throw new Error("工讀請設定時薪")
  if (multiplier !== undefined && multiplier <= 0) throw new Error("個人成本倍數必須大於 0")

  if (supabaseConfigured && supabase) {
    const [employeeTypeId, positionId] = await Promise.all([
      lookupId("employee_types", form.employeeType),
      lookupId("positions", form.position),
    ])
    const payload = {
      full_name: form.name.trim(),
      employee_type_id: employeeTypeId,
      position_id: positionId,
      primary_store_id: form.primaryStoreId || null,
      monthly_salary: monthlySalary ?? null,
      hourly_rate: hourlyRate ?? null,
      is_active: form.status === "active",
      termination_date: form.status === "inactive" ? todayLocalISO() : null,
    }
    const result = editingId
      ? await supabase.from("employees").update(payload).eq("id", editingId).select("id").single()
      : await supabase.from("employees").insert(payload).select("id").single()
    if (result.error) throw result.error
    const id = String(result.data.id)
    const support = form.supportStoreIds.filter(
      (storeId) => storeId && storeId !== form.primaryStoreId,
    )
    await Promise.all([
      syncSupportStores(id, support),
      syncMultiplier(id, multiplier),
      syncCompensationHistory(id, employeeTypeId, positionId, monthlySalary, hourlyRate),
    ])
    const employees = await getEmployees()
    const saved = employees.find((e) => e.id === id)
    if (!saved) throw new Error("員工已儲存，但無法重新載入")
    return saved
  }

  const records = readJSON<Employee[]>(KEY, [])
  const index = editingId ? records.findIndex((record) => record.id === editingId) : -1
  const timestamp = nowISO()
  const employee: Employee = {
    id: editingId ?? createId("employee"),
    name: form.name.trim(),
    employeeType: form.employeeType,
    position: form.position,
    status: form.status,
    primaryStoreId: form.primaryStoreId || undefined,
    supportStoreIds: form.supportStoreIds,
    monthlySalary,
    hourlyRate,
    costMultiplierOverride: multiplier,
    email: form.email.trim() || undefined,
    createdAt: index >= 0 ? records[index].createdAt : timestamp,
    updatedAt: timestamp,
  }
  if (index >= 0) records[index] = employee
  else records.push(employee)
  writeJSON(KEY, records, EVENT)
  return employee
}

export async function deleteEmployee(id: string): Promise<void> {
  if (supabaseConfigured && supabase) {
    const { error } = await supabase
      .from("employees")
      .update({ deleted_at: new Date().toISOString(), is_active: false })
      .eq("id", id)
    if (error) throw error
    return
  }
  writeJSON(
    KEY,
    readJSON<Employee[]>(KEY, []).filter((record) => record.id !== id),
    EVENT,
  )
}

export function subscribeEmployees(callback: () => void): () => void {
  if (supabaseConfigured && supabase) {
    const client = supabase
    const channel = client
      .channel(`employees-watch-${Date.now()}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "employees" }, callback)
      .subscribe()
    return () => {
      void client.removeChannel(channel)
    }
  }
  return subscribeStorage(KEY, EVENT, callback)
}
