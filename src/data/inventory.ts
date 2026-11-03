import { supabase, supabaseConfigured } from "../lib/supabase"
import { compareProductCodes } from "../lib/productSort"
import { getProducts } from "./settings"
import { getPurchases } from "./purchases"
import { getWasteRecords } from "./waste"
import { getBusinessRecords } from "./businessRecords"
import { getProductQuantitiesForRecords } from "./productQuantities"
import { readJSON, writeJSON } from "./storage"

export interface InventorySnapshot {
  productId: string; code: string; name: string; unit: string
  countedAt: string | null; countedQuantity: number | null
  purchasedSince: number; wastedSince: number; soldSince: number
  estimatedQuantity: number | null
}
export interface InventoryCountInput { productId: string; quantity: string; note: string }
const KEY = "sixstar_operations_inventory_counts_v1"
interface LocalCount { storeId: string; productId: string; countDate: string; quantity: number; note: string }

export async function getInventoryCountsForDate(storeId: string, countDate: string): Promise<InventoryCountInput[]> {
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase.from("inventory_counts").select("product_id,quantity,note").eq("store_id", storeId).eq("count_date", countDate)
    if (error) throw error
    return (data ?? []).map((row) => ({ productId: row.product_id, quantity: String(row.quantity), note: row.note ?? "" }))
  }
  return readJSON<LocalCount[]>(KEY, []).filter((row) => row.storeId === storeId && row.countDate === countDate).map((row) => ({ productId: row.productId, quantity: String(row.quantity), note: row.note }))
}

export async function getInventorySnapshot(storeId: string, asOf: string): Promise<InventorySnapshot[]> {
  if (!storeId || !asOf) return []
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc("get_inventory_snapshot", { p_store_id: storeId, p_as_of: asOf })
    if (error) throw error
    return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
      productId: String(row.product_id), code: String(row.code), name: String(row.name), unit: String(row.unit),
      countedAt: row.counted_at ? String(row.counted_at) : null,
      countedQuantity: row.counted_quantity == null ? null : Number(row.counted_quantity),
      purchasedSince: Number(row.purchased_since ?? 0), wastedSince: Number(row.wasted_since ?? 0), soldSince: Number(row.sold_since ?? 0),
      estimatedQuantity: row.estimated_quantity == null ? null : Number(row.estimated_quantity),
    })).sort(compareProductCodes)
  }
  const [products, purchases, waste, business] = await Promise.all([getProducts(), getPurchases(), getWasteRecords(), getBusinessRecords()])
  const quantities = await getProductQuantitiesForRecords(business.map((record) => record.id))
  const counts = readJSON<LocalCount[]>(KEY, [])
  return products.map((product) => {
    const count = counts.filter((item) => item.storeId === storeId && item.productId === product.id && item.countDate <= asOf).sort((a,b) => b.countDate.localeCompare(a.countDate))[0]
    const after = (date: string) => Boolean(count && date > count.countDate && date <= asOf)
    const purchasedSince = purchases.filter((item) => item.storeId === storeId && item.productId === product.id && after(item.purchaseDate)).reduce((sum,item) => sum + Number(item.convertedQuantity ?? 0), 0)
    const wastedSince = waste.filter((item) => item.storeId === storeId && item.productId === product.id && after(item.wasteDate)).reduce((sum,item) => sum + item.quantity, 0)
    const soldSince = quantities.filter((item) => item.storeId === storeId && item.productId === product.id && after(item.businessDate)).reduce((sum,item) => sum + item.quantity, 0)
    return { productId: product.id, code: product.code, name: product.name, unit: product.unit, countedAt: count?.countDate ?? null, countedQuantity: count?.quantity ?? null, purchasedSince, wastedSince, soldSince, estimatedQuantity: count ? count.quantity + purchasedSince - wastedSince - soldSince : null }
  }).sort(compareProductCodes)
}

export async function saveInventoryCounts(storeId: string, countDate: string, rows: InventoryCountInput[]): Promise<number> {
  if (!storeId || !countDate) throw new Error("請選擇門市與盤點日期")
  if (!rows.length) throw new Error("請至少填寫一筆實際盤點數")
  for (const row of rows) if (!/^\d+(?:\.\d{1,3})?$/.test(row.quantity)) throw new Error("盤點數量須為非負數，最多三位小數")
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc("save_inventory_counts", { p_store_id: storeId, p_count_date: countDate, p_rows: rows.map((row) => ({ product_id: row.productId, quantity: row.quantity, note: row.note })) })
    if (error) throw error
    return Number(data ?? 0)
  }
  const previous = readJSON<LocalCount[]>(KEY, [])
  const replacements = new Set(rows.map((row) => row.productId))
  const retained = previous.filter((row) => row.storeId !== storeId || row.countDate !== countDate || !replacements.has(row.productId))
  writeJSON(KEY, [...retained, ...rows.map((row) => ({ storeId, productId: row.productId, countDate, quantity: Number(row.quantity), note: row.note }))])
  return rows.length
}
