import { getBusinessRecords, createBusinessRecord, updateBusinessRecord } from "./businessRecords"
import { getEmployees } from "./employees"
import { getSchedules, scheduleHours } from "./schedules"
import { supabase, supabaseConfigured } from "../lib/supabase"
import { parseMoney, type BusinessRecordForm, type EmployeeType } from "../types/domain"
import {
  getBusinessProductQuantities,
  saveLocalBusinessProductQuantities,
} from "./productQuantities"
import { getMenuItems, getMenuSales, saveLocalMenuSales, type MenuSale } from "./menu"
import { getProducts, getStores } from "./settings"
import {
  employeeTypeLabel,
  localAttendanceTimestamp,
  localLaborCost,
  makeLocalAttendanceId,
  positionLabel,
  readLocalAttendance,
  writeLocalAttendance,
} from "./attendance"

export type BusinessDayMode = "create" | "update"
export type AttendanceSource = "attendance" | "schedule" | "confirmed_empty" | "none" | "manual"

export interface BusinessDayAttendance {
  id: string | null
  employeeId: string
  employeeName: string
  employeeTypeCode: EmployeeType | string
  employeeTypeName: string
  positionName: string
  scheduleId: string | null
  actualStartTime: string
  actualEndTime: string
  crossesMidnight: boolean
  breakMinutes: number
  workedHours: number | null
  laborCost: number | null
  note: string
  source: AttendanceSource
}

export interface LoadedBusinessDay {
  mode: BusinessDayMode
  buttonLabel: "儲存" | "更新"
  business: {
    id: string | null
    businessDate: string
    storeId: string
    cashAmount: number
    electronicPaymentAmount: number
    deliveryPlatformAmount: number
    employeeMealCardAmount: number
    monthlyCustomerAmount: number
    pendingSettlementAmount: number
    revenue: number
    note: string
    attendanceConfirmed: boolean
    attendanceConfirmedAt: string | null
    createdAt: string | null
    updatedAt: string | null
  }
  attendanceConfirmed: boolean
  attendanceSource: AttendanceSource
  attendance: BusinessDayAttendance[]
  productQuantities: Record<string, string>
  menuQuantities: Record<string, string>
  menuSales: MenuSale[]
}

export interface StoreEmployeeOption {
  employeeId: string
  employeeName: string
  employeeTypeCode: EmployeeType | string
  employeeTypeName: string
  positionName: string
  primaryStoreId: string | null
  storeRelation: "primary" | "support"
  scheduled: boolean
  scheduleId: string | null
  scheduledStartTime: string
  scheduledEndTime: string
  attendanceId: string | null
  attendanceStoreId: string | null
  alreadyAttended: boolean
  alreadyAttendedThisStore: boolean
}

export interface SaveBusinessDayResult {
  businessRecordId: string
  saveMode: "created" | "updated"
  revenue: number
  attendanceCount: number
  savedAt: string
}

const timeValue = (value: unknown): string => {
  const text = value == null ? "" : String(value)
  return text ? text.slice(0, 5) : ""
}
const num = (value: unknown): number => (Number.isFinite(Number(value)) ? Number(value) : 0)
const nullableNum = (value: unknown): number | null =>
  value === null || value === undefined || value === "" ? null : num(value)

function attendanceFromRpc(item: Record<string, unknown>): BusinessDayAttendance {
  return {
    id: item.id ? String(item.id) : null,
    employeeId: String(item.employee_id ?? ""),
    employeeName: String(item.employee_name ?? ""),
    employeeTypeCode: String(item.employee_type_code ?? ""),
    employeeTypeName: String(item.employee_type_name ?? ""),
    positionName: String(item.position_name ?? ""),
    scheduleId: item.schedule_id ? String(item.schedule_id) : null,
    actualStartTime: timeValue(item.actual_start_time),
    actualEndTime: timeValue(item.actual_end_time),
    crossesMidnight: Boolean(item.crosses_midnight),
    breakMinutes: num(item.break_minutes),
    workedHours: nullableNum(item.worked_hours),
    laborCost: nullableNum(item.labor_cost),
    note: String(item.note ?? ""),
    source: String(item.source ?? "manual") as AttendanceSource,
  }
}

export async function loadBusinessDay(
  businessDate: string,
  storeId: string,
): Promise<LoadedBusinessDay> {
  if (!businessDate || !storeId) throw new Error("請選擇日期與門市")
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc("load_business_day", {
      p_business_date: businessDate,
      p_store_id: storeId,
    })
    if (error) throw error
    const payload = (data ?? {}) as Record<string, unknown>
    const business = (payload.business ?? {}) as Record<string, unknown>
    const attendance = Array.isArray(payload.attendance)
      ? payload.attendance.map((item) => attendanceFromRpc(item as Record<string, unknown>))
      : []
    const productRows = await getBusinessProductQuantities(business.id ? String(business.id) : null)
    const menuRows = await getMenuSales(business.id ? String(business.id) : "")
    const { data: incomeRow, error: incomeError } = await supabase
      .from("business_records")
      .select(
        "delivery_platform_amount,employee_meal_card_amount,monthly_customer_amount,pending_settlement_amount",
      )
      .eq("store_id", storeId)
      .eq("business_date", businessDate)
      .is("deleted_at", null)
      .maybeSingle()
    if (incomeError) throw incomeError
    return {
      mode: payload.mode === "update" ? "update" : "create",
      buttonLabel: payload.button_label === "更新" ? "更新" : "儲存",
      business: {
        id: business.id ? String(business.id) : null,
        businessDate: String(business.business_date ?? businessDate),
        storeId: String(business.store_id ?? storeId),
        cashAmount: num(business.cash_amount),
        electronicPaymentAmount: num(business.electronic_payment_amount),
        deliveryPlatformAmount: num(incomeRow?.delivery_platform_amount),
        employeeMealCardAmount: num(incomeRow?.employee_meal_card_amount),
        monthlyCustomerAmount: num(incomeRow?.monthly_customer_amount),
        pendingSettlementAmount: num(incomeRow?.pending_settlement_amount),
        revenue: num(business.revenue),
        note: String(business.note ?? ""),
        attendanceConfirmed: Boolean(business.attendance_confirmed),
        attendanceConfirmedAt: business.attendance_confirmed_at
          ? String(business.attendance_confirmed_at)
          : null,
        createdAt: business.created_at ? String(business.created_at) : null,
        updatedAt: business.updated_at ? String(business.updated_at) : null,
      },
      attendanceConfirmed: Boolean(payload.attendance_confirmed),
      attendanceSource: String(payload.attendance_source ?? "none") as AttendanceSource,
      attendance,
      productQuantities: Object.fromEntries(
        productRows.map((row) => [row.productId, String(row.quantity)]),
      ),
      menuQuantities: Object.fromEntries(
        menuRows.map((row) => [row.menuItemId, String(row.quantity)]),
      ),
      menuSales: menuRows,
    }
  }

  const records = await getBusinessRecords()
  const existing = records.find(
    (record) => record.businessDate === businessDate && record.storeId === storeId,
  )
  const localAttendance = readLocalAttendance().filter(
    (row) => row.attendanceDate === businessDate && row.storeId === storeId,
  )
  if (localAttendance.length) {
    return {
      mode: existing ? "update" : "create",
      buttonLabel: existing ? "更新" : "儲存",
      business: {
        id: existing?.id ?? null,
        businessDate,
        storeId,
        cashAmount: existing?.cashAmount ?? 0,
        electronicPaymentAmount: existing?.electronicPaymentAmount ?? 0,
        deliveryPlatformAmount: existing?.deliveryPlatformAmount ?? 0,
        employeeMealCardAmount: existing?.employeeMealCardAmount ?? 0,
        monthlyCustomerAmount: existing?.monthlyCustomerAmount ?? 0,
        pendingSettlementAmount: existing?.pendingSettlementAmount ?? 0,
        revenue: existing?.revenue ?? 0,
        note: existing?.note ?? "",
        attendanceConfirmed: true,
        attendanceConfirmedAt: existing?.updatedAt ?? null,
        createdAt: existing?.createdAt ?? null,
        updatedAt: existing?.updatedAt ?? null,
      },
      attendanceConfirmed: true,
      attendanceSource: "attendance",
      attendance: localAttendance.map((row) => ({
        id: row.id,
        employeeId: row.employeeId,
        employeeName: row.employeeName,
        employeeTypeCode: row.employeeTypeCode,
        employeeTypeName: row.employeeTypeName,
        positionName: row.positionName,
        scheduleId: row.scheduleId ?? null,
        actualStartTime: row.actualStartTime,
        actualEndTime: row.actualEndTime,
        crossesMidnight: row.crossesMidnight,
        breakMinutes: row.breakMinutes,
        workedHours: row.workedHours,
        laborCost: row.laborCost,
        note: row.note,
        source: "attendance",
      })),
      productQuantities: Object.fromEntries(
        (await getBusinessProductQuantities(existing?.id ?? null)).map((row) => [
          row.productId,
          String(row.quantity),
        ]),
      ),
      menuQuantities: Object.fromEntries(
        (await getMenuSales(existing?.id ?? "")).map((row) => [
          row.menuItemId,
          String(row.quantity),
        ]),
      ),
      menuSales: await getMenuSales(existing?.id ?? ""),
    }
  }

  const [schedules, employees] = await Promise.all([getSchedules(), getEmployees()])
  const employeeMap = new Map(employees.map((employee) => [employee.id, employee]))
  const attendance = schedules
    .filter(
      (schedule) =>
        schedule.scheduleDate === businessDate && schedule.storeId === storeId && !schedule.isLeave,
    )
    .map((schedule) => {
      const employee = employeeMap.get(schedule.employeeId)
      const hours = scheduleHours(schedule)
      return {
        id: null,
        employeeId: schedule.employeeId,
        employeeName: employee?.name ?? schedule.employeeId,
        employeeTypeCode: employee?.employeeType ?? "full_time",
        employeeTypeName: employee ? employeeTypeLabel(employee.employeeType) : "",
        positionName: employee ? positionLabel(employee.position) : "",
        scheduleId: schedule.id,
        actualStartTime: schedule.startTime,
        actualEndTime: schedule.endTime,
        crossesMidnight: schedule.endTime < schedule.startTime,
        breakMinutes: 0,
        workedHours: hours || null,
        laborCost: employee ? localLaborCost(employee, hours || null, businessDate) : null,
        note: schedule.note,
        source: "schedule" as const,
      }
    })
  return {
    mode: existing ? "update" : "create",
    buttonLabel: existing ? "更新" : "儲存",
    business: {
      id: existing?.id ?? null,
      businessDate,
      storeId,
      cashAmount: existing?.cashAmount ?? 0,
      electronicPaymentAmount: existing?.electronicPaymentAmount ?? 0,
      revenue: existing?.revenue ?? 0,
      note: existing?.note ?? "",
      deliveryPlatformAmount: existing?.deliveryPlatformAmount ?? 0,
      employeeMealCardAmount: existing?.employeeMealCardAmount ?? 0,
      monthlyCustomerAmount: existing?.monthlyCustomerAmount ?? 0,
      pendingSettlementAmount: existing?.pendingSettlementAmount ?? 0,
      attendanceConfirmed: Boolean(existing),
      attendanceConfirmedAt: existing?.updatedAt ?? null,
      createdAt: existing?.createdAt ?? null,
      updatedAt: existing?.updatedAt ?? null,
    },
    attendanceConfirmed: Boolean(existing),
    attendanceSource: attendance.length ? "schedule" : "none",
    attendance,
    productQuantities: Object.fromEntries(
      (await getBusinessProductQuantities(existing?.id ?? null)).map((row) => [
        row.productId,
        String(row.quantity),
      ]),
    ),
    menuQuantities: Object.fromEntries(
      (await getMenuSales(existing?.id ?? "")).map((row) => [row.menuItemId, String(row.quantity)]),
    ),
    menuSales: await getMenuSales(existing?.id ?? ""),
  }
}

export async function loadStoreEmployeeOptions(
  date: string,
  storeId: string,
): Promise<StoreEmployeeOption[]> {
  if (!date || !storeId) return []
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc("load_store_employee_options", {
      p_date: date,
      p_store_id: storeId,
    })
    if (error) throw error
    return (Array.isArray(data) ? data : []).map((item) => {
      const row = item as Record<string, unknown>
      return {
        employeeId: String(row.employee_id ?? ""),
        employeeName: String(row.employee_name ?? ""),
        employeeTypeCode: String(row.employee_type_code ?? ""),
        employeeTypeName: String(row.employee_type_name ?? ""),
        positionName: String(row.position_name ?? ""),
        primaryStoreId: row.primary_store_id ? String(row.primary_store_id) : null,
        storeRelation: row.store_relation === "support" ? "support" : "primary",
        scheduled: Boolean(row.scheduled),
        scheduleId: row.schedule_id ? String(row.schedule_id) : null,
        scheduledStartTime: timeValue(row.scheduled_start_time),
        scheduledEndTime: timeValue(row.scheduled_end_time),
        attendanceId: row.attendance_id ? String(row.attendance_id) : null,
        attendanceStoreId: row.attendance_store_id ? String(row.attendance_store_id) : null,
        alreadyAttended: Boolean(row.already_attended),
        alreadyAttendedThisStore: Boolean(row.already_attended_this_store),
      }
    })
  }

  const [employees, schedules] = await Promise.all([getEmployees(), getSchedules()])
  const attendance = readLocalAttendance()
  return employees
    .filter(
      (employee) =>
        employee.status === "active" &&
        (employee.primaryStoreId === storeId || employee.supportStoreIds.includes(storeId)),
    )
    .map((employee) => {
      const schedule = schedules.find(
        (row) =>
          row.scheduleDate === date &&
          row.storeId === storeId &&
          row.employeeId === employee.id &&
          !row.isLeave,
      )
      const attended = attendance.find(
        (row) => row.attendanceDate === date && row.employeeId === employee.id,
      )
      return {
        employeeId: employee.id,
        employeeName: employee.name,
        employeeTypeCode: employee.employeeType,
        employeeTypeName: employeeTypeLabel(employee.employeeType),
        positionName: positionLabel(employee.position),
        primaryStoreId: employee.primaryStoreId ?? null,
        storeRelation: (employee.primaryStoreId === storeId ? "primary" : "support") as
          | "primary"
          | "support",
        scheduled: Boolean(schedule),
        scheduleId: schedule?.id ?? null,
        scheduledStartTime: schedule?.startTime ?? "",
        scheduledEndTime: schedule?.endTime ?? "",
        attendanceId: attended?.id ?? null,
        attendanceStoreId: attended?.storeId ?? null,
        alreadyAttended: Boolean(attended),
        alreadyAttendedThisStore: attended?.storeId === storeId,
      }
    })
    .sort(
      (a, b) =>
        a.storeRelation.localeCompare(b.storeRelation) ||
        a.employeeName.localeCompare(b.employeeName, "zh-TW"),
    )
}

export async function saveBusinessDay(
  form: BusinessRecordForm,
  attendance: BusinessDayAttendance[],
  productQuantities: Record<string, string> = {},
  menuQuantities: Record<string, string> = {},
): Promise<SaveBusinessDayResult> {
  if (!form.businessDate || !form.storeId) throw new Error("請選擇日期與門市")
  const cash = parseMoney(form.cashAmount)
  const electronic = parseMoney(form.electronicPaymentAmount)
  const delivery = parseMoney(form.deliveryPlatformAmount)
  const employeeMealCard = parseMoney(form.employeeMealCardAmount)
  const monthlyCustomer = parseMoney(form.monthlyCustomerAmount)
  const pendingSettlement = parseMoney(form.pendingSettlementAmount)
  if (
    [cash, electronic, delivery, employeeMealCard, monthlyCustomer, pendingSettlement].some(
      (amount) => amount < 0,
    )
  )
    throw new Error("金額不可小於 0")
  const duplicate = new Set<string>()
  for (const row of attendance) {
    if (!row.employeeId) throw new Error("出勤資料缺少員工")
    if (duplicate.has(row.employeeId)) throw new Error("出勤人員不可重複")
    duplicate.add(row.employeeId)
    if (row.employeeTypeCode === "part_time" && (!row.actualStartTime || !row.actualEndTime))
      throw new Error(`${row.employeeName} 為工讀人員，請填寫實際時數`)
  }
  for (const value of Object.values(productQuantities))
    if (value.trim() && !/^\d+(?:\.\d{1,3})?$/.test(value))
      throw new Error("品項數量須為非負數，最多三位小數")
  for (const value of Object.values(menuQuantities))
    if (value.trim() && !/^[0-9]+$/.test(value)) throw new Error("菜單餐數須為非負整數")
  if (!Object.values(menuQuantities).some((value) => Number(value) > 0))
    throw new Error("請至少填寫一項菜單餐數")

  if (supabaseConfigured && supabase) {
    const payload = attendance.map((row) => ({
      employee_id: row.employeeId,
      schedule_id: row.scheduleId || null,
      actual_start_time: row.actualStartTime || null,
      actual_end_time: row.actualEndTime || null,
      crosses_midnight: row.crossesMidnight,
      break_minutes: Math.max(0, Math.round(row.breakMinutes || 0)),
      note: row.note || null,
    }))
    const { data, error } = await supabase.rpc("save_business_day_v6", {
      p_business_date: form.businessDate,
      p_store_id: form.storeId,
      p_cash_amount: cash,
      p_electronic_payment_amount: electronic,
      p_delivery_platform_amount: delivery,
      p_employee_meal_card_amount: employeeMealCard,
      p_monthly_customer_amount: monthlyCustomer,
      p_pending_settlement_amount: pendingSettlement,
      p_note: form.note.trim() || null,
      p_attendance: payload,
      p_products: Object.entries(productQuantities)
        .filter(([, quantity]) => Number(quantity) > 0)
        .map(([product_id, quantity]) => ({ product_id, quantity })),
      p_menus: Object.entries(menuQuantities)
        .filter(([, quantity]) => Number(quantity) > 0)
        .map(([menu_item_id, quantity]) => ({ menu_item_id, quantity })),
    })
    if (error) throw error
    const result = (data ?? {}) as Record<string, unknown>
    const businessRecordId = String(result.business_record_id ?? "")
    const factory = (await getStores(true)).some(
      (store) => store.id === form.storeId && store.storeType === "factory",
    )
    const revenue = factory
      ? (await getMenuSales(businessRecordId)).reduce(
          (sum, sale) => sum + sale.quantity * sale.unitPrice,
          0,
        )
      : cash + electronic + delivery + employeeMealCard + monthlyCustomer + pendingSettlement
    return {
      businessRecordId,
      saveMode: result.save_mode === "updated" ? "updated" : "created",
      revenue,
      attendanceCount: num(result.attendance_count),
      savedAt: String(result.saved_at ?? new Date().toISOString()),
    }
  }

  const existing = (await getBusinessRecords()).find(
    (record) => record.businessDate === form.businessDate && record.storeId === form.storeId,
  )
  const factory = (await getStores(true)).some(
    (store) => store.id === form.storeId && store.storeType === "factory",
  )
  const saved = existing
    ? await updateBusinessRecord(existing.id, form, factory)
    : await createBusinessRecord(form, factory)
  const employees = await getEmployees()
  const byId = new Map(employees.map((employee) => [employee.id, employee]))
  const all = readLocalAttendance().filter(
    (row) => !(row.attendanceDate === form.businessDate && row.storeId === form.storeId),
  )
  const now = localAttendanceTimestamp()
  for (const row of attendance) {
    const employee = byId.get(row.employeeId)
    if (!employee) continue
    const start = row.actualStartTime
    const end = row.actualEndTime
    let workedHours: number | null = null
    if (start && end) {
      const [sh, sm] = start.split(":").map(Number),
        [eh, em] = end.split(":").map(Number)
      let minutes = eh * 60 + em - (sh * 60 + sm)
      if (minutes < 0 || row.crossesMidnight) minutes += 24 * 60
      workedHours = Math.max(0, minutes - Math.max(0, row.breakMinutes)) / 60
      workedHours = Math.round(workedHours * 100) / 100
    }
    all.push({
      id: row.id ?? makeLocalAttendanceId(),
      attendanceDate: form.businessDate,
      storeId: form.storeId,
      employeeId: row.employeeId,
      employeeName: employee.name,
      employeeTypeCode: employee.employeeType,
      employeeTypeName: employeeTypeLabel(employee.employeeType),
      positionName: positionLabel(employee.position),
      scheduleId: row.scheduleId ?? undefined,
      actualStartTime: start,
      actualEndTime: end,
      crossesMidnight: row.crossesMidnight,
      breakMinutes: Math.max(0, row.breakMinutes),
      workedHours,
      laborCost: localLaborCost(employee, workedHours, form.businessDate),
      note: row.note,
      createdAt: now,
      updatedAt: now,
    })
  }
  writeLocalAttendance(all)
  saveLocalBusinessProductQuantities(
    saved.id,
    form.storeId,
    form.businessDate,
    productQuantities,
    await getProducts(true),
  )
  await saveLocalMenuSales(
    saved.id,
    form.storeId,
    form.businessDate,
    menuQuantities,
    await getMenuItems(),
  )
  const revenue = factory
    ? (await getMenuSales(saved.id)).reduce((sum, sale) => sum + sale.quantity * sale.unitPrice, 0)
    : saved.revenue
  return {
    businessRecordId: saved.id,
    saveMode: existing ? "updated" : "created",
    revenue,
    attendanceCount: attendance.length,
    savedAt: saved.updatedAt,
  }
}
