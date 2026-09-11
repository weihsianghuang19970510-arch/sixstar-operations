import {
  type Product,
  type PurchaseCategory,
  type PurchaseRecord,
  type Supplier,
  createId,
  nowISO,
  parseMoney,
} from "../types/domain";
import { supabase, supabaseConfigured } from "../lib/supabase";
import {
  defaultProductPurchaseUnitId,
  getProductPurchaseUnits,
  getProducts,
  getSettings,
} from "./settings";
import { readJSON, subscribeStorage, writeJSON } from "./storage";

const KEY = "sixstar_operations_purchases_v4";
const LEGACY_KEY = "sixstar_operations_purchases_v3";
const SUPPLIER_KEY = "sixstar_operations_suppliers_v2";
const EVENT = "sixstar-purchases-updated";
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function readLocalPurchases(): PurchaseRecord[] {
  const current = readJSON<PurchaseRecord[]>(KEY, []);
  if (current.length) return current;
  const legacy = readJSON<PurchaseRecord[]>(LEGACY_KEY, []);
  if (legacy.length) {
    writeJSON(KEY, legacy);
    return legacy;
  }
  return [];
}

export interface PurchaseForm {
  purchaseDate: string;
  storeId: string;
  category: PurchaseCategory;
  supplierName: string;
  amount: string;
  productId: string;
  quantity: string;
  purchaseUnitId: string;
  note: string;
}

type CategoryMap = Map<string, PurchaseCategory>;

const fromRow = (
  row: Record<string, unknown>,
  categories: CategoryMap,
): PurchaseRecord => ({
  id: String(row.id),
  purchaseDate: String(row.purchase_date),
  storeId: String(row.store_id),
  category: categories.get(String(row.category_id)) ?? "other",
  supplierName: String(row.supplier_name_snapshot ?? ""),
  amount: Number(row.amount ?? 0),
  productId: row.product_id ? String(row.product_id) : undefined,
  productCode: row.product_code_snapshot
    ? String(row.product_code_snapshot)
    : undefined,
  productName: row.product_name_snapshot
    ? String(row.product_name_snapshot)
    : undefined,
  quantity: row.quantity == null ? undefined : Number(row.quantity),
  unit: row.unit_name_snapshot ? String(row.unit_name_snapshot) : undefined,
  purchaseUnitId: row.unit_id ? String(row.unit_id) : undefined,
  unitCost:
    row.reference_cost_snapshot == null
      ? undefined
      : Number(row.reference_cost_snapshot),
  conversionFactor:
    row.conversion_snapshot == null
      ? undefined
      : Number(row.conversion_snapshot),
  convertedQuantity:
    row.base_quantity_snapshot == null
      ? undefined
      : Number(row.base_quantity_snapshot),
  calculatedAmount: Number(row.amount ?? 0),
  note: String(row.note ?? ""),
  createdAt: String(row.created_at),
  updatedAt: String(row.updated_at),
});

async function loadCategoryRows() {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("purchase_categories")
    .select("id,code,name,is_active")
    .is("deleted_at", null)
    .order("sort_order");
  if (error) throw error;
  return data ?? [];
}

async function categoryId(code: PurchaseCategory): Promise<string> {
  const rows = await loadCategoryRows();
  const row = rows.find((r) => String(r.code) === code);
  if (!row) throw new Error(`找不到進貨分類：${code}`);
  return String(row.id);
}

export async function getPurchases(range?: {
  start: string;
  end: string;
}): Promise<PurchaseRecord[]> {
  if (supabaseConfigured && supabase) {
    const [{ data, error }, categories] = await Promise.all([
      (() => {
        let query = supabase
          .from("purchases")
          .select("*")
          .is("deleted_at", null);
        if (range)
          query = query
            .gte("purchase_date", range.start)
            .lte("purchase_date", range.end);
        return query
          .order("purchase_date", { ascending: false })
          .order("created_at", { ascending: false });
      })(),
      loadCategoryRows(),
    ]);
    if (error) throw error;
    const map: CategoryMap = new Map(
      categories.map((r) => [String(r.id), String(r.code) as PurchaseCategory]),
    );
    return (data ?? []).map((r) => fromRow(r as Record<string, unknown>, map));
  }
  return readLocalPurchases()
    .filter(
      (r) =>
        !range ||
        (r.purchaseDate >= range.start && r.purchaseDate <= range.end),
    )
    .sort(
      (a, b) =>
        b.purchaseDate.localeCompare(a.purchaseDate) ||
        b.createdAt.localeCompare(a.createdAt),
    );
}

async function rememberSupplier(
  name: string,
  category: PurchaseCategory,
): Promise<string | undefined> {
  const cleaned = name.trim();
  if (!cleaned) return undefined;
  if (supabaseConfigured && supabase) {
    const category_id = await categoryId(category);
    const { data: existing, error: checkError } = await supabase
      .from("suppliers")
      .select("id")
      .eq("name", cleaned)
      .is("deleted_at", null)
      .maybeSingle();
    if (checkError) throw checkError;
    if (existing?.id) {
      const { error } = await supabase
        .from("suppliers")
        .update({ default_category_id: category_id, is_active: true })
        .eq("id", existing.id);
      if (error) throw error;
      return String(existing.id);
    }
    const { data, error } = await supabase
      .from("suppliers")
      .insert({
        name: cleaned,
        default_category_id: category_id,
        is_active: true,
      })
      .select("id")
      .single();
    if (error) throw error;
    return String(data.id);
  }
  const list = readJSON<Supplier[]>(SUPPLIER_KEY, []),
    existing = list.find((s) => s.name.toLowerCase() === cleaned.toLowerCase());
  if (existing) {
    existing.name = cleaned;
    existing.category = category;
    existing.active = true;
    writeJSON(SUPPLIER_KEY, list);
    return existing.id;
  }
  const created = {
    id: createId("supplier"),
    name: cleaned,
    category,
    active: true,
  };
  list.push(created);
  writeJSON(SUPPLIER_KEY, list);
  return created.id;
}

async function supplierRows(includeInactive: boolean): Promise<Supplier[]> {
  if (!supabase) return [];
  const [categoriesResult, supplierResult] = await Promise.all([
    loadCategoryRows(),
    supabase
      .from("suppliers")
      .select("id,name,default_category_id,is_active")
      .is("deleted_at", null)
      .order("sort_order")
      .order("name"),
  ]);
  if (supplierResult.error) throw supplierResult.error;
  const map = new Map(
    categoriesResult.map((r) => [
      String(r.id),
      String(r.code) as PurchaseCategory,
    ]),
  );
  return (supplierResult.data ?? [])
    .filter((r) => includeInactive || Boolean(r.is_active))
    .map((r) => ({
      id: String(r.id),
      name: String(r.name),
      category: r.default_category_id
        ? map.get(String(r.default_category_id))
        : undefined,
      active: Boolean(r.is_active),
    }));
}

export async function getSuppliers(): Promise<Supplier[]> {
  if (supabaseConfigured && supabase) return supplierRows(false);
  return readJSON<Supplier[]>(SUPPLIER_KEY, []).filter((s) => s.active);
}

type BuiltPurchase = {
  amount: number;
  product?: Product;
  quantity?: number;
  purchaseUnitId?: string;
  purchaseUnitLabel?: string;
  costUnitLabel?: string;
  costUnitId?: string;
  unitCost?: number;
  conversionFactor?: number;
  convertedQuantity?: number;
  calculatedAmount?: number;
};

async function materialize(form: PurchaseForm): Promise<BuiltPurchase> {
  if (!form.purchaseDate || !form.storeId) throw new Error("請選擇日期與門市");
  if (!form.supplierName.trim()) throw new Error("請填寫供應商名稱");

  if (form.category === "company") {
    if (!form.productId) throw new Error("公司進貨請選擇品項");
    const [products, settings] = await Promise.all([
      getProducts(true),
      getSettings(),
    ]);
    const product = products.find((p) => p.id === form.productId);
    if (!product) throw new Error("找不到公司品項");
    const quantity = Number(form.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0)
      throw new Error("進貨數量必須大於 0");
    if (!Number.isFinite(product.referenceCost) || product.referenceCost <= 0)
      throw new Error("此品項尚未設定有效的參考成本");
    const units = getProductPurchaseUnits(product, settings);
    const purchaseUnitId =
      form.purchaseUnitId || defaultProductPurchaseUnitId(product, settings);
    const conversion = units.find((u) => u.unitId === purchaseUnitId);
    if (!conversion || conversion.factorToCostUnit <= 0)
      throw new Error("此品項的單位換算資料尚未完整");
    const convertedQuantity = quantity * conversion.factorToCostUnit;
    const calculatedAmount = convertedQuantity * product.referenceCost;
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
    };
  }

  const amount = parseMoney(form.amount);
  if (amount <= 0) throw new Error("進貨金額必須大於 0");
  return { amount };
}

async function dbPayload(form: PurchaseForm, built: BuiltPurchase) {
  const [category_id, supplier_id] = await Promise.all([
    categoryId(form.category),
    rememberSupplier(form.supplierName, form.category),
  ]);
  return {
    purchase_date: form.purchaseDate,
    store_id: form.storeId,
    category_id,
    supplier_id: supplier_id ?? null,
    product_id:
      form.category === "company" ? (built.product?.id ?? null) : null,
    quantity: form.category === "company" ? (built.quantity ?? null) : null,
    unit_id:
      form.category === "company" ? (built.purchaseUnitId ?? null) : null,
    amount: form.category === "company" ? 0 : built.amount,
    note: form.note.trim() || null,
  };
}

export async function createPurchase(
  form: PurchaseForm,
): Promise<PurchaseRecord> {
  const built = await materialize(form),
    now = nowISO();
  if (supabaseConfigured && supabase) {
    const payload = await dbPayload(form, built);
    const { data, error } = await supabase
      .from("purchases")
      .insert(payload)
      .select("*")
      .single();
    if (error) throw error;
    const categories = await loadCategoryRows();
    const map: CategoryMap = new Map(
      categories.map((r) => [String(r.id), String(r.code) as PurchaseCategory]),
    );
    return fromRow(data as Record<string, unknown>, map);
  }
  const record: PurchaseRecord = {
    id: createId("purchase"),
    purchaseDate: form.purchaseDate,
    storeId: form.storeId,
    category: form.category,
    supplierName: form.supplierName.trim(),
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
    createdAt: now,
    updatedAt: now,
  };
  const list = readLocalPurchases();
  list.push(record);
  writeJSON(KEY, list, EVENT);
  await rememberSupplier(record.supplierName, record.category);
  return record;
}

export async function createPurchases(
  forms: PurchaseForm[],
): Promise<PurchaseRecord[]> {
  if (forms.length === 0) return [];
  if (forms.length === 1) return [await createPurchase(forms[0])];
  if (supabaseConfigured && supabase) {
    const built = [] as BuiltPurchase[];
    for (const form of forms) built.push(await materialize(form));
    const payloads = [];
    for (let index = 0; index < forms.length; index++)
      payloads.push(await dbPayload(forms[index], built[index]));
    const { data, error } = await supabase
      .from("purchases")
      .insert(payloads)
      .select("*");
    if (error) throw error;
    const categories = await loadCategoryRows();
    const map: CategoryMap = new Map(
      categories.map((r) => [String(r.id), String(r.code) as PurchaseCategory]),
    );
    return (data ?? []).map((row) =>
      fromRow(row as Record<string, unknown>, map),
    );
  }
  const created = [] as PurchaseRecord[];
  for (const form of forms) created.push(await createPurchase(form));
  return created;
}

export async function updatePurchase(
  id: string,
  form: PurchaseForm,
): Promise<PurchaseRecord> {
  const built = await materialize(form);
  if (supabaseConfigured && supabase) {
    const payload = await dbPayload(form, built);
    const { data, error } = await supabase
      .from("purchases")
      .update(payload)
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw error;
    const categories = await loadCategoryRows();
    const map: CategoryMap = new Map(
      categories.map((r) => [String(r.id), String(r.code) as PurchaseCategory]),
    );
    return fromRow(data as Record<string, unknown>, map);
  }
  const list = readLocalPurchases(),
    i = list.findIndex((r) => r.id === id);
  if (i < 0) throw new Error("找不到這筆進貨紀錄");
  const updated: PurchaseRecord = {
    ...list[i],
    purchaseDate: form.purchaseDate,
    storeId: form.storeId,
    category: form.category,
    supplierName: form.supplierName.trim(),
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
    updatedAt: nowISO(),
  };
  list[i] = updated;
  writeJSON(KEY, list, EVENT);
  await rememberSupplier(updated.supplierName, updated.category);
  return updated;
}

export async function deletePurchase(id: string): Promise<void> {
  if (supabaseConfigured && supabase) {
    const { error } = await supabase
      .from("purchases")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id);
    if (error) throw error;
    return;
  }
  const list = readLocalPurchases();
  writeJSON(
    KEY,
    list.filter((r) => r.id !== id),
    EVENT,
  );
}

export function subscribePurchases(callback: () => void): () => void {
  if (supabaseConfigured && supabase) {
    const client = supabase,
      ch = client
        .channel(
          `purchase-watch-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "purchases" },
          callback,
        )
        .subscribe();
    return () => {
      void client.removeChannel(ch);
    };
  }
  return subscribeStorage(KEY, EVENT, callback);
}

export async function getAllSuppliers(): Promise<Supplier[]> {
  if (supabaseConfigured && supabase) return supplierRows(true);
  return readJSON<Supplier[]>(SUPPLIER_KEY, []);
}

export async function saveSupplier(input: Supplier): Promise<Supplier> {
  const next = { ...input, name: input.name.trim() };
  if (!next.name) throw new Error("供應商名稱不可空白");
  if (supabaseConfigured && supabase) {
    const default_category_id = next.category
      ? await categoryId(next.category)
      : null;
    const payload = {
      name: next.name,
      default_category_id,
      is_active: next.active,
    };
    const result = UUID_RE.test(next.id)
      ? await supabase
          .from("suppliers")
          .update(payload)
          .eq("id", next.id)
          .select("id,name,default_category_id,is_active")
          .single()
      : await supabase
          .from("suppliers")
          .insert(payload)
          .select("id,name,default_category_id,is_active")
          .single();
    if (result.error) throw result.error;
    return {
      id: String(result.data.id),
      name: String(result.data.name),
      category: next.category,
      active: Boolean(result.data.is_active),
    };
  }
  const local = { ...next, id: next.id || createId("supplier") };
  const list = readJSON<Supplier[]>(SUPPLIER_KEY, []),
    i = list.findIndex((s) => s.id === local.id);
  if (i >= 0) list[i] = local;
  else list.push(local);
  writeJSON(SUPPLIER_KEY, list, EVENT);
  return local;
}

export async function deleteSupplier(id: string): Promise<void> {
  if (supabaseConfigured && supabase) {
    const { error } = await supabase.from("suppliers").delete().eq("id", id);
    if (error) throw new Error(`供應商無法永久刪除：${error.message}`);
    return;
  }
  writeJSON(
    SUPPLIER_KEY,
    readJSON<Supplier[]>(SUPPLIER_KEY, []).filter((s) => s.id !== id),
    EVENT,
  );
}
