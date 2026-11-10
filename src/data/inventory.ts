import { supabase, supabaseConfigured } from "../lib/supabase"
import { compareProductCodes } from "../lib/productSort"
import { getProducts } from "./settings"
import { getPurchases } from "./purchases"
import { getWasteRecords } from "./waste"
import { getBusinessRecords } from "./businessRecords"
import { getProductQuantitiesForRecords } from "./productQuantities"
import { getMenuSalesForRecords } from "./menu"
import { readJSON, writeJSON } from "./storage"

export interface InventorySnapshot {
  productId: string
  code: string
  name: string
  unit: string
  countedAt: string | null
  countedQuantity: number | null
  purchasedSince: number
  wastedSince: number
  soldSince: number
  estimatedQuantity: number | null
}
export interface InventoryCountInput {
  productId: string
  quantity: string
  note: string
}
export interface InventoryCountHistoryRow {
  id: string
  storeId: string
  productId: string
  countDate: string
  quantity: number
  note: string
  createdAt: string
  updatedAt: string
  code: string
  name: string
  unit: string
}
export interface InventoryHistoryQuery {
  storeId: string
  start: string
  end: string
  productSearch: string
  page: number
  pageSize: number
}
const KEY = "sixstar_operations_inventory_counts_v1"
interface LocalCount {
  storeId: string
  productId: string
  countDate: string
  quantity: number
  note: string
}

export async function getInventoryCountHistory(
  filters: InventoryHistoryQuery,
): Promise<{ rows: InventoryCountHistoryRow[]; total: number }> {
  if (!filters.start || !filters.end || filters.start > filters.end)
    throw new Error("請選擇有效的查詢日期範圍")
  const products = await getProducts(true)
  const productMap = new Map(products.map((product) => [product.id, product]))
  const term = filters.productSearch.trim().toLocaleLowerCase("zh-TW")
  const matchingIds = term
    ? products
        .filter((product) =>
          `${product.code} ${product.name}`.toLocaleLowerCase("zh-TW").includes(term),
        )
        .map((product) => product.id)
    : null
  if (matchingIds?.length === 0) return { rows: [], total: 0 }
  const page = Math.max(0, Math.floor(filters.page))
  const pageSize = Math.min(100, Math.max(1, Math.floor(filters.pageSize)))
  if (supabaseConfigured && supabase) {
    let query = supabase
      .from("inventory_counts")
      .select("id,store_id,product_id,count_date,quantity,note,created_at,updated_at", {
        count: "exact",
      })
      .gte("count_date", filters.start)
      .lte("count_date", filters.end)
    if (filters.storeId) query = query.eq("store_id", filters.storeId)
    if (matchingIds) query = query.in("product_id", matchingIds)
    const { data, error, count } = await query
      .order("count_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(page * pageSize, (page + 1) * pageSize - 1)
    if (error) throw error
    return {
      rows: (data ?? []).map((row) => {
        const product = productMap.get(row.product_id)
        return {
          id: row.id,
          storeId: row.store_id,
          productId: row.product_id,
          countDate: row.count_date,
          quantity: Number(row.quantity),
          note: row.note ?? "",
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          code: product?.code ?? "已刪除品項",
          name: product?.name ?? row.product_id,
          unit: product?.unit ?? "",
        }
      }),
      total: count ?? 0,
    }
  }
  const all = readJSON<LocalCount[]>(KEY, [])
    .filter(
      (row) =>
        row.countDate >= filters.start &&
        row.countDate <= filters.end &&
        (!filters.storeId || row.storeId === filters.storeId) &&
        (!matchingIds || matchingIds.includes(row.productId)),
    )
    .sort(
      (a, b) => b.countDate.localeCompare(a.countDate) || a.productId.localeCompare(b.productId),
    )
  return {
    total: all.length,
    rows: all.slice(page * pageSize, (page + 1) * pageSize).map((row) => {
      const product = productMap.get(row.productId)
      return {
        id: `${row.storeId}:${row.productId}:${row.countDate}`,
        storeId: row.storeId,
        productId: row.productId,
        countDate: row.countDate,
        quantity: row.quantity,
        note: row.note,
        createdAt: "",
        updatedAt: "",
        code: product?.code ?? "已刪除品項",
        name: product?.name ?? row.productId,
        unit: product?.unit ?? "",
      }
    }),
  }
}

export async function getInventoryCountsForDate(
  storeId: string,
  countDate: string,
): Promise<InventoryCountInput[]> {
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("inventory_counts")
      .select("product_id,quantity,note")
      .eq("store_id", storeId)
      .eq("count_date", countDate)
    if (error) throw error
    return (data ?? []).map((row) => ({
      productId: row.product_id,
      quantity: String(row.quantity),
      note: row.note ?? "",
    }))
  }
  return readJSON<LocalCount[]>(KEY, [])
    .filter((row) => row.storeId === storeId && row.countDate === countDate)
    .map((row) => ({ productId: row.productId, quantity: String(row.quantity), note: row.note }))
}

export async function getInventorySnapshot(
  storeId: string,
  asOf: string,
): Promise<InventorySnapshot[]> {
  if (!storeId || !asOf) return []
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc("get_inventory_snapshot", {
      p_store_id: storeId,
      p_as_of: asOf,
    })
    if (error) throw error
    return ((data ?? []) as Record<string, unknown>[])
      .map((row) => ({
        productId: String(row.product_id),
        code: String(row.code),
        name: String(row.name),
        unit: String(row.unit),
        countedAt: row.counted_at ? String(row.counted_at) : null,
        countedQuantity: row.counted_quantity == null ? null : Number(row.counted_quantity),
        purchasedSince: Number(row.purchased_since ?? 0),
        wastedSince: Number(row.wasted_since ?? 0),
        soldSince: Number(row.sold_since ?? 0),
        estimatedQuantity: row.estimated_quantity == null ? null : Number(row.estimated_quantity),
      }))
      .sort(compareProductCodes)
  }
  const [products, purchases, waste, business] = await Promise.all([
    getProducts(),
    getPurchases(),
    getWasteRecords(),
    getBusinessRecords(),
  ])
  const quantities = await getProductQuantitiesForRecords(business.map((record) => record.id))
  const menuSales = await getMenuSalesForRecords(business.map((record) => record.id))
  const counts = readJSON<LocalCount[]>(KEY, [])
  return products
    .map((product) => {
      const count = counts
        .filter(
          (item) =>
            item.storeId === storeId && item.productId === product.id && item.countDate <= asOf,
        )
        .sort((a, b) => b.countDate.localeCompare(a.countDate))[0]
      const after = (date: string) => Boolean(count && date > count.countDate && date <= asOf)
      const purchasedSince = purchases
        .filter(
          (item) =>
            item.storeId === storeId && item.productId === product.id && after(item.purchaseDate),
        )
        .reduce((sum, item) => sum + Number(item.convertedQuantity ?? 0), 0)
      const wastedSince = waste
        .filter(
          (item) =>
            item.storeId === storeId && item.productId === product.id && after(item.wasteDate),
        )
        .reduce((sum, item) => sum + item.quantity, 0)
      const soldSince =
        quantities
          .filter(
            (item) =>
              item.storeId === storeId && item.productId === product.id && after(item.businessDate),
          )
          .reduce((sum, item) => sum + item.quantity * (item.stockDeductionPerMeal ?? 0), 0) +
        menuSales
          .filter((sale) => sale.storeId === storeId && after(sale.businessDate))
          .reduce(
            (sum, sale) =>
              sum +
              sale.quantity *
                (sale.ingredientQuantities?.find((item) => item.productId === product.id)
                  ?.quantityBase ?? 0),
            0,
          )
      return {
        productId: product.id,
        code: product.code,
        name: product.name,
        unit: product.unit,
        countedAt: count?.countDate ?? null,
        countedQuantity: count?.quantity ?? null,
        purchasedSince,
        wastedSince,
        soldSince,
        estimatedQuantity: count ? count.quantity + purchasedSince - wastedSince - soldSince : null,
      }
    })
    .sort(compareProductCodes)
}

export async function saveInventoryCounts(
  storeId: string,
  countDate: string,
  rows: InventoryCountInput[],
): Promise<number> {
  if (!storeId || !countDate) throw new Error("請選擇門市與盤點日期")
  if (!rows.length) throw new Error("請至少填寫一筆實際盤點數")
  for (const row of rows)
    if (!/^\d+(?:\.\d{1,3})?$/.test(row.quantity))
      throw new Error("盤點數量須為非負數，最多三位小數")
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc("save_inventory_counts", {
      p_store_id: storeId,
      p_count_date: countDate,
      p_rows: rows.map((row) => ({
        product_id: row.productId,
        quantity: row.quantity,
        note: row.note,
      })),
    })
    if (error) throw error
    return Number(data ?? 0)
  }
  const previous = readJSON<LocalCount[]>(KEY, [])
  const replacements = new Set(rows.map((row) => row.productId))
  const retained = previous.filter(
    (row) =>
      row.storeId !== storeId || row.countDate !== countDate || !replacements.has(row.productId),
  )
  writeJSON(KEY, [
    ...retained,
    ...rows.map((row) => ({
      storeId,
      productId: row.productId,
      countDate,
      quantity: Number(row.quantity),
      note: row.note,
    })),
  ])
  return rows.length
}
