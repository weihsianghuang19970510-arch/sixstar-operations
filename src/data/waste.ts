import { readPages } from "./readPages"
import { type WasteRecord, createId, nowISO } from "../types/domain"
import { supabase, supabaseConfigured } from "../lib/supabase"
import { defaultProductPurchaseUnitId, getProducts, getSettings } from "./settings"
import { readJSON, subscribeStorage, writeJSON } from "./storage"

const KEY = "sixstar_operations_waste_v2"
const EVENT = "sixstar-waste-updated"

export type WasteReason =
  | "報廢"
  | "員工餐"
  | "檢體"
  | "瑕疵品"
  | "測試用"
  | "團膳用"
  | (string & {})
export interface WasteForm {
  wasteDate: string
  storeId: string
  productId: string
  quantity: string
  reason: WasteReason
  note: string
}

const fromRow = (row: Record<string, unknown>): WasteRecord => ({
  id: String(row.id),
  wasteDate: String(row.waste_date),
  storeId: String(row.store_id),
  productId: row.product_id ? String(row.product_id) : "",
  productCode: row.product_code_snapshot ? String(row.product_code_snapshot) : undefined,
  productName: String(row.product_name_snapshot ?? ""),
  quantity: Number(row.quantity ?? 0),
  unit: String(row.unit_name_snapshot ?? ""),
  unitCost: Number(row.reference_cost_snapshot ?? 0),
  totalCost: Number(row.waste_amount ?? 0),
  reason: (row.reason as WasteReason) ?? "報廢",
  note: String(row.note ?? ""),
  createdAt: String(row.created_at),
  updatedAt: String(row.updated_at),
})

export async function getWasteRecords(range?: {
  start: string
  end: string
}): Promise<WasteRecord[]> {
  if (supabaseConfigured && supabase) {
    let query = supabase.from("waste_records").select("*").is("deleted_at", null)
    if (range) query = query.gte("waste_date", range.start).lte("waste_date", range.end)
    const ordered = query.order("waste_date", { ascending: false }).order("created_at", { ascending: false }).order("id")
    const data = await readPages((from, to) => ordered.range(from, to))
    return (data ?? []).map((row) => fromRow(row as Record<string, unknown>))
  }
  return readJSON<WasteRecord[]>(KEY, [])
    .filter((r) => !range || (r.wasteDate >= range.start && r.wasteDate <= range.end))
    .sort(
      (a, b) => b.wasteDate.localeCompare(a.wasteDate) || b.createdAt.localeCompare(a.createdAt),
    )
}

async function validateAndResolve(form: WasteForm) {
  if (!form.wasteDate || !form.storeId || !form.productId)
    throw new Error("請完整填寫日期、門市與品項")
  if (!form.reason?.trim()) throw new Error("請選擇用途")
  const quantity = Number(form.quantity)
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("數量必須大於 0")
  const [products, settings] = await Promise.all([getProducts(true), getSettings()])
  const product = products.find((item) => item.id === form.productId)
  if (!product) throw new Error("找不到報廢品項")
  const unitId = product.costUnitId || defaultProductPurchaseUnitId(product, settings)
  if (!unitId) throw new Error("此品項尚未設定可用單位")
  return { product, quantity, unitId }
}

export async function createWasteRecord(form: WasteForm): Promise<WasteRecord> {
  const resolved = await validateAndResolve(form)
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("waste_records")
      .insert({
        waste_date: form.wasteDate,
        store_id: form.storeId,
        product_id: resolved.product.id,
        quantity: resolved.quantity,
        unit_id: resolved.unitId,
        reason: form.reason,
        note: form.note.trim() || null,
      })
      .select("*")
      .single()
    if (error) throw error
    return fromRow(data as Record<string, unknown>)
  }
  const now = nowISO()
  const record: WasteRecord = {
    id: createId("waste"),
    wasteDate: form.wasteDate,
    storeId: form.storeId,
    productId: resolved.product.id,
    productCode: resolved.product.code,
    productName: resolved.product.name,
    quantity: resolved.quantity,
    unit: resolved.product.unit,
    unitCost: resolved.product.referenceCost,
    totalCost: resolved.quantity * resolved.product.referenceCost,
    reason: form.reason,
    note: form.note.trim(),
    createdAt: now,
    updatedAt: now,
  }
  const records = readJSON<WasteRecord[]>(KEY, [])
  records.push(record)
  writeJSON(KEY, records, EVENT)
  return record
}

export async function updateWasteRecord(id: string, form: WasteForm): Promise<WasteRecord> {
  const resolved = await validateAndResolve(form)
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("waste_records")
      .update({
        waste_date: form.wasteDate,
        store_id: form.storeId,
        product_id: resolved.product.id,
        quantity: resolved.quantity,
        unit_id: resolved.unitId,
        reason: form.reason,
        note: form.note.trim() || null,
      })
      .eq("id", id)
      .select("*")
      .single()
    if (error) throw error
    return fromRow(data as Record<string, unknown>)
  }
  const records = readJSON<WasteRecord[]>(KEY, [])
  const index = records.findIndex((record) => record.id === id)
  if (index < 0) throw new Error("找不到這筆報廢紀錄")
  const updated: WasteRecord = {
    ...records[index],
    wasteDate: form.wasteDate,
    storeId: form.storeId,
    productId: resolved.product.id,
    productCode: resolved.product.code,
    productName: resolved.product.name,
    quantity: resolved.quantity,
    unit: resolved.product.unit,
    unitCost: resolved.product.referenceCost,
    totalCost: resolved.quantity * resolved.product.referenceCost,
    reason: form.reason,
    note: form.note.trim(),
    updatedAt: nowISO(),
  }
  records[index] = updated
  writeJSON(KEY, records, EVENT)
  return updated
}

export async function deleteWasteRecord(id: string): Promise<void> {
  if (supabaseConfigured && supabase) {
    const { error } = await supabase
      .from("waste_records")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id)
    if (error) throw error
    return
  }
  writeJSON(
    KEY,
    readJSON<WasteRecord[]>(KEY, []).filter((record) => record.id !== id),
    EVENT,
  )
}

export function subscribeWaste(callback: () => void): () => void {
  if (supabaseConfigured && supabase) {
    const client = supabase
    const channel = client
      .channel(`waste-watch-${Date.now()}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "waste_records" }, callback)
      .subscribe()
    return () => {
      void client.removeChannel(channel)
    }
  }
  return subscribeStorage(KEY, EVENT, callback)
}
