import { readPages } from "./readPages"
import {
  type BusinessRecord,
  type BusinessRecordForm,
  createId,
  nowISO,
  parseMoney,
} from "../types/domain"
import { supabase, supabaseConfigured } from "../lib/supabase"
import { readJSON, subscribeStorage, writeJSON } from "./storage"
import { deleteLocalBusinessProductQuantities } from "./productQuantities"
import { deleteLocalMenuSales } from "./menu"
import { getMenuSalesForRecords } from "./menu"
import { withMenuRevenue } from "../lib/menuRevenue"
import { getStores } from "./settings"

const KEY = "sixstar_operations_business_records_v2"
const EVENT = "sixstar-business-updated"
const incomeFromForm = (form: BusinessRecordForm) =>
  parseMoney(form.cashAmount) +
  parseMoney(form.electronicPaymentAmount) +
  parseMoney(form.deliveryPlatformAmount) +
  parseMoney(form.employeeMealCardAmount) +
  parseMoney(form.monthlyCustomerAmount) +
  parseMoney(form.pendingSettlementAmount)
const fromRow = (row: Record<string, unknown>): BusinessRecord => ({
  id: String(row.id),
  businessDate: String(row.business_date),
  storeId: String(row.store_id),
  revenue:
    Number(row.cash_amount ?? 0) +
    Number(row.electronic_payment_amount ?? 0) +
    Number(row.delivery_platform_amount ?? 0) +
    Number(row.employee_meal_card_amount ?? 0) +
    Number(row.monthly_customer_amount ?? 0) +
    Number(row.pending_settlement_amount ?? 0),
  revenueMode:
    row.revenue_mode === "factory"
      ? "factory"
      : row.revenue_mode === "retail"
        ? "retail"
        : undefined,
  cashAmount: Number(row.cash_amount ?? 0),
  electronicPaymentAmount: Number(row.electronic_payment_amount ?? 0),
  deliveryPlatformAmount: Number(row.delivery_platform_amount ?? 0),
  employeeMealCardAmount: Number(row.employee_meal_card_amount ?? 0),
  monthlyCustomerAmount: Number(row.monthly_customer_amount ?? 0),
  pendingSettlementAmount: Number(row.pending_settlement_amount ?? 0),
  note: String(row.note ?? ""),
  createdAt: String(row.created_at),
  updatedAt: String(row.updated_at),
})

export async function getBusinessRecords(range?: {
  start: string
  end: string
}): Promise<BusinessRecord[]> {
  if (supabaseConfigured && supabase) {
    let query = supabase.from("business_records").select("*").is("deleted_at", null)
    if (range) query = query.gte("business_date", range.start).lte("business_date", range.end)
    const ordered = query.order("business_date", { ascending: false }).order("created_at", { ascending: false }).order("id")
    const data = await readPages((from, to) => ordered.range(from, to))
    const records = (data ?? []).map((row) => fromRow(row as Record<string, unknown>))
    const sales = await getMenuSalesForRecords(records.map((record) => record.id))
    return withMenuRevenue(records, sales, await getStores(true))
  }
  const records = readJSON<BusinessRecord[]>(KEY, [])
    .filter(
      (record) =>
        !range || (record.businessDate >= range.start && record.businessDate <= range.end),
    )
    .map((record) => ({
      ...record,
      deliveryPlatformAmount: Number(record.deliveryPlatformAmount ?? 0),
      employeeMealCardAmount: Number(record.employeeMealCardAmount ?? 0),
      monthlyCustomerAmount: Number(record.monthlyCustomerAmount ?? 0),
      pendingSettlementAmount: Number(record.pendingSettlementAmount ?? 0),
      revenue:
        Number(record.cashAmount) +
        Number(record.electronicPaymentAmount) +
        Number(record.deliveryPlatformAmount ?? 0) +
        Number(record.employeeMealCardAmount ?? 0) +
        Number(record.monthlyCustomerAmount ?? 0),
    }))
  const sales = await getMenuSalesForRecords(records.map((record) => record.id))
  return withMenuRevenue(records, sales, await getStores(true)).sort(
    (a, b) =>
      b.businessDate.localeCompare(a.businessDate) || b.createdAt.localeCompare(a.createdAt),
  )
}

function validate(form: BusinessRecordForm, allowZero = false): void {
  if (!form.businessDate || !form.storeId) throw new Error("請選擇日期與門市")
  const cash = parseMoney(form.cashAmount)
  const electronic = parseMoney(form.electronicPaymentAmount)
  const delivery = parseMoney(form.deliveryPlatformAmount)
  const employeeMealCard = parseMoney(form.employeeMealCardAmount)
  const monthlyCustomer = parseMoney(form.monthlyCustomerAmount)
  const pendingSettlement = parseMoney(form.pendingSettlementAmount)
  if (
    [cash, electronic, delivery, employeeMealCard, monthlyCustomer, pendingSettlement].some(
      (value) => value < 0,
    )
  )
    throw new Error("金額不可小於 0")
  if (
    !allowZero &&
    cash + electronic + delivery + employeeMealCard + monthlyCustomer + pendingSettlement <= 0
  )
    throw new Error("至少填寫一種支付方式的金額")
}

export async function createBusinessRecord(
  form: BusinessRecordForm,
  allowZero = false,
): Promise<BusinessRecord> {
  validate(form, allowZero)
  const revenue = incomeFromForm(form)
  if (supabaseConfigured && supabase) {
    const { data: existing, error: checkError } = await supabase
      .from("business_records")
      .select("id")
      .eq("store_id", form.storeId)
      .eq("business_date", form.businessDate)
      .is("deleted_at", null)
      .maybeSingle()
    if (checkError) throw checkError
    if (existing) throw new Error("此門市該日已有營業紀錄，請直接修改原紀錄")
    const { data, error } = await supabase
      .from("business_records")
      .insert({
        business_date: form.businessDate,
        store_id: form.storeId,
        cash_amount: parseMoney(form.cashAmount),
        electronic_payment_amount: parseMoney(form.electronicPaymentAmount),
        delivery_platform_amount: parseMoney(form.deliveryPlatformAmount),
        employee_meal_card_amount: parseMoney(form.employeeMealCardAmount),
        monthly_customer_amount: parseMoney(form.monthlyCustomerAmount),
        pending_settlement_amount: parseMoney(form.pendingSettlementAmount),
        revenue: parseMoney(form.cashAmount) + parseMoney(form.electronicPaymentAmount),
        note: form.note.trim() || null,
      })
      .select("*")
      .single()
    if (error) throw error
    return fromRow(data as Record<string, unknown>)
  }
  const records = readJSON<BusinessRecord[]>(KEY, [])
  if (
    records.some(
      (record) => record.businessDate === form.businessDate && record.storeId === form.storeId,
    )
  )
    throw new Error("此門市該日已有營業紀錄，請直接修改原紀錄")
  const timestamp = nowISO()
  const record: BusinessRecord = {
    id: createId("business"),
    businessDate: form.businessDate,
    storeId: form.storeId,
    revenue,
    cashAmount: parseMoney(form.cashAmount),
    electronicPaymentAmount: parseMoney(form.electronicPaymentAmount),
    deliveryPlatformAmount: parseMoney(form.deliveryPlatformAmount),
    employeeMealCardAmount: parseMoney(form.employeeMealCardAmount),
    monthlyCustomerAmount: parseMoney(form.monthlyCustomerAmount),
    pendingSettlementAmount: parseMoney(form.pendingSettlementAmount),
    note: form.note.trim(),
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  records.push(record)
  writeJSON(KEY, records, EVENT)
  return record
}

export async function updateBusinessRecord(
  id: string,
  form: BusinessRecordForm,
  allowZero = false,
): Promise<BusinessRecord> {
  validate(form, allowZero)
  const revenue = incomeFromForm(form)
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("business_records")
      .update({
        business_date: form.businessDate,
        store_id: form.storeId,
        cash_amount: parseMoney(form.cashAmount),
        electronic_payment_amount: parseMoney(form.electronicPaymentAmount),
        delivery_platform_amount: parseMoney(form.deliveryPlatformAmount),
        employee_meal_card_amount: parseMoney(form.employeeMealCardAmount),
        monthly_customer_amount: parseMoney(form.monthlyCustomerAmount),
        pending_settlement_amount: parseMoney(form.pendingSettlementAmount),
        revenue: parseMoney(form.cashAmount) + parseMoney(form.electronicPaymentAmount),
        note: form.note.trim() || null,
      })
      .eq("id", id)
      .select("*")
      .single()
    if (error) throw error
    return fromRow(data as Record<string, unknown>)
  }
  const records = readJSON<BusinessRecord[]>(KEY, [])
  const index = records.findIndex((record) => record.id === id)
  if (index < 0) throw new Error("找不到這筆營業紀錄")
  if (
    records.some(
      (record) =>
        record.id !== id &&
        record.businessDate === form.businessDate &&
        record.storeId === form.storeId,
    )
  )
    throw new Error("此門市該日已有另一筆營業紀錄")
  const updated: BusinessRecord = {
    ...records[index],
    businessDate: form.businessDate,
    storeId: form.storeId,
    revenue,
    cashAmount: parseMoney(form.cashAmount),
    electronicPaymentAmount: parseMoney(form.electronicPaymentAmount),
    deliveryPlatformAmount: parseMoney(form.deliveryPlatformAmount),
    employeeMealCardAmount: parseMoney(form.employeeMealCardAmount),
    monthlyCustomerAmount: parseMoney(form.monthlyCustomerAmount),
    pendingSettlementAmount: parseMoney(form.pendingSettlementAmount),
    note: form.note.trim(),
    updatedAt: nowISO(),
  }
  records[index] = updated
  writeJSON(KEY, records, EVENT)
  return updated
}

export async function deleteBusinessRecord(id: string): Promise<void> {
  if (supabaseConfigured && supabase) {
    const { error } = await supabase.rpc("delete_business_day", { p_business_record_id: id })
    if (error) throw error
    return
  }
  const records = readJSON<BusinessRecord[]>(KEY, [])
  const record = records.find((item) => item.id === id)
  if (record) {
    deleteLocalBusinessProductQuantities(id)
    deleteLocalMenuSales(id)
    const attendance = readJSON<Array<{ attendanceDate: string; storeId: string }>>(
      "sixstar_operations_daily_attendance_v1",
      [],
    )
    writeJSON(
      "sixstar_operations_daily_attendance_v1",
      attendance.filter(
        (row) => row.attendanceDate !== record.businessDate || row.storeId !== record.storeId,
      ),
      "sixstar-attendance-updated",
    )
  }
  writeJSON(
    KEY,
    records.filter((item) => item.id !== id),
    EVENT,
  )
}
export function subscribeBusinessRecords(callback: () => void): () => void {
  if (supabaseConfigured && supabase) {
    const client = supabase
    const channel = client
      .channel(`business-watch-${Date.now()}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "business_records" }, callback)
      .subscribe()
    return () => {
      void client.removeChannel(channel)
    }
  }
  return subscribeStorage(KEY, EVENT, callback)
}
