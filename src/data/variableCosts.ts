import { readPages } from "./readPages"
import { type VariableCostRecord, createId, nowISO, parseMoney } from "../types/domain"
import { supabase, supabaseConfigured } from "../lib/supabase"
import { readJSON, subscribeStorage, writeJSON } from "./storage"
const KEY = "sixstar_operations_variable_costs_v1",
  EVENT = "sixstar-variable-costs-updated"
export interface VariableCostForm {
  costDate: string
  storeId: string
  categoryId: string
  description: string
  amount: string
  note: string
}
const fromRow = (r: Record<string, unknown>): VariableCostRecord => ({
  id: String(r.id),
  costDate: String(r.cost_date),
  storeId: String(r.store_id),
  categoryId: String(r.category_id),
  description: String(r.description ?? ""),
  amount: Number(r.amount),
  note: String(r.note ?? ""),
  createdAt: String(r.created_at),
  updatedAt: String(r.updated_at),
})
function validate(f: VariableCostForm) {
  if (!f.costDate || !f.storeId || !f.categoryId) throw new Error("請完整填寫日期、門市與分類")
  if (!f.description.trim()) throw new Error("請填寫支出內容")
  if (parseMoney(f.amount) <= 0) throw new Error("支出金額必須大於 0")
}
export async function getVariableCosts(range?: {
  start: string
  end: string
}): Promise<VariableCostRecord[]> {
  if (supabaseConfigured && supabase) {
    let query = supabase.from("variable_costs").select("*").is("deleted_at", null)
    if (range) query = query.gte("cost_date", range.start).lte("cost_date", range.end)
    const ordered = query.order("cost_date", { ascending: false }).order("created_at", { ascending: false }).order("id")
    const data = await readPages((from, to) => ordered.range(from, to))
    return (data ?? []).map((r) => fromRow(r as Record<string, unknown>))
  }
  return readJSON<VariableCostRecord[]>(KEY, [])
    .filter((r) => !range || (r.costDate >= range.start && r.costDate <= range.end))
    .sort((a, b) => b.costDate.localeCompare(a.costDate) || b.createdAt.localeCompare(a.createdAt))
}
export async function createVariableCost(f: VariableCostForm): Promise<VariableCostRecord> {
  validate(f)
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("variable_costs")
      .insert({
        cost_date: f.costDate,
        store_id: f.storeId,
        category_id: f.categoryId,
        description: f.description.trim(),
        amount: parseMoney(f.amount),
        note: f.note.trim(),
      })
      .select("*")
      .single()
    if (error) throw error
    return fromRow(data as Record<string, unknown>)
  }
  const now = nowISO(),
    r: VariableCostRecord = {
      id: createId("variable"),
      costDate: f.costDate,
      storeId: f.storeId,
      categoryId: f.categoryId,
      description: f.description.trim(),
      amount: parseMoney(f.amount),
      note: f.note.trim(),
      createdAt: now,
      updatedAt: now,
    }
  const list = readJSON<VariableCostRecord[]>(KEY, [])
  list.push(r)
  writeJSON(KEY, list, EVENT)
  return r
}
export async function updateVariableCost(
  id: string,
  f: VariableCostForm,
): Promise<VariableCostRecord> {
  validate(f)
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("variable_costs")
      .update({
        cost_date: f.costDate,
        store_id: f.storeId,
        category_id: f.categoryId,
        description: f.description.trim(),
        amount: parseMoney(f.amount),
        note: f.note.trim(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("*")
      .single()
    if (error) throw error
    return fromRow(data as Record<string, unknown>)
  }
  const list = readJSON<VariableCostRecord[]>(KEY, []),
    i = list.findIndex((r) => r.id === id)
  if (i < 0) throw new Error("找不到這筆變動成本")
  const r = {
    ...list[i],
    costDate: f.costDate,
    storeId: f.storeId,
    categoryId: f.categoryId,
    description: f.description.trim(),
    amount: parseMoney(f.amount),
    note: f.note.trim(),
    updatedAt: nowISO(),
  }
  list[i] = r
  writeJSON(KEY, list, EVENT)
  return r
}
export async function deleteVariableCost(id: string) {
  if (supabaseConfigured && supabase) {
    const { error } = await supabase
      .from("variable_costs")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id)
    if (error) throw error
    return
  }
  writeJSON(
    KEY,
    readJSON<VariableCostRecord[]>(KEY, []).filter((r) => r.id !== id),
    EVENT,
  )
}
export function subscribeVariableCosts(cb: () => void) {
  if (supabaseConfigured && supabase) {
    const client = supabase
    const ch = client
      .channel("variable-watch")
      .on("postgres_changes", { event: "*", schema: "public", table: "variable_costs" }, cb)
      .subscribe()
    return () => {
      void client.removeChannel(ch)
    }
  }
  return subscribeStorage(KEY, EVENT, cb)
}
