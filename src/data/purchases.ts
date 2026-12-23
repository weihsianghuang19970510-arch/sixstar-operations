import { qAmount } from "../lib/qCatalog"
import { readPages } from "./readPages"
import { currentBucket, draftBucket, supplierMatches } from "../lib/purchaseCosts"
import {
  type Product,
  type PurchaseCategory,
  type PurchaseRecord,
  type Supplier,
  createId,
  nowISO,
  parseMoney,
} from "../types/domain"
import { supabase, supabaseConfigured } from "../lib/supabase"
import {
  defaultProductPurchaseUnitId,
  getProductPurchaseUnits,
  getProducts,
  getSettings,
} from "./settings"
import { readJSON, subscribeStorage, writeJSON } from "./storage"

const KEY = "sixstar_operations_purchases_v4"
const LEGACY_KEY = "sixstar_operations_purchases_v3"
const SUPPLIER_KEY = "sixstar_operations_suppliers_v2"
const EVENT = "sixstar-purchases-updated"
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function readLocalPurchases(): PurchaseRecord[] {
  const current = readJSON<PurchaseRecord[]>(KEY, [])
  if (current.length) return current
  const legacy = readJSON<PurchaseRecord[]>(LEGACY_KEY, [])
  if (legacy.length) {
    writeJSON(KEY, legacy)
    return legacy
  }
  return []
}

export interface PurchaseForm {
  qCode?: string
  qUnit?: string
  qPrice?: string
  qQuery?: string
  purchaseDate: string
  storeId: string
  category: PurchaseCategory
  supplierId: string
  amount: string
  productId: string
  quantity: string
  purchaseUnitId: string
  note: string
}

type CategoryMap = Map<string, PurchaseCategory>

const fromRow = (row: Record<string, unknown>, categories: CategoryMap): PurchaseRecord => ({
  id: String(row.id),
  receiptId: row.receipt_id ? String(row.receipt_id) : undefined,
  qCode: row.q_code ? String(row.q_code) : undefined,
  qKind: (row.q_kind_snapshot ?? undefined) as PurchaseRecord["qKind"],
  qCategory: row.q_code ? String(row.category_name_snapshot) : undefined,
  qDetail: row.q_detail_snapshot ? String(row.q_detail_snapshot) : undefined,
  qUnitPrice: row.q_unit_price == null ? undefined : Number(row.q_unit_price),
  costUnit: row.q_base_unit_snapshot ? String(row.q_base_unit_snapshot) : undefined,
  purchaseDate: String(row.purchase_date),
  storeId: String(row.store_id),
  category: categories.get(String(row.category_id)) ?? "other",
  supplierName: String(row.supplier_name_snapshot ?? ""),
  supplierId: row.supplier_id ? String(row.supplier_id) : undefined,
  costBucket: (row.cost_bucket_snapshot ?? undefined) as PurchaseRecord["costBucket"],
  amount: Number(row.amount ?? 0),
  productId: row.product_id ? String(row.product_id) : undefined,
  productCode: row.product_code_snapshot ? String(row.product_code_snapshot) : undefined,
  productName: row.product_name_snapshot ? String(row.product_name_snapshot) : undefined,
  quantity: row.quantity == null ? undefined : Number(row.quantity),
  unit: row.unit_name_snapshot ? String(row.unit_name_snapshot) : undefined,
  purchaseUnitId: row.unit_id ? String(row.unit_id) : undefined,
  unitCost: row.reference_cost_snapshot == null ? undefined : Number(row.reference_cost_snapshot),
  conversionFactor: row.conversion_snapshot == null ? undefined : Number(row.conversion_snapshot),
  convertedQuantity:
    row.base_quantity_snapshot == null ? undefined : Number(row.base_quantity_snapshot),
  calculatedAmount: Number(row.amount ?? 0),
  note: String(row.note ?? ""),
  createdAt: String(row.created_at),
  updatedAt: String(row.updated_at),
})

async function loadCategoryRows() {
  if (!supabase) return []
  const { data, error } = await supabase
    .from("purchase_categories")
    .select("id,code,name,is_active")
    .is("deleted_at", null)
    .order("sort_order")
  if (error) throw error
  return data ?? []
}

export async function getPurchases(range?: {
  start: string
  end: string
}): Promise<PurchaseRecord[]> {
  if (supabaseConfigured && supabase) {
    const [data, categories] = await Promise.all([
      (() => {
        let query = supabase.from("purchases").select("*").is("deleted_at", null)
        if (range) query = query.gte("purchase_date", range.start).lte("purchase_date", range.end)
        const ordered = query
          .order("purchase_date", { ascending: false })
          .order("created_at", { ascending: false })
          .order("id")
        return readPages((from, to) => ordered.range(from, to))
      })(),
      loadCategoryRows(),
    ])
    const map: CategoryMap = new Map(
      categories.map((r) => [String(r.id), String(r.code) as PurchaseCategory]),
    )
    return (data ?? []).map((r) => fromRow(r as Record<string, unknown>, map))
  }
  return readLocalPurchases()
    .filter((r) => !range || (r.purchaseDate >= range.start && r.purchaseDate <= range.end))
    .sort(
      (a, b) =>
        b.purchaseDate.localeCompare(a.purchaseDate) || b.createdAt.localeCompare(a.createdAt),
    )
}

function localSuppliers() {
  return readJSON<(Supplier & { category?: string })[]>(SUPPLIER_KEY, []).map((s): Supplier => ({
    id: s.id,
    name: s.name,
    active: s.active,
    categories: s.categories ?? (s.category ? [s.category] : []),
  }))
}

async function supplierRows(includeInactive: boolean): Promise<Supplier[]> {
  if (!supabaseConfigured || !supabase)
    return localSuppliers().filter((s) => includeInactive || s.active)
  const [categories, result] = await Promise.all([
    loadCategoryRows(),
    supabase
      .from("suppliers")
      .select("id,name,default_category_id,is_active,supplier_purchase_categories(category_id)")
      .is("deleted_at", null)
      .order("sort_order")
      .order("name"),
  ])
  if (result.error) throw result.error
  return result.data
    .filter((row) => includeInactive || Boolean(row.is_active))
    .map((row) => {
      const ids = new Set([
        row.default_category_id,
        ...row.supplier_purchase_categories.map((link: { category_id: string }) => link.category_id),
      ])
      return {
        id: String(row.id),
        name: String(row.name),
        active: Boolean(row.is_active),
        categories: categories.filter((c) => ids.has(c.id)).map((c) => String(c.code)),
      }
    })
}

export const getSuppliers = () => supplierRows(false)
export const getAllSuppliers = () => supplierRows(true)

type BuiltPurchase = {
  amount: number
  product?: Product
  quantity?: number
  purchaseUnitId?: string
  purchaseUnitLabel?: string
  costUnitLabel?: string
  costUnitId?: string
  unitCost?: number
  conversionFactor?: number
  convertedQuantity?: number
  calculatedAmount?: number
}

async function materialize(form: PurchaseForm): Promise<BuiltPurchase> {
  if (!form.purchaseDate || !form.storeId) throw new Error("請選擇日期與門市")

  if (form.category === "company") {
    if (!form.productId) throw new Error("公司進貨請選擇品項")
    const [products, settings] = await Promise.all([getProducts(true), getSettings()])
    const product = products.find((p) => p.id === form.productId)
    if (!product) throw new Error("找不到公司品項")
    const quantity = Number(form.quantity)
    if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("進貨數量必須大於 0")
    if (!Number.isFinite(product.referenceCost) || product.referenceCost <= 0)
      throw new Error("此品項尚未設定有效的參考成本")
    const units = getProductPurchaseUnits(product, settings)
    const purchaseUnitId = form.purchaseUnitId || defaultProductPurchaseUnitId(product, settings)
    const conversion = units.find((u) => u.unitId === purchaseUnitId)
    if (!conversion || conversion.factorToCostUnit <= 0)
      throw new Error("此品項的單位換算資料尚未完整")
    const convertedQuantity = quantity * conversion.factorToCostUnit
    const calculatedAmount = Math.round(convertedQuantity * product.referenceCost * 100) / 100
    return {
      amount: calculatedAmount,
      product,
      quantity,
      purchaseUnitId,
      purchaseUnitLabel: conversion.label,
      costUnitLabel: product.unit,
      costUnitId: product.costUnitId,
      unitCost: product.referenceCost,
      conversionFactor: conversion.factorToCostUnit,
      convertedQuantity,
      calculatedAmount,
    }
  }

  const amount = parseMoney(form.amount)
  if (amount <= 0) throw new Error("進貨金額必須大於 0")
  return { amount }
}

// The server validates supplier membership and calculates company amounts and cost snapshots.
// A multi-line receipt is inserted in one request, never one request per item.
async function persist(forms: PurchaseForm[], editingId?: string): Promise<PurchaseRecord[]> {
  if (!forms.length) return []
  if (supabaseConfigured && supabase) {
    const categories = await loadCategoryRows()
    const map: CategoryMap = new Map(categories.map((r) => [String(r.id), String(r.code)]))
    const receiptId = editingId ? undefined : crypto.randomUUID()
    const payloads = forms.map((form) => {
      const category = categories.find((item) => item.code === form.category)
      const isQ = form.category === "q_catalog"
      if (isQ && !editingId) throw new Error("請依進貨分類新增單據")
      if (isQ && (!form.qCode || !form.qUnit?.trim() || !qAmount(form.quantity, form.qPrice)))
        throw new Error("請選擇 Q 碼並輸入數量、單位及單價")
      if (!category || (!isQ && !category.is_active && !editingId)) throw new Error("請選擇有效的分類")
      const company = form.category === "company"
      const amount = parseMoney(form.amount)
      if (!company && !isQ && amount <= 0) throw new Error("請輸入大於零的金額")
      if (!form.supplierId && !editingId) throw new Error("請先選擇供應商")
      return {
        purchase_date: form.purchaseDate,
        store_id: form.storeId,
        category_id: category.id,
        supplier_id: form.supplierId || null,
        product_id: company ? form.productId : null,
        unit_id: company ? form.purchaseUnitId : null,
        quantity: company || isQ ? Number(form.quantity) : null,
        amount: company || isQ ? 0 : amount,
        ...(receiptId ? { receipt_id: receiptId } : {}),
        ...(isQ ? { q_code: form.qCode, unit_name_snapshot: form.qUnit?.trim(), q_unit_price: Number(form.qPrice) } : {}),
        note: form.note.trim() || null,
      }
    })
    const query = editingId
      ? supabase.from("purchases").update(payloads[0]).eq("id", editingId).is("deleted_at", null)
      : supabase.from("purchases").insert(payloads)
    const { data, error } = await query.select("*")
    if (error) throw error
    if (data.length !== forms.length) throw new Error("回傳筆數不符，請先查詢進貨紀錄，避免重複送出")
    return data.map((row) => fromRow(row, map))
  }
  if (forms.some(form => form.category === "q_catalog")) throw new Error("請連線後再儲存 Q 碼")
  const list = readLocalPurchases()
  const original = editingId ? list.find((r) => r.id === editingId) : undefined
  if (editingId && !original) throw new Error("找不到這筆進貨紀錄")
  const rules = await getSettings()
  const suppliers = localSuppliers()
  const now = nowISO()
  const rows = await Promise.all(forms.map(async (form): Promise<PurchaseRecord> => {
    const supplier = suppliers.find((s) => s.id === form.supplierId)
    if (!supplier || !supplierMatches(supplier, form.category))
      throw new Error("供應商不屬於所選分類或已停用")
    const built = await materialize(form)
    return {
      id: original?.id ?? createId("purchase"),
      supplierId: supplier.id,
      supplierName: supplier.name,
      costBucket: original
        ? draftBucket(form.category, rules, original)
        : currentBucket(form.category, rules),
      purchaseDate: form.purchaseDate,
      storeId: form.storeId,
      category: form.category,
      amount: built.amount,
      productId: built.product?.id,
      productCode: built.product?.code,
      productName: built.product?.name,
      quantity: built.quantity,
      unit: built.purchaseUnitLabel,
      purchaseUnitId: built.purchaseUnitId,
      costUnit: built.costUnitLabel,
      costUnitId: built.costUnitId,
      unitCost: built.unitCost,
      conversionFactor: built.conversionFactor,
      convertedQuantity: built.convertedQuantity,
      calculatedAmount: built.calculatedAmount,
      note: form.note.trim(),
      createdAt: original?.createdAt ?? now,
      updatedAt: now,
    }
  }))
  writeJSON(KEY, [...list.filter((row) => row.id !== editingId), ...rows], EVENT)
  return rows
}

export async function createPurchase(form: PurchaseForm) {
  return (await persist([form]))[0]
}

export async function createPurchases(forms: PurchaseForm[]) {
  return persist(forms)
}

export async function updatePurchase(id: string, form: PurchaseForm) {
  return (await persist([form], id))[0]
}

export async function deletePurchase(id: string): Promise<void> {
  if (supabaseConfigured && supabase) {
    const { error } = await supabase
      .from("purchases")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id)
    if (error) throw error
    return
  }
  const list = readLocalPurchases()
  writeJSON(
    KEY,
    list.filter((r) => r.id !== id),
    EVENT,
  )
}

export function subscribePurchases(callback: () => void): () => void {
  if (supabaseConfigured && supabase) {
    const client = supabase,
      ch = client
        .channel(`purchase-watch-${Date.now()}-${Math.random().toString(36).slice(2)}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "purchases" }, callback)
        .subscribe()
    return () => {
      void client.removeChannel(ch)
    }
  }
  return subscribeStorage(KEY, EVENT, callback)
}

export async function saveSupplier(input: Supplier): Promise<Supplier> {
  const next = { ...input, name: input.name.trim(), categories: [...new Set(input.categories)] }
  if (!next.name) throw new Error("供應商名稱不可空白")
  if (!next.categories.length || next.categories.includes("q_catalog")) throw new Error("請勾選有效的進貨分類")
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc("save_purchase_supplier", {
      p_id: UUID_RE.test(next.id) ? next.id : null,
      p_name: next.name,
      p_active: next.active,
      p_codes: next.categories,
    })
    if (error) throw error
    if (!data) throw new Error("儲存供應商失敗")
    return { ...next, id: String(data) }
  }
  const list = localSuppliers()
  const saved = { ...next, id: next.id || createId("supplier") }
  const index = list.findIndex((item) => item.id === saved.id)
  if (index >= 0) list[index] = saved
  else list.push(saved)
  writeJSON(SUPPLIER_KEY, list, EVENT)
  return saved
}

export async function deleteSupplier(id: string): Promise<void> {
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("suppliers")
      .update({ deleted_at: new Date().toISOString(), is_active: false })
      .eq("id", id)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle()
    if (error) throw new Error(`供應商無法刪除：${error.message}`)
    if (!data) throw new Error("找不到供應商，或目前沒有刪除權限")
    return
  }
  writeJSON(
    SUPPLIER_KEY,
    readJSON<Supplier[]>(SUPPLIER_KEY, []).filter((s) => s.id !== id),
    EVENT,
  )
}
