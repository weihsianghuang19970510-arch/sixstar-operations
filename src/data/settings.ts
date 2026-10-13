import {
  DEFAULT_SETTINGS,
  DEFAULT_STORES,
  DEFAULT_UNIT_DEFINITIONS,
  type DataScope,
  type PermissionModule,
  type Product,
  type ProductCategory,
  type Store,
  type SystemSettings,
  type UnitDefinition,
  type UnitDimension,
  createId,
} from "../types/domain";
import { supabase, supabaseConfigured } from "../lib/supabase";
import { readJSON, subscribeStorage, writeJSON } from "./storage";
import { calculatePackagingFactors, selectCostUnitId } from "../lib/productUnitSelection";

const STORES_KEY = "sixstar_operations_stores_v2";
const PRODUCTS_KEY = "sixstar_operations_products_v4";
const SETTINGS_KEY = "sixstar_operations_settings_v2";
const EVENT = "sixstar-settings-updated";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isUuid = (value?: string) => Boolean(value && UUID_RE.test(value));

export interface ProductPurchaseUnit {
  unitId: string;
  label: string;
  factorToCostUnit: number;
  isDefault?: boolean;
}

export const DEFAULT_PRODUCTS: Product[] = [
  {
    id: "P001",
    code: "P001",
    name: "六星-裹粉預炸骨腿",
    category: "main",
    packagingSpec: "10支/5包/箱",
    unitsPerBox: 5,
    unitsPerPack: 10,
    unit: "支",
    referenceCost: 35.38,
    active: true,
  },
  {
    id: "P002",
    code: "P002",
    name: "六星-裹粉預炸香雞排",
    category: "main",
    packagingSpec: "5片/4包/箱",
    unitsPerBox: 4,
    unitsPerPack: 5,
    unit: "片",
    referenceCost: 35.59,
    active: true,
  },
  {
    id: "P003",
    code: "P003",
    name: "六星-全熟排骨(古早味)",
    category: "main",
    packagingSpec: "10片/4包/箱",
    unitsPerBox: 4,
    unitsPerPack: 10,
    unit: "片",
    referenceCost: 21.51,
    active: true,
  },
  {
    id: "P004",
    code: "P004",
    name: "六星-加州田園雞腿排",
    category: "main",
    packagingSpec: "10片/4包/箱",
    unitsPerBox: 4,
    unitsPerPack: 10,
    unit: "片",
    referenceCost: 34.2,
    active: true,
  },
  {
    id: "P005",
    code: "P005",
    name: "六星滷雞腿",
    category: "main",
    packagingSpec: "10支/4包/箱",
    unitsPerBox: 4,
    unitsPerPack: 10,
    unit: "支",
    referenceCost: 32,
    active: true,
  },
  {
    id: "P006",
    code: "P006",
    name: "六星-日式豬排",
    category: "main",
    packagingSpec: "10片/6包/箱",
    unitsPerBox: 6,
    unitsPerPack: 10,
    unit: "片",
    referenceCost: 20.8,
    active: true,
  },
  {
    id: "P007",
    code: "P007",
    name: "六星-濃厚日式咖哩雞(1KG)",
    category: "ingredient",
    packagingSpec: "1KG/5包/箱",
    unitsPerBox: 5,
    unitsPerPack: 1000,
    unit: "份",
    referenceCost: 0,
    active: true,
  },
  {
    id: "P008",
    code: "P008",
    name: "六星-泰式椒麻雞(雞腿肉)",
    category: "main",
    packagingSpec: "5片/8包/箱",
    unitsPerBox: 8,
    unitsPerPack: 5,
    unit: "片",
    referenceCost: 34.32,
    active: true,
  },
  {
    id: "P009",
    code: "P009",
    name: "六星-泰式椒麻雞(醬汁)",
    category: "ingredient",
    packagingSpec: "60g/100包/箱",
    unitsPerBox: 100,
    unitsPerPack: 60,
    unitsPerServing: 50,
    unit: "份",
    referenceCost: 6.3417375,
    active: true,
  },
  {
    id: "P010",
    code: "P010",
    name: "卜蜂泰式打拋豬肉醬",
    category: "ingredient",
    packagingSpec: "1KG/12包/箱",
    unitsPerBox: 12,
    unitsPerPack: 1000,
    unitsPerServing: 120,
    unit: "份",
    referenceCost: 18.01,
    active: true,
  },
  {
    id: "P011",
    code: "P011",
    name: "泰式綠咖哩雞",
    category: "main",
    packagingSpec: "150g/25包/箱",
    unitsPerBox: 25,
    unitsPerPack: 150,
    unitsPerServing: 120,
    unit: "份",
    referenceCost: 28.34,
    active: true,
  },
  {
    id: "P012",
    code: "P012",
    name: "白飯",
    category: "ingredient",
    packagingSpec: "200g/份",
    unitsPerServing: 200,
    unit: "份",
    referenceCost: 5,
    active: true,
  },
  {
    id: "P013",
    code: "P013",
    name: "蒲燒鯛",
    category: "main",
    packagingSpec: "10kg/55片/箱",
    unitsPerBox: 1,
    unitsPerPack: 55,
    unit: "片",
    referenceCost: 46.36,
    active: true,
  },
  {
    id: "P014",
    code: "P014",
    name: "鹽漬鮭魚",
    category: "main",
    packagingSpec: "60片/箱",
    unitsPerBox: 15,
    unitsPerPack: 4,
    unit: "片",
    referenceCost: 38.75,
    active: true,
  },
];

function n(value: unknown): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function mergeUnitDefinitions(saved?: UnitDefinition[]): UnitDefinition[] {
  if (saved === undefined) return [...DEFAULT_UNIT_DEFINITIONS];
  return [...saved].sort(
    (a, b) =>
      a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "zh-TW"),
  );
}

function mergeRolePermissions(
  role: "employee" | "manager" | "admin",
  saved?: Partial<SystemSettings["rolePermissions"]["employee"]>,
) {
  const base = DEFAULT_SETTINGS.rolePermissions[role];
  const next = { ...base } as SystemSettings["rolePermissions"][typeof role];
  for (const module of Object.keys(base) as Array<keyof typeof base>)
    next[module] = { ...base[module], ...(saved?.[module] ?? {}) };
  return next;
}

function mergedSettings(saved: Partial<SystemSettings>): SystemSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    labels: { ...DEFAULT_SETTINGS.labels, ...(saved.labels ?? {}) },
    variableCostCategories:
      saved.variableCostCategories !== undefined
        ? saved.variableCostCategories
        : DEFAULT_SETTINGS.variableCostCategories,
    purchaseCategoryDefinitions:
      saved.purchaseCategoryDefinitions !== undefined
        ? saved.purchaseCategoryDefinitions
        : DEFAULT_SETTINGS.purchaseCategoryDefinitions,
    unitDefinitions: mergeUnitDefinitions(saved.unitDefinitions),
    labor: {
      ...DEFAULT_SETTINGS.labor,
      ...(saved.labor ?? {}),
      roleMultipliers: {
        ...DEFAULT_SETTINGS.labor.roleMultipliers,
        ...(saved.labor?.roleMultipliers ?? {}),
      },
    },
    thresholds: { ...DEFAULT_SETTINGS.thresholds, ...(saved.thresholds ?? {}) },
    motion: { ...DEFAULT_SETTINGS.motion, ...(saved.motion ?? {}) },
    typography: { ...DEFAULT_SETTINGS.typography, ...(saved.typography ?? {}) },
    dashboardUi: {
      ...DEFAULT_SETTINGS.dashboardUi,
      ...(saved.dashboardUi ?? {}),
      sectionOrder: saved.dashboardUi?.sectionOrder?.length
        ? saved.dashboardUi.sectionOrder
        : DEFAULT_SETTINGS.dashboardUi.sectionOrder,
    },
    loginUi: { ...DEFAULT_SETTINGS.loginUi, ...(saved.loginUi ?? {}) },
    rolePermissions: {
      employee: mergeRolePermissions(
        "employee",
        saved.rolePermissions?.employee,
      ),
      manager: mergeRolePermissions("manager", saved.rolePermissions?.manager),
      admin: mergeRolePermissions("admin", saved.rolePermissions?.admin),
    },
    dataScopes: { ...DEFAULT_SETTINGS.dataScopes, ...(saved.dataScopes ?? {}) },
    modules: { ...DEFAULT_SETTINGS.modules, ...(saved.modules ?? {}) },
  };
}

function normalizeProduct(
  input: Partial<Product> & { id: string; name: string },
): Product {
  const legacyUnitsPerBox = n(input.packagesPerCase);
  const legacyUnitsPerPack =
    n(input.unitsPerPackage) ?? n(input.gramsPerPackage);
  const legacyUnitsPerServing = n(input.gramsPerPortion);
  return {
    id: input.id,
    code: input.code?.trim() || input.id,
    name: input.name,
    category: input.category ?? "other",
    packagingSpec: input.packagingSpec ?? "",
    unitsPerBox: n(input.unitsPerBox) ?? legacyUnitsPerBox,
    unitsPerPack: n(input.unitsPerPack) ?? legacyUnitsPerPack,
    unitsPerServing: n(input.unitsPerServing) ?? legacyUnitsPerServing,
    unit: input.unit?.trim() || "份",
    referenceCost: Number(input.referenceCost ?? 0),
    active: input.active ?? true,
    defaultPurchaseUnitId: input.defaultPurchaseUnitId,
    costUnitId: input.costUnitId,
    unitConversions: input.unitConversions,
  };
}

const dbDimension = (value: string): UnitDimension => {
  if (
    value === "package" ||
    value === "count" ||
    value === "weight" ||
    value === "volume" ||
    value === "length"
  )
    return value;
  return "custom";
};

async function loadDbUnits(): Promise<
  Array<{
    id: string;
    code: string;
    name: string;
    dimension: UnitDimension;
    active: boolean;
    sortOrder: number;
  }>
> {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from("units")
    .select("id,code,name,unit_type,is_active,sort_order")
    .is("deleted_at", null)
    .order("sort_order");
  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: String(row.id),
    code: String(row.code),
    name: String(row.name),
    dimension: dbDimension(String(row.unit_type)),
    active: Boolean(row.is_active),
    sortOrder: Number(row.sort_order ?? 100),
  }));
}

async function loadDbVariableCategories() {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from("variable_cost_categories")
    .select("id,name,is_active,sort_order")
    .is("deleted_at", null)
    .order("sort_order");
  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    active: Boolean(row.is_active),
  }));
}

async function loadDbPurchaseCategories() {
  if (!supabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from("purchase_categories")
    .select("code,name,is_active,counts_as_food_cost")
    .is("deleted_at", null)
    .order("sort_order");
  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: String(row.code),
    name: String(row.name),
    active: Boolean(row.is_active),
    countsAsFoodCost: Boolean(row.counts_as_food_cost),
  }));
}

export async function getSettings(): Promise<SystemSettings> {
  if (supabaseConfigured && supabase) {
    const [{ data, error }, dbUnits, variableCategories, purchaseCategories] =
      await Promise.all([
        supabase
          .from("app_settings")
          .select("value")
          .eq("setting_key", "system")
          .maybeSingle(),
        loadDbUnits(),
        loadDbVariableCategories(),
        loadDbPurchaseCategories(),
      ]);
    if (error) throw error;
    const merged = mergedSettings(
      (data?.value ?? {}) as Partial<SystemSettings>,
    );
    if (dbUnits.length)
      merged.unitDefinitions = dbUnits.map((u) => ({
        id: u.id,
        name: u.name,
        dimension: u.dimension,
        active: u.active,
        sortOrder: u.sortOrder,
      }));
    if (variableCategories.length)
      merged.variableCostCategories = variableCategories;
    if (purchaseCategories.length) {
      merged.purchaseCategoryDefinitions = purchaseCategories;
      merged.foodCostCategories = purchaseCategories.filter((category) => category.countsAsFoodCost).map((category) => category.id);
    }
    return merged;
  }
  return mergedSettings(readJSON<Partial<SystemSettings>>(SETTINGS_KEY, {}));
}

const MODULE_TO_DB: Record<PermissionModule, string> = {
  dashboard: "dashboard",
  business: "business_records",
  purchases: "purchases",
  waste: "waste_records",
  fixedCosts: "fixed_costs",
  variableCosts: "variable_costs",
  people: "employees",
  schedule: "schedules",
  settings: "settings",
  accounts: "permissions_admin",
};

const scopeToDb = (scope: DataScope) =>
  scope === "own"
    ? "self"
    : scope === "store"
      ? "own_store"
      : scope === "authorized"
        ? "assigned_stores"
        : "all";

async function syncRolePermissions(settings: SystemSettings) {
  if (!supabaseConfigured || !supabase) return;
  const [
    { data: roles, error: rolesError },
    { data: permissions, error: permissionsError },
  ] = await Promise.all([
    supabase
      .from("roles")
      .select("id,code")
      .in("code", ["employee", "manager", "admin"]),
    supabase
      .from("permissions")
      .select("id,module_key,action_key")
      .is("deleted_at", null),
  ]);
  if (rolesError) throw rolesError;
  if (permissionsError) throw permissionsError;
  const rows: Array<{
    role_id: string;
    permission_id: string;
    allowed: boolean;
    data_scope: string;
  }> = [];
  for (const roleRow of roles ?? []) {
    const role = String(roleRow.code) as "employee" | "manager" | "admin";
    for (const permission of permissions ?? []) {
      const module = (Object.keys(MODULE_TO_DB) as PermissionModule[]).find(
        (key) => MODULE_TO_DB[key] === permission.module_key,
      );
      if (!module) continue;
      const action = String(
        permission.action_key,
      ) as keyof SystemSettings["rolePermissions"][typeof role][typeof module];
      if (!(action in settings.rolePermissions[role][module])) continue;
      rows.push({
        role_id: String(roleRow.id),
        permission_id: String(permission.id),
        allowed: Boolean(settings.rolePermissions[role][module][action]),
        data_scope: scopeToDb(settings.dataScopes[role]),
      });
    }
  }
  if (rows.length) {
    const { error } = await supabase
      .from("role_permissions")
      .upsert(rows, { onConflict: "role_id,permission_id" });
    if (error) throw error;
  }
}

async function syncUnits(units: UnitDefinition[]) {
  if (!supabaseConfigured || !supabase) return;
  const existing = await loadDbUnits();
  const keepIds = new Set<string>();
  for (const unit of units) {
    const payload = {
      name: unit.name.trim(),
      unit_type: unit.dimension,
      is_active: unit.active,
      sort_order: unit.sortOrder,
    };
    if (!payload.name) continue;
    if (isUuid(unit.id)) {
      keepIds.add(unit.id);
      const { error } = await supabase
        .from("units")
        .update(payload)
        .eq("id", unit.id);
      if (error) throw error;
    } else {
      const codeBase = unit.id.replace(/[^a-zA-Z0-9_]+/g, "_").toLowerCase();
      const code =
        codeBase && !codeBase.startsWith("unit_")
          ? codeBase
          : `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const { data, error } = await supabase
        .from("units")
        .insert({ ...payload, code, symbol: unit.name, is_system: false })
        .select("id")
        .single();
      if (error) throw error;
      keepIds.add(String(data.id));
    }
  }
  for (const row of existing) {
    if (!keepIds.has(row.id)) {
      const { error } = await supabase.from("units").delete().eq("id", row.id);
      if (error)
        throw new Error(`單位「${row.name}」無法永久刪除：${error.message}`);
    }
  }
}

async function syncVariableCategories(settings: SystemSettings) {
  if (!supabaseConfigured || !supabase) return;
  const { data: existing, error } = await supabase
    .from("variable_cost_categories")
    .select("id,code,is_active")
    .is("deleted_at", null);
  if (error) throw error;
  const keepIds = new Set<string>();
  let sort = 10;
  for (const item of settings.variableCostCategories) {
    if (!item.name.trim()) continue;
    if (isUuid(item.id)) {
      keepIds.add(item.id);
      const { error: updateError } = await supabase
        .from("variable_cost_categories")
        .update({
          name: item.name.trim(),
          is_active: item.active,
          sort_order: sort,
        })
        .eq("id", item.id);
      if (updateError) throw updateError;
    } else {
      const codeBase = item.id.replace(/[^a-zA-Z0-9_]+/g, "_").toLowerCase();
      const code =
        codeBase && !codeBase.startsWith("vc_")
          ? codeBase
          : `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const { data, error: insertError } = await supabase
        .from("variable_cost_categories")
        .insert({
          code,
          name: item.name.trim(),
          is_active: item.active,
          is_system: false,
          sort_order: sort,
        })
        .select("id")
        .single();
      if (insertError) throw insertError;
      keepIds.add(String(data.id));
    }
    sort += 10;
  }
  for (const row of existing ?? []) {
    if (!keepIds.has(String(row.id))) {
      const { error: deleteError } = await supabase
        .from("variable_cost_categories")
        .delete()
        .eq("id", row.id);
      if (deleteError)
        throw new Error(`變動成本分類無法永久刪除：${deleteError.message}`);
    }
  }
}

async function syncPurchaseCategories(settings: SystemSettings) {
  if (!supabaseConfigured || !supabase) return;
  const { data: existing, error } = await supabase
    .from("purchase_categories")
    .select("id,code")
    .is("deleted_at", null);
  if (error) throw error;
  const keep = new Set<string>();
  let sort = 10;
  for (const item of settings.purchaseCategoryDefinitions) {
    if (!item.name.trim()) continue;
    keep.add(item.id);
    const found = (existing ?? []).find((row) => String(row.code) === item.id);
    if (found) {
      const { error: updateError } = await supabase
        .from("purchase_categories")
        .update({
          name: item.name.trim(),
          is_active: item.active,
          counts_as_food_cost: settings.foodCostCategories.includes(item.id),
          sort_order: sort,
        })
        .eq("id", found.id);
      if (updateError) throw updateError;
    } else {
      const { error: insertError } = await supabase
        .from("purchase_categories")
        .insert({
          code: item.id,
          name: item.name.trim(),
          is_active: item.active,
          counts_as_food_cost: settings.foodCostCategories.includes(item.id),
          is_system: false,
          sort_order: sort,
        });
      if (insertError) throw insertError;
    }
    sort += 10;
  }
  for (const row of existing ?? [])
    if (!keep.has(String(row.code))) {
      const { error: deleteError } = await supabase
        .from("purchase_categories")
        .delete()
        .eq("id", row.id);
      if (deleteError)
        throw new Error(`進貨分類無法永久刪除：${deleteError.message}`);
    }
}

export async function saveSettings(
  settings: SystemSettings,
  syncAdminData = true,
): Promise<SystemSettings> {
  const normalized = {
    ...settings,
    unitDefinitions: mergeUnitDefinitions(settings.unitDefinitions),
  };
  if (supabaseConfigured && supabase) {
    const payload = {
      setting_key: "system",
      setting_group: "system",
      name: "整合管理設定",
      value: normalized,
      is_system: true,
      is_editable: true,
      is_public: false,
      updated_at: new Date().toISOString(),
    };
    const { error } = syncAdminData
      ? await supabase
          .from("app_settings")
          .upsert(payload, { onConflict: "setting_key" })
      : await supabase
          .from("app_settings")
          .update({ value: normalized, updated_at: payload.updated_at })
          .eq("setting_key", "system");
    if (error) throw error;
    if (syncAdminData)
      await Promise.all([
        syncUnits(normalized.unitDefinitions),
        syncVariableCategories(normalized),
        syncPurchaseCategories(normalized),
        syncRolePermissions(normalized),
      ]);
    return getSettings();
  }
  writeJSON(SETTINGS_KEY, normalized, EVENT);
  return normalized;
}

export async function getStores(includeInactive = false): Promise<Store[]> {
  if (supabaseConfigured && supabase) {
    const { data: rpcData, error: rpcError } = await supabase.rpc(
      "load_accessible_stores",
      { p_include_inactive: includeInactive },
    );
    if (!rpcError && Array.isArray(rpcData)) {
      return rpcData.map((row: Record<string, unknown>) => ({
        id: String(row.id),
        code: String(row.code),
        name: String(row.name),
        active: Boolean(row.is_active),
      }));
    }
    let query = supabase
      .from("stores")
      .select("id,code,name,is_active")
      .is("deleted_at", null)
      .order("sort_order")
      .order("code");
    if (!includeInactive) query = query.eq("is_active", true);
    const { data, error } = await query;
    if (error) throw rpcError ?? error;
    return (data ?? []).map((row) => ({
      id: String(row.id),
      code: String(row.code),
      name: String(row.name),
      active: Boolean(row.is_active),
    }));
  }
  const stores = readJSON<Store[]>(STORES_KEY, DEFAULT_STORES);
  return includeInactive ? stores : stores.filter((s) => s.active);
}

export async function saveStore(input: Store): Promise<Store> {
  const next = { ...input, code: input.code.trim(), name: input.name.trim() };
  if (!next.code || !next.name) throw new Error("門市代碼與名稱不可空白");
  if (supabaseConfigured && supabase) {
    const payload = {
      code: next.code,
      name: next.name,
      is_active: next.active,
    };
    const result = isUuid(next.id)
      ? await supabase
          .from("stores")
          .update(payload)
          .eq("id", next.id)
          .select("id,code,name,is_active")
          .single()
      : await supabase
          .from("stores")
          .insert(payload)
          .select("id,code,name,is_active")
          .single();
    if (result.error) throw result.error;
    return {
      id: String(result.data.id),
      code: String(result.data.code),
      name: String(result.data.name),
      active: Boolean(result.data.is_active),
    };
  }
  const stores = readJSON<Store[]>(STORES_KEY, DEFAULT_STORES),
    i = stores.findIndex((s) => s.id === next.id);
  const local = { ...next, id: next.id || createId("store") };
  if (i >= 0) stores[i] = local;
  else stores.push(local);
  writeJSON(STORES_KEY, stores, EVENT);
  return local;
}

export async function getProducts(includeInactive = false): Promise<Product[]> {
  if (supabaseConfigured && supabase) {
    const [units, conversionsResult] = await Promise.all([
      loadDbUnits(),
      supabase
        .from("product_unit_conversions")
        .select("product_id,unit_id,quantity_in_base_unit,is_default,is_active")
        .is("deleted_at", null)
        .eq("is_active", true)
        .order("sort_order"),
    ]);
    if (conversionsResult.error) throw conversionsResult.error;
    const unitMap = new Map(units.map((u) => [u.id, u]));
    let query = supabase
      .from("products")
      .select(
        "id,code,name,category,packaging_spec,units_per_box,units_per_pack,units_per_portion,base_unit_id,reference_cost,is_active",
      )
      .is("deleted_at", null)
      .order("sort_order")
      .order("code");
    if (!includeInactive) query = query.eq("is_active", true);
    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []).map((row) => {
      const productId = String(row.id);
      const baseUnitId = row.base_unit_id
        ? String(row.base_unit_id)
        : undefined;
      const baseUnit = baseUnitId ? unitMap.get(baseUnitId) : undefined;
      const convs = (conversionsResult.data ?? [])
        .filter((c) => String(c.product_id) === productId)
        .map((c) => ({
          unitId: String(c.unit_id),
          factorToCostUnit: Number(c.quantity_in_base_unit),
          active: Boolean(c.is_active),
        }));
      const defaultConv = (conversionsResult.data ?? []).find(
        (c) => String(c.product_id) === productId && Boolean(c.is_default),
      );
      return normalizeProduct({
        id: productId,
        code: String(row.code),
        name: String(row.name),
        category: row.category as ProductCategory,
        packagingSpec: String(row.packaging_spec ?? ""),
        unitsPerBox: n(row.units_per_box),
        unitsPerPack: n(row.units_per_pack),
        unitsPerServing: n(row.units_per_portion),
        referenceCost: Number(row.reference_cost ?? 0),
        unit: baseUnit?.name ?? "份",
        active: Boolean(row.is_active),
        costUnitId: baseUnitId,
        defaultPurchaseUnitId: defaultConv
          ? String(defaultConv.unit_id)
          : undefined,
        unitConversions: convs,
      });
    });
  }
  const savedV4 = readJSON<
    Array<Partial<Product> & { id: string; name: string }>
  >(PRODUCTS_KEY, []);
  const savedLegacy = readJSON<
    Array<Partial<Product> & { id: string; name: string }>
  >("sixstar_operations_products_v3", []);
  const saved = savedV4.length ? savedV4 : savedLegacy;
  const products = saved.map(normalizeProduct);
  const byCode = new Set(products.map((p) => p.code));
  const merged = [...products];
  for (const product of DEFAULT_PRODUCTS)
    if (!byCode.has(product.code)) merged.push(product);
  const sorted = merged.sort((a, b) => a.code.localeCompare(b.code, "zh-TW"));
  return includeInactive ? sorted : sorted.filter((p) => p.active);
}

async function resolveUnitId(product: Product): Promise<string | null> {
  if (!supabaseConfigured || !supabase) return product.costUnitId ?? null;
  const { data, error } = await supabase
    .from("units")
    .select("id,name,code")
    .is("deleted_at", null)
    .eq("is_active", true);
  if (error) throw error;
  return selectCostUnitId(product, data ?? []);
}

async function syncProductUnitConversions(
  productId: string,
  product: Product,
  baseUnitId: string,
  previousBaseUnitId?: string,
): Promise<void> {
  if (!supabaseConfigured || !supabase) return;
  const { data: units, error } = await supabase
    .from("units")
    .select("id,code,name")
    .is("deleted_at", null)
    .in("code", ["box", "pack"]);
  if (error) throw error;
  const box = units?.find((unit) => unit.code === "box" || unit.name === "箱");
  const pack = units?.find(
    (unit) => unit.code === "pack" || unit.name === "包",
  );
  const unitsPerBox = n(product.unitsPerBox) ?? 0;
  const unitsPerPack = n(product.unitsPerPack) ?? 0;
  const { packFactor, boxFactor } = calculatePackagingFactors({
    unitsPerBox,
    unitsPerPack,
    unitsPerServing: n(product.unitsPerServing) ?? 0,
    baseIsBox: Boolean(box && String(box.id) === baseUnitId),
    baseIsPack: Boolean(pack && String(pack.id) === baseUnitId),
  });
  const rows = [
    {
      product_id: productId,
      unit_id: baseUnitId,
      quantity_in_base_unit: 1,
      is_default: !box || String(box.id) === baseUnitId || boxFactor <= 0,
      is_active: true,
      deleted_at: null,
      sort_order: 30,
    },
  ];
  if (pack && String(pack.id) !== baseUnitId && packFactor > 0)
    rows.push({
      product_id: productId,
      unit_id: String(pack.id),
      quantity_in_base_unit: packFactor,
      is_default: false,
      is_active: true,
      deleted_at: null,
      sort_order: 20,
    });
  if (box && String(box.id) !== baseUnitId && boxFactor > 0)
    rows.push({
      product_id: productId,
      unit_id: String(box.id),
      quantity_in_base_unit: boxFactor,
      is_default: true,
      is_active: true,
      deleted_at: null,
      sort_order: 10,
    });
  const { error: conversionError } = await supabase
    .from("product_unit_conversions")
    .upsert(rows, { onConflict: "product_id,unit_id" });
  if (conversionError) throw conversionError;
  const desiredIds = rows.map((row) => row.unit_id);
  const { data: existing, error: readError } = await supabase
    .from("product_unit_conversions")
    .select("unit_id")
    .eq("product_id", productId)
    .is("deleted_at", null)
    .eq("is_active", true);
  if (readError) throw readError;
  const managedIds = new Set([baseUnitId, previousBaseUnitId, box?.id, pack?.id].filter(Boolean).map(String));
  const baseChanged = Boolean(previousBaseUnitId && previousBaseUnitId !== baseUnitId);
  const staleIds = (existing ?? []).map((row) => String(row.unit_id)).filter((id) => (baseChanged || managedIds.has(id)) && !desiredIds.includes(id));
  if (staleIds.length) {
    const { error: staleError } = await supabase.from("product_unit_conversions")
      .update({ is_active: false, is_default: false })
      .eq("product_id", productId).in("unit_id", staleIds);
    if (staleError) throw staleError;
  }
}

export async function saveProduct(input: Product): Promise<Product> {
  const next = normalizeProduct({
    ...input,
    code: input.code.trim(),
    name: input.name.trim(),
  });
  if (!next.code || !next.name || !next.unit)
    throw new Error("品項代碼、名稱與單位不可空白");
  if (next.referenceCost < 0) throw new Error("參考成本不可小於 0");
  for (const value of [
    next.unitsPerBox,
    next.unitsPerPack,
    next.unitsPerServing,
  ])
    if (value != null && value < 0) throw new Error("換算數值不可小於 0");
  if (supabaseConfigured && supabase) {
    const baseUnitId = await resolveUnitId(next);
    if (!baseUnitId) throw new Error(`找不到基礎單位「${next.unit}」`);
    let previousBaseUnitId: string | undefined;
    if (isUuid(next.id)) {
      const { data: previous, error: previousError } = await supabase.from("products")
        .select("base_unit_id").eq("id", next.id).single();
      if (previousError) throw previousError;
      previousBaseUnitId = previous?.base_unit_id ? String(previous.base_unit_id) : undefined;
    }
    const payload = {
      code: next.code,
      name: next.name,
      category: next.category,
      packaging_spec: next.packagingSpec || null,
      units_per_box: next.unitsPerBox ?? null,
      units_per_pack: next.unitsPerPack ?? null,
      units_per_portion: next.unitsPerServing ?? null,
      base_unit_id: baseUnitId,
      reference_cost: next.referenceCost,
      is_active: next.active,
    };
    const result = isUuid(next.id)
      ? await supabase
          .from("products")
          .update(payload)
          .eq("id", next.id)
          .select("id")
          .single()
      : await supabase.from("products").insert(payload).select("id").single();
    if (result.error) throw result.error;
    await syncProductUnitConversions(String(result.data.id), next, baseUnitId, previousBaseUnitId);
    const list = await getProducts(true);
    const saved = list.find((p) => p.id === String(result.data.id));
    if (!saved) throw new Error("品項已儲存，但無法重新載入");
    return saved;
  }
  const products = (await getProducts(true)).filter((p) => p.id !== next.id);
  products.push(next);
  writeJSON(PRODUCTS_KEY, products, EVENT);
  return next;
}

export async function deleteStore(
  id: string,
): Promise<"deleted" | "deactivated"> {
  if (supabaseConfigured && supabase) {
    const { error } = await supabase.from("stores").delete().eq("id", id);
    if (error) throw new Error(`門市無法永久刪除：${error.message}`);
    return "deleted";
  }
  const stores = readJSON<Store[]>(STORES_KEY, DEFAULT_STORES);
  const next = stores.filter((s) => s.id !== id);
  writeJSON(STORES_KEY, next, EVENT);
  return "deleted";
}

export async function deleteProduct(
  id: string,
): Promise<"deleted" | "deactivated"> {
  if (supabaseConfigured && supabase) {
    const { error } = await supabase.from("products").delete().eq("id", id);
    if (error) throw new Error(`品項無法永久刪除：${error.message}`);
    return "deleted";
  }
  const products = (await getProducts(true)).filter((p) => p.id !== id);
  writeJSON(PRODUCTS_KEY, products, EVENT);
  return "deleted";
}

export function newProduct(): Product {
  return {
    id: createId("product"),
    code: "",
    name: "",
    category: "main",
    packagingSpec: "",
    unit: "份",
    referenceCost: 0,
    active: true,
  };
}
export function getUnitLabel(unitId: string, settings: SystemSettings): string {
  return settings.unitDefinitions.find((u) => u.id === unitId)?.name ?? unitId;
}

export function getProductPurchaseUnits(
  product: Product,
  settings: SystemSettings,
): ProductPurchaseUnit[] {
  if (product.unitConversions?.length) {
    return product.unitConversions
      .filter((c) => c.active)
      .map((c) => ({
        unitId: c.unitId,
        label: getUnitLabel(c.unitId, settings),
        factorToCostUnit: c.factorToCostUnit,
        isDefault: c.unitId === product.defaultPurchaseUnitId,
      }))
      .sort(
        (a, b) =>
          Number(Boolean(b.isDefault)) - Number(Boolean(a.isDefault)) ||
          a.label.localeCompare(b.label, "zh-TW"),
      );
  }
  const result: ProductPurchaseUnit[] = [];
  const byName = (name: string) =>
    settings.unitDefinitions.find((u) => u.name === name || u.id === name);
  const base = byName(product.unit);
  if (base)
    result.push({ unitId: base.id, label: base.name, factorToCostUnit: 1 });
  const box = settings.unitDefinitions.find(
    (u) => u.name === "箱" || u.id === "box",
  );
  const pack = settings.unitDefinitions.find(
    (u) => u.name === "包" || u.id === "pack",
  );
  const unitsPerBox = n(product.unitsPerBox) ?? 0,
    unitsPerPack = n(product.unitsPerPack) ?? 0,
    portion = n(product.unitsPerServing) ?? 0;
  if (portion > 0) {
    if (pack && unitsPerPack > 0)
      result.push({
        unitId: pack.id,
        label: pack.name,
        factorToCostUnit: unitsPerPack / portion,
      });
    if (box && unitsPerBox > 0 && unitsPerPack > 0)
      result.push({
        unitId: box.id,
        label: box.name,
        factorToCostUnit: (unitsPerBox * unitsPerPack) / portion,
      });
  } else {
    if (pack && unitsPerPack > 0)
      result.push({
        unitId: pack.id,
        label: pack.name,
        factorToCostUnit: unitsPerPack,
      });
    if (box && unitsPerBox > 0 && unitsPerPack > 0)
      result.push({
        unitId: box.id,
        label: box.name,
        factorToCostUnit: unitsPerBox * unitsPerPack,
      });
  }
  return result.filter(
    (v, i, a) => a.findIndex((x) => x.unitId === v.unitId) === i,
  );
}

export function defaultProductPurchaseUnitId(
  product: Product,
  settings: SystemSettings,
): string {
  const units = getProductPurchaseUnits(product, settings);
  return (
    product.defaultPurchaseUnitId ??
    units.find((u) => u.label === "箱")?.unitId ??
    units[0]?.unitId ??
    product.costUnitId ??
    ""
  );
}

export function subscribeSettings(callback: () => void): () => void {
  if (supabaseConfigured && supabase) {
    const client = supabase;
    const channelName = `settings-watch-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const channel = client
      .channel(channelName)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "app_settings" },
        callback,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "stores" },
        callback,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "products" },
        callback,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "units" },
        callback,
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }
  const a = subscribeStorage(SETTINGS_KEY, EVENT, callback),
    b = subscribeStorage(STORES_KEY, EVENT, callback),
    c = subscribeStorage(PRODUCTS_KEY, EVENT, callback);
  return () => {
    a();
    b();
    c();
  };
}
