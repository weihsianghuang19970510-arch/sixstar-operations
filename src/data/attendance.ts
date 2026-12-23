import { readPages } from "./readPages"
import {
  createId,
  nowISO,
  type Employee,
  type EmployeePosition,
  type EmployeeType,
} from "../types/domain"
import { supabase, supabaseConfigured } from "../lib/supabase"
import { readJSON, subscribeStorage, writeJSON } from "./storage"

export const ATTENDANCE_KEY = "sixstar_operations_daily_attendance_v1"
export const ATTENDANCE_EVENT = "sixstar-attendance-updated"

export interface LocalAttendanceRecord {
  id: string
  attendanceDate: string
  storeId: string
  employeeId: string
  employeeName: string
  employeeTypeCode: EmployeeType
  employeeTypeName: string
  positionName: string
  scheduleId?: string
  actualStartTime: string
  actualEndTime: string
  crossesMidnight: boolean
  breakMinutes: number
  workedHours: number | null
  laborCost: number
  note: string
  createdAt: string
  updatedAt: string
}

export interface LaborCostRow {
  costDate: string
  storeId: string
  employeeId: string
  laborCost: number
}

export function readLocalAttendance(): LocalAttendanceRecord[] {
  return readJSON<LocalAttendanceRecord[]>(ATTENDANCE_KEY, [])
}

export function writeLocalAttendance(rows: LocalAttendanceRecord[]): void {
  writeJSON(ATTENDANCE_KEY, rows, ATTENDANCE_EVENT)
}

export function makeLocalAttendanceId(): string {
  return createId("attendance")
}

export function localAttendanceTimestamp(): string {
  return nowISO()
}

export function positionLabel(position: EmployeePosition): string {
  return position === "manager" ? "店長" : position === "admin" ? "管理員" : "店員"
}

export function employeeTypeLabel(type: EmployeeType): string {
  return type === "full_time" ? "正職" : "工讀"
}

export function localLaborCost(
  employee: Employee,
  workedHours: number | null,
  date: string,
): number {
  const multiplier =
    employee.costMultiplierOverride && employee.costMultiplierOverride > 0
      ? employee.costMultiplierOverride
      : 1
  if (employee.employeeType === "part_time")
    return Math.round((employee.hourlyRate ?? 0) * (workedHours ?? 0) * multiplier * 100) / 100
  const [year, month] = date.split("-").map(Number)
  const days = new Date(year, month, 0).getDate()
  return Math.round((((employee.monthlySalary ?? 0) * multiplier) / Math.max(days, 1)) * 100) / 100
}

export async function getLaborCostRows(
  startDate: string,
  endDate: string,
  storeIds: string[] = [],
): Promise<LaborCostRow[]> {
  if (supabaseConfigured && supabase) {
    let query = supabase
      .from("labor_cost_daily")
      .select("cost_date,store_id,employee_id,labor_cost")
      .gte("cost_date", startDate)
      .lte("cost_date", endDate)
    if (storeIds.length) query = query.in("store_id", storeIds)
    const ordered = query.order("cost_date").order("store_id").order("employee_id")
    const data = await readPages((from, to) => ordered.range(from, to))
    return (data ?? []).map((row) => ({
      costDate: String(row.cost_date),
      storeId: String(row.store_id),
      employeeId: String(row.employee_id),
      laborCost: Number(row.labor_cost ?? 0),
    }))
  }
  return readLocalAttendance()
    .filter(
      (row) =>
        row.attendanceDate >= startDate &&
        row.attendanceDate <= endDate &&
        (!storeIds.length || storeIds.includes(row.storeId)),
    )
    .map((row) => ({
      costDate: row.attendanceDate,
      storeId: row.storeId,
      employeeId: row.employeeId,
      laborCost: row.laborCost,
    }))
}

export function subscribeAttendance(callback: () => void): () => void {
  if (supabaseConfigured && supabase) {
    const client = supabase
    const channel = client
      .channel("attendance-watch")
      .on("postgres_changes", { event: "*", schema: "public", table: "daily_attendance" }, callback)
      .subscribe()
    return () => {
      void client.removeChannel(channel)
    }
  }
  return subscribeStorage(ATTENDANCE_KEY, ATTENDANCE_EVENT, callback)
}
