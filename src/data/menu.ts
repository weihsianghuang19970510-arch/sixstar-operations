import { readPages } from "./readPages"
import { supabase, supabaseConfigured } from "../lib/supabase"
import { readJSON, writeJSON } from "./storage"
import { getProducts } from "./settings"

export interface MenuRecipe {
  productId: string
  quantityBase: number
}
export interface MenuStorePrice {
  storeId: string
  price: number
  active: boolean
}
export interface MenuItem {
  id: string
  code: string
  name: string
  active: boolean
  recipes: MenuRecipe[]
  stores: MenuStorePrice[]
}
export interface MenuSale {
  businessRecordId: string
  storeId: string
  businessDate: string
  menuItemId: string
  code: string
  name: string
  quantity: number
  unitPrice: number
  unitFoodCost: number
  ingredientQuantities?: MenuRecipe[]
}
const KEY = "sixstar_operations_menu_items_v1"
const SALES_KEY = "sixstar_operations_menu_sales_v1"
const uuid = () => crypto.randomUUID()

export async function getMenuItems(): Promise<MenuItem[]> {
  if (!supabaseConfigured || !supabase) return readJSON<MenuItem[]>(KEY, [])
  const [items, recipes, prices] = await Promise.all([
    supabase
      .from("menu_items")
      .select("id,code,name,is_active")
      .is("deleted_at", null)
      .order("code"),
    supabase.from("menu_recipes").select("menu_item_id,product_id,quantity_base"),
    supabase.from("menu_store_prices").select("menu_item_id,store_id,price,is_active"),
  ])
  for (const result of [items, recipes, prices]) if (result.error) throw result.error
  return (items.data ?? []).map((item) => ({
    id: item.id,
    code: item.code,
    name: item.name,
    active: item.is_active,
    recipes: (recipes.data ?? [])
      .filter((r) => r.menu_item_id === item.id)
      .map((r) => ({ productId: r.product_id, quantityBase: Number(r.quantity_base) })),
    stores: (prices.data ?? [])
      .filter((p) => p.menu_item_id === item.id)
      .map((p) => ({ storeId: p.store_id, price: Number(p.price), active: p.is_active })),
  }))
}

export async function saveMenuItem(item: MenuItem): Promise<string> {
  const isExisting = /^[0-9a-f-]{36}$/i.test(item.id)
  if (!item.name.trim()) throw new Error("請填寫菜單名稱")
  if (isExisting && !item.code.trim()) throw new Error("既有菜單代碼不可空白")
  if (!item.recipes.length) throw new Error("請至少選擇一項原料")
  if (new Set(item.recipes.map((r) => r.productId)).size !== item.recipes.length)
    throw new Error("同一道菜單的同一原料只需填一次；不同菜單可以共用原料")
  if (item.recipes.some((r) => !Number.isFinite(r.quantityBase) || r.quantityBase <= 0))
    throw new Error("每份原料用量須大於 0")
  if (!item.stores.length) throw new Error("請至少設定一間門市的價格")
  if (item.stores.some((p) => !Number.isFinite(p.price) || p.price < 0))
    throw new Error("門市售價不可小於 0")
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc("save_menu_item", {
      p_item: {
        id: isExisting ? item.id : null,
        code: item.code.trim(),
        name: item.name.trim(),
        active: item.active,
        recipes: item.recipes.map((r) => ({
          product_id: r.productId,
          quantity_base: r.quantityBase,
        })),
        stores: item.stores.map((p) => ({ store_id: p.storeId, price: p.price, active: p.active })),
      },
    })
    if (error) throw error
    return String(data)
  }
  const id = isExisting ? item.id : uuid()
  const previous = readJSON<MenuItem[]>(KEY, [])
  const nextNumber =
    Math.max(
      0,
      ...previous.map((row) => (/^M\d+$/.test(row.code) ? Number(row.code.slice(1)) : 0)),
    ) + 1
  const code = isExisting ? item.code : `M${String(nextNumber).padStart(3, "0")}`
  writeJSON(KEY, [...previous.filter((r) => r.id !== id), { ...item, id, code }])
  return id
}

export async function deleteMenuItem(id: string): Promise<void> {
  if (supabaseConfigured && supabase) {
    const { error } = await supabase.rpc("delete_menu_item", { p_id: id })
    if (error) throw error
    return
  }
  writeJSON(
    KEY,
    readJSON<MenuItem[]>(KEY, []).filter((r) => r.id !== id),
  )
}

export async function getMenuSales(businessRecordId: string): Promise<MenuSale[]> {
  if (!businessRecordId) return []
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("business_menu_sales")
      .select(
        "business_record_id,store_id,business_date,menu_item_id,menu_code_snapshot,menu_name_snapshot,quantity,unit_price_snapshot,unit_food_cost_snapshot",
      )
      .eq("business_record_id", businessRecordId)
    if (error) throw error
    return (data ?? []).map((row) => ({
      businessRecordId: row.business_record_id,
      storeId: row.store_id,
      businessDate: row.business_date,
      menuItemId: row.menu_item_id,
      code: row.menu_code_snapshot,
      name: row.menu_name_snapshot,
      quantity: Number(row.quantity),
      unitPrice: Number(row.unit_price_snapshot),
      unitFoodCost: Number(row.unit_food_cost_snapshot),
    }))
  }
  return readJSON<MenuSale[]>(SALES_KEY, []).filter(
    (row) => row.businessRecordId === businessRecordId,
  )
}

export async function getMenuSalesForRecords(ids: string[]): Promise<MenuSale[]> {
  if (!ids.length) return []
  if (!supabaseConfigured || !supabase) {
    const set = new Set(ids)
    return readJSON<MenuSale[]>(SALES_KEY, []).filter((row) => set.has(row.businessRecordId))
  }
  const client = supabase
  const batches = await Promise.all(
    Array.from({ length: Math.ceil(ids.length / 100) }, (_, index) => {
      const ordered = client
        .from("business_menu_sales")
        .select(
          "business_record_id,store_id,business_date,menu_item_id,menu_code_snapshot,menu_name_snapshot,quantity,unit_price_snapshot,unit_food_cost_snapshot",
        )
        .in("business_record_id", ids.slice(index * 100, (index + 1) * 100))
        .order("id")
      return readPages((from, to) => ordered.range(from, to))
    }),
  )
  return batches.flatMap((batch) =>
    batch.map((row) => ({
      businessRecordId: row.business_record_id,
      storeId: row.store_id,
      businessDate: row.business_date,
      menuItemId: row.menu_item_id,
      code: row.menu_code_snapshot,
      name: row.menu_name_snapshot,
      quantity: Number(row.quantity),
      unitPrice: Number(row.unit_price_snapshot),
      unitFoodCost: Number(row.unit_food_cost_snapshot),
    })),
  )
}

export async function saveLocalMenuSales(
  businessRecordId: string,
  storeId: string,
  businessDate: string,
  counts: Record<string, string>,
  menus: MenuItem[],
): Promise<void> {
  const products = await getProducts(true)
  const byId = new Map(products.map((p) => [p.id, p]))
  const rows = Object.entries(counts)
    .filter(([, q]) => Number(q) > 0)
    .flatMap(([id, q]) => {
      const menu = menus.find((m) => m.id === id)
      const price = menu?.stores.find((p) => p.storeId === storeId && p.active)
      if (!menu || !price) return []
      return [
        {
          businessRecordId,
          storeId,
          businessDate,
          menuItemId: id,
          code: menu.code,
          name: menu.name,
          quantity: Number(q),
          unitPrice: price.price,
          unitFoodCost: menu.recipes.reduce(
            (sum, r) => sum + r.quantityBase * (byId.get(r.productId)?.referenceCost ?? 0),
            0,
          ),
          ingredientQuantities: menu.recipes.map((r) => ({ ...r })),
        },
      ]
    })
  writeJSON(SALES_KEY, [
    ...readJSON<MenuSale[]>(SALES_KEY, []).filter((r) => r.businessRecordId !== businessRecordId),
    ...rows,
  ])
}

export function deleteLocalMenuSales(businessRecordId: string): void {
  writeJSON(
    SALES_KEY,
    readJSON<MenuSale[]>(SALES_KEY, []).filter((row) => row.businessRecordId !== businessRecordId),
  )
}
