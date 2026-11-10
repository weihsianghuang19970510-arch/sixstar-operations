import { type FixedCostRecord, createId, nowISO, parseMoney } from "../types/domain"
import { supabase, supabaseConfigured } from "../lib/supabase"
import { readJSON, subscribeStorage, writeJSON } from "./storage"

const KEY = "sixstar_operations_fixed_costs_v2"
const EVENT = "sixstar-fixed-costs-updated"

export interface FixedCostForm {
  month: string
  storeId: string
  rent: string
  water: string
  electricity: string
  gas: string
  internet: string
  telephone: string
  other: string
  otherDescription: string
  note: string
}

export function totalFixedCost(record: FixedCostRecord): number {
  return (
    record.rent +
    record.water +
    record.electricity +
    record.gas +
    record.internet +
    record.telephone +
    record.other
  )
}

const fromRow = (row: Record<string, unknown>): FixedCostRecord => ({
  id: String(row.id),
  month: String(row.cost_month).slice(0, 7),
  storeId: String(row.store_id),
  rent: Number(row.rent_amount ?? 0),
  water: Number(row.water_amount ?? 0),
  electricity: Number(row.electricity_amount ?? 0),
  gas: Number(row.gas_amount ?? 0),
  internet: Number(row.internet_amount ?? 0),
  telephone: Number(row.phone_amount ?? 0),
  other: Number(row.other_amount ?? 0),
  otherDescription: String(row.other_description ?? ""),
  note: String(row.note ?? ""),
  createdAt: String(row.created_at),
  updatedAt: String(row.updated_at),
})

export async function getFixedCosts(range?: {
  start: string
  end: string
}): Promise<FixedCostRecord[]> {
  if (supabaseConfigured && supabase) {
    let query = supabase.from("fixed_costs").select("*").is("deleted_at", null)
    if (range)
      query = query
        .gte("cost_month", `${range.start.slice(0, 7)}-01`)
        .lte("cost_month", `${range.end.slice(0, 7)}-01`)
    const { data, error } = await query.order("cost_month", { ascending: false })
    if (error) throw error
    return (data ?? []).map((row) => fromRow(row as Record<string, unknown>))
  }
  return readJSON<FixedCostRecord[]>(KEY, [])
    .filter(
      (r) => !range || (r.month >= range.start.slice(0, 7) && r.month <= range.end.slice(0, 7)),
    )
    .sort((a, b) => b.month.localeCompare(a.month) || a.storeId.localeCompare(b.storeId))
}

export async function saveFixedCost(
  form: FixedCostForm,
  editingId?: string,
): Promise<FixedCostRecord> {
  if (!form.month || !form.storeId) throw new Error("請選擇月份與門市")
  const values = {
    rent: parseMoney(form.rent),
    water: parseMoney(form.water),
    electricity: parseMoney(form.electricity),
    gas: parseMoney(form.gas),
    internet: parseMoney(form.internet),
    telephone: parseMoney(form.telephone),
    other: parseMoney(form.other),
  }
  if (Object.values(values).some((value) => value < 0)) throw new Error("成本不可小於 0")

  if (supabaseConfigured && supabase) {
    const payload = {
      cost_month: `${form.month}-01`,
      store_id: form.storeId,
      rent_amount: values.rent,
      water_amount: values.water,
      electricity_amount: values.electricity,
      gas_amount: values.gas,
      internet_amount: values.internet,
      phone_amount: values.telephone,
      other_amount: values.other,
      other_description: form.otherDescription.trim() || null,
      note: form.note.trim() || null,
    }

    let targetId = editingId
    if (!targetId) {
      const { data: existing, error: checkError } = await supabase
        .from("fixed_costs")
        .select("id")
        .eq("store_id", form.storeId)
        .eq("cost_month", `${form.month}-01`)
        .is("deleted_at", null)
        .maybeSingle()
      if (checkError) throw checkError
      targetId = existing?.id ? String(existing.id) : undefined
    }

    const result = targetId
      ? await supabase.from("fixed_costs").update(payload).eq("id", targetId).select("*").single()
      : await supabase.from("fixed_costs").insert(payload).select("*").single()
    if (result.error) throw result.error
    return fromRow(result.data as Record<string, unknown>)
  }

  const records = readJSON<FixedCostRecord[]>(KEY, [])
  const index = editingId
    ? records.findIndex((record) => record.id === editingId)
    : records.findIndex((record) => record.month === form.month && record.storeId === form.storeId)
  const timestamp = nowISO()
  const next: FixedCostRecord = {
    id: index >= 0 ? records[index].id : createId("fixed"),
    month: form.month,
    storeId: form.storeId,
    ...values,
    otherDescription: form.otherDescription.trim(),
    note: form.note.trim(),
    createdAt: index >= 0 ? records[index].createdAt : timestamp,
    updatedAt: timestamp,
  }
  if (index >= 0) records[index] = next
  else records.push(next)
  writeJSON(KEY, records, EVENT)
  return next
}

export async function deleteFixedCost(id: string): Promise<void> {
  if (supabaseConfigured && supabase) {
    const { error } = await supabase
      .from("fixed_costs")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id)
    if (error) throw error
    return
  }
  writeJSON(
    KEY,
    readJSON<FixedCostRecord[]>(KEY, []).filter((record) => record.id !== id),
    EVENT,
  )
}

export function subscribeFixedCosts(callback: () => void): () => void {
  if (supabaseConfigured && supabase) {
    const client = supabase
    const channel = client
      .channel(`fixed-watch-${Date.now()}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "fixed_costs" }, callback)
      .subscribe()
    return () => {
      void client.removeChannel(channel)
    }
  }
  return subscribeStorage(KEY, EVENT, callback)
}
