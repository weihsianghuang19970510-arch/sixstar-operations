export type ID = string
export type ISODate = string
export type ISODateTime = string

export type UserRole = "super_admin" | "admin" | "manager" | "employee"
export const USER_ROLE_LABELS: Record<UserRole, string> = {
  super_admin: "超級管理員",
  admin: "管理員",
  manager: "店長",
  employee: "員工",
}

export interface Store {
  id: ID
  code: string
  name: string
  active: boolean
  storeType?: "retail" | "factory"
}

export const DEFAULT_STORES: Store[] = [
  { id: "S001", code: "S001", name: "南投集賢店", active: true },
  { id: "S002", code: "S002", name: "南投草屯店", active: true },
  { id: "S003", code: "S003", name: "南投平山團膳", active: true },
  { id: "S004", code: "S004", name: "台中大業店", active: true },
  { id: "S005", code: "S005", name: "中科台積電 A", active: true },
  { id: "S006", code: "S006", name: "中科台積電 B", active: true },
  { id: "S007", code: "S007", name: "台中后里美光", active: true },
  { id: "S008", code: "S008", name: "竹科台積一店", active: true },
]

export interface BusinessRecord {
  id: ID
  businessDate: ISODate
  storeId: ID
  /** 相容舊資料；現在由各收入管道自動加總，不再人工輸入。 */
  revenue: number
  revenueMode?: "retail" | "factory"
  cashAmount: number
  electronicPaymentAmount: number
  deliveryPlatformAmount: number
  employeeMealCardAmount: number
  monthlyCustomerAmount: number
  pendingSettlementAmount: number
  note: string
  createdAt: ISODateTime
  updatedAt: ISODateTime
}

export interface BusinessRecordForm {
  businessDate: ISODate
  storeId: ID
  cashAmount: string
  electronicPaymentAmount: string
  deliveryPlatformAmount: string
  employeeMealCardAmount: string
  monthlyCustomerAmount: string
  pendingSettlementAmount: string
  note: string
}

export type PurchaseCategory = string
export const PURCHASE_CATEGORY_LABELS: Record<string, string> = {
  packaging: "包材",
  company: "公司",
  vegetable: "菜商",
  frozen: "冷凍",
  dry_food: "乾貨",
  rice: "米",
  eggs: "蛋廠",
  seasoning: "調味料",
  cooking_oil: "食用油",
  general_goods: "百貨",
  cleaning: "清潔用品",
  hardware: "五金耗材",
  other: "其他",
}
export type PurchaseCostBucket = "food" | "packaging" | "other"
export interface PurchaseCategoryDefinition {
  isPackaging?: boolean
  legacyBucket?: PurchaseCostBucket
  id: string
  name: string
  active: boolean
}
export const DEFAULT_PURCHASE_CATEGORY_DEFINITIONS: PurchaseCategoryDefinition[] = Object.entries(
  PURCHASE_CATEGORY_LABELS,
).map(([id, name]) => ({ id, name, active: true, isPackaging: id === "packaging" }))

export type UnitDimension = "package" | "count" | "weight" | "volume" | "length" | "custom"
export const UNIT_DIMENSION_LABELS: Record<UnitDimension, string> = {
  package: "包裝",
  count: "件數",
  weight: "重量",
  volume: "容量",
  length: "長度",
  custom: "自訂",
}

export interface UnitDefinition {
  id: string
  name: string
  dimension: UnitDimension
  active: boolean
  sortOrder: number
}

export const DEFAULT_UNIT_DEFINITIONS: UnitDefinition[] = [
  // 包裝 / 採購常用單位
  { id: "box", name: "箱", dimension: "package", active: true, sortOrder: 10 },
  { id: "case", name: "件", dimension: "package", active: true, sortOrder: 20 },
  { id: "pack", name: "包", dimension: "package", active: true, sortOrder: 30 },
  { id: "bag", name: "袋", dimension: "package", active: true, sortOrder: 40 },
  { id: "sack", name: "大袋", dimension: "package", active: true, sortOrder: 50 },
  { id: "carton", name: "盒", dimension: "package", active: true, sortOrder: 60 },
  { id: "tray", name: "盤", dimension: "package", active: true, sortOrder: 70 },
  { id: "bottle", name: "瓶", dimension: "package", active: true, sortOrder: 80 },
  { id: "can", name: "罐", dimension: "package", active: true, sortOrder: 90 },
  { id: "jar", name: "罐裝", dimension: "package", active: true, sortOrder: 100 },
  { id: "bucket", name: "桶", dimension: "package", active: true, sortOrder: 110 },
  { id: "drum", name: "大桶", dimension: "package", active: true, sortOrder: 120 },
  { id: "tube", name: "管", dimension: "package", active: true, sortOrder: 130 },
  { id: "roll", name: "捲", dimension: "package", active: true, sortOrder: 140 },
  { id: "reel", name: "卷軸", dimension: "package", active: true, sortOrder: 150 },
  { id: "bundle", name: "綑", dimension: "package", active: true, sortOrder: 160 },
  { id: "pallet", name: "棧板", dimension: "package", active: true, sortOrder: 170 },
  { id: "basket", name: "籃", dimension: "package", active: true, sortOrder: 180 },
  { id: "crate", name: "筐", dimension: "package", active: true, sortOrder: 190 },

  // 件數 / 餐飲 / 文具 / 五金常用單位
  { id: "piece", name: "個", dimension: "count", active: true, sortOrder: 210 },
  { id: "pcs", name: "件數", dimension: "count", active: true, sortOrder: 220 },
  { id: "serving", name: "份", dimension: "count", active: true, sortOrder: 230 },
  { id: "slice", name: "片", dimension: "count", active: true, sortOrder: 240 },
  { id: "stick", name: "支", dimension: "count", active: true, sortOrder: 250 },
  { id: "strip", name: "條", dimension: "count", active: true, sortOrder: 260 },
  { id: "ball", name: "顆", dimension: "count", active: true, sortOrder: 270 },
  { id: "grain", name: "粒", dimension: "count", active: true, sortOrder: 280 },
  { id: "block", name: "塊", dimension: "count", active: true, sortOrder: 290 },
  { id: "sheet", name: "張", dimension: "count", active: true, sortOrder: 300 },
  { id: "book", name: "本", dimension: "count", active: true, sortOrder: 310 },
  { id: "set", name: "組", dimension: "count", active: true, sortOrder: 320 },
  { id: "kit", name: "套", dimension: "count", active: true, sortOrder: 330 },
  { id: "pair", name: "對", dimension: "count", active: true, sortOrder: 340 },
  { id: "pair_tw", name: "雙", dimension: "count", active: true, sortOrder: 350 },
  { id: "cup", name: "杯", dimension: "count", active: true, sortOrder: 360 },
  { id: "plate", name: "盤份", dimension: "count", active: true, sortOrder: 370 },
  { id: "bowl", name: "碗", dimension: "count", active: true, sortOrder: 380 },
  { id: "bunch", name: "把", dimension: "count", active: true, sortOrder: 390 },
  { id: "cluster", name: "束", dimension: "count", active: true, sortOrder: 400 },
  { id: "string", name: "串", dimension: "count", active: true, sortOrder: 410 },
  { id: "machine", name: "台", dimension: "count", active: true, sortOrder: 420 },
  { id: "batch", name: "批", dimension: "count", active: true, sortOrder: 430 },

  // 重量
  { id: "tonne", name: "公噸", dimension: "weight", active: true, sortOrder: 500 },
  { id: "kg", name: "公斤", dimension: "weight", active: true, sortOrder: 510 },
  { id: "g", name: "公克", dimension: "weight", active: true, sortOrder: 520 },
  { id: "mg", name: "毫克", dimension: "weight", active: true, sortOrder: 530 },
  { id: "jin", name: "台斤", dimension: "weight", active: true, sortOrder: 540 },
  { id: "liang", name: "台兩", dimension: "weight", active: true, sortOrder: 550 },
  { id: "lb", name: "磅", dimension: "weight", active: true, sortOrder: 560 },
  { id: "oz", name: "盎司", dimension: "weight", active: true, sortOrder: 570 },

  // 容量
  { id: "l", name: "公升", dimension: "volume", active: true, sortOrder: 600 },
  { id: "ml", name: "毫升", dimension: "volume", active: true, sortOrder: 610 },
  { id: "cc", name: "c.c.", dimension: "volume", active: true, sortOrder: 620 },
  { id: "gallon", name: "加侖", dimension: "volume", active: true, sortOrder: 630 },

  // 五金 / 耗材可能會用到的長度單位
  { id: "m", name: "公尺", dimension: "length", active: true, sortOrder: 700 },
  { id: "cm", name: "公分", dimension: "length", active: true, sortOrder: 710 },
  { id: "mm", name: "毫米", dimension: "length", active: true, sortOrder: 720 },
  { id: "ft", name: "英尺", dimension: "length", active: true, sortOrder: 730 },
  { id: "inch", name: "英吋", dimension: "length", active: true, sortOrder: 740 },
]

export type QKind = "食材" | "餐點包材" | "飲品" | "飲品包材" | "營運用品" | "保留" | "停用"
export interface PurchaseRecord {
  qCode?: string
  qKind?: QKind
  qCategory?: string
  qDetail?: string
  qUnitPrice?: number
  receiptId?: string
  id: ID
  purchaseDate: ISODate
  storeId: ID
  category: PurchaseCategory
  costBucket?: PurchaseCostBucket
  supplierId?: string
  supplierName: string
  amount: number
  productId?: ID
  productCode?: string
  productName?: string
  quantity?: number
  /** 進貨當下選擇的單位顯示名稱，例如 箱 / 包 / 支。 */
  unit?: string
  /** 進貨當下選擇的單位 ID。 */
  purchaseUnitId?: string
  /** 成本基礎單位名稱，僅做歷史快照，不在進貨表單顯示單位成本。 */
  costUnit?: string
  costUnitId?: string
  /** 歷史成本快照；保留計算正確性，不在公司進貨畫面顯示。 */
  unitCost?: number
  conversionFactor?: number
  convertedQuantity?: number
  calculatedAmount?: number
  note: string
  createdAt: ISODateTime
  updatedAt: ISODateTime
}

export interface Supplier {
  id: ID
  name: string
  categories: PurchaseCategory[]
  active: boolean
}

export type ProductCategory = "main" | "side" | "ingredient" | "packaging" | "other"
export const PRODUCT_CATEGORY_LABELS: Record<ProductCategory, string> = {
  main: "主餐",
  side: "配菜",
  ingredient: "食材",
  packaging: "包材",
  other: "其他",
}

/**
 * 公司進貨 / 報廢共用的品牌成本資料。
 * 欄位刻意維持精簡，讓超級管理員可直接維護。
 *
 * 換算規則：
 * - 一般件數型：1 箱 = 單位/箱 × 單位/包 × 基礎單位。
 * - 重量/容量轉份型（單位通常為「份」且單位/份 > 0）：
 *   1 包 = 單位/包 ÷ 單位/份 份；1 箱再乘上單位/箱。
 */
export interface Product {
  id: ID
  code: string
  name: string
  category: ProductCategory
  receiptKeywords?: string
  packagingSpec: string
  /** 第一層包裝倍率；目前品牌資料多數代表每箱有幾包。 */
  unitsPerBox?: number
  /** 第二層倍率；件數型代表每包幾支/片，轉份型代表每包幾 g/ml。 */
  unitsPerPack?: number
  /** 每份使用量；例如 120g/份。沒有轉份需求可留空。 */
  unitsPerServing?: number
  /** 參考成本所對應的基礎單位，例如 支 / 片 / 份。 */
  unit: string
  referenceCost: number
  /** 每售出一餐扣除的庫存基礎單位數；空值代表尚未設定，不自動扣庫。 */
  stockDeductionPerMeal?: number | null
  active: boolean

  /** 舊版本欄位僅用於資料遷移；新介面不再顯示或維護。 */
  calculationMode?: "piece" | "weight_to_portion" | "volume_to_portion" | "direct"
  packagesPerCase?: number
  unitsPerPackage?: number
  gramsPerPackage?: number
  gramsPerPortion?: number
  defaultPurchaseUnitId?: string
  costUnitId?: string
  unitConversions?: Array<{ unitId: string; factorToCostUnit: number; active: boolean }>
  costConfirmed?: boolean
}

export interface WasteRecord {
  id: ID
  wasteDate: ISODate
  storeId: ID
  productId: ID
  productCode?: string
  productName: string
  quantity: number
  unit: string
  unitCost: number
  totalCost: number
  reason?: string
  note: string
  createdAt: ISODateTime
  updatedAt: ISODateTime
}

export interface FixedCostRecord {
  id: ID
  month: string
  storeId: ID
  rent: number
  water: number
  electricity: number
  gas: number
  internet: number
  telephone: number
  other: number
  otherDescription: string
  note: string
  createdAt: ISODateTime
  updatedAt: ISODateTime
}

export interface VariableCostCategory {
  id: string
  name: string
  active: boolean
}

export const DEFAULT_VARIABLE_COST_CATEGORIES: VariableCostCategory[] = [
  { id: "stationery", name: "文具", active: true },
  { id: "hardware", name: "五金", active: true },
  { id: "consumables", name: "耗材", active: true },
  { id: "repair", name: "維修", active: true },
  { id: "transport", name: "交通", active: true },
  { id: "other", name: "其他", active: true },
]

export interface VariableCostRecord {
  id: ID
  costDate: ISODate
  storeId: ID
  categoryId: string
  description: string
  amount: number
  note: string
  createdAt: ISODateTime
  updatedAt: ISODateTime
}

export type EmployeeType = "full_time" | "part_time"
export const EMPLOYEE_TYPE_LABELS: Record<EmployeeType, string> = {
  full_time: "正職",
  part_time: "工讀",
}
export type EmployeePosition = "staff" | "manager" | "admin"
export const EMPLOYEE_POSITION_LABELS: Record<EmployeePosition, string> = {
  staff: "店員",
  manager: "店長",
  admin: "管理員",
}
export type EmployeeStatus = "active" | "inactive"
export const EMPLOYEE_STATUS_LABELS: Record<EmployeeStatus, string> = {
  active: "在職",
  inactive: "離職",
}

export interface Employee {
  id: ID
  name: string
  employeeType: EmployeeType
  position: EmployeePosition
  status: EmployeeStatus
  primaryStoreId?: ID
  supportStoreIds: ID[]
  monthlySalary?: number
  hourlyRate?: number
  costMultiplierOverride?: number
  email?: string
  createdAt: ISODateTime
  updatedAt: ISODateTime
}

export interface ScheduleRecord {
  id: ID
  scheduleDate: ISODate
  storeId: ID
  employeeId: ID
  shiftName: string
  startTime: string
  endTime: string
  isLeave: boolean
  leaveType?: string
  note: string
  createdAt: ISODateTime
  updatedAt: ISODateTime
}

export type WasteRatioBasis = "food_cost" | "revenue"
export type KpiId =
  | "revenue"
  | "foodCost"
  | "packagingCost"
  | "laborCost"
  | "fixedCost"
  | "variableCost"
  | "otherPurchases"
  | "totalExpenses"
  | "profit"
  | "wasteAmount"
  | "wasteQuantity"

export interface AlertThresholds {
  revenueDropPercent: number
  laborRateWarning: number
  foodCostRateWarning: number
  variableCostRateWarning: number
  wasteRateWarning: number
  profitRateWarning: number
}

export interface LaborSettings {
  defaultMonthlySalary: number
  defaultHourlyRate: number
  fullTimeMultiplier: number
  partTimeMultiplier: number
  roleMultipliers: Record<EmployeePosition, number | null>
}

export type PermissionAction = "view" | "create" | "update" | "delete" | "export"
export type PermissionModule =
  | "dashboard"
  | "business"
  | "attendance"
  | "purchases"
  | "waste"
  | "fixedCosts"
  | "variableCosts"
  | "people"
  | "schedule"
  | "settings"
  | "menu"
  | "accounts"

export type PermissionSet = Record<PermissionAction, boolean>
export type RolePermissionMatrix = Record<
  Exclude<UserRole, "super_admin">,
  Record<PermissionModule, PermissionSet>
>
export type DataScope = "own" | "store" | "authorized" | "all"

export interface MotionSettings {
  enabled: boolean
  preset: "minimal" | "standard" | "premium" | "custom"
  pageMs: number
  microMs: number
  dropdownMs: number
  modalMs: number
  formMs: number
  queryMs: number
  listAddMs: number
  listDeleteMs: number
  successMs: number
  errorMs: number
  kpiMs: number
  chartMs: number
  cardStaggerMs: number
  shimmerMs: number
  toastMs: number
  loginIntroMs: number
  greenFlowMs: number
  greenGlow: number
  greenTail: number
  greenSpacing: number
  replayCooldownMs: number
  viewportThreshold: number
  pageFade: boolean
  countUp: boolean
  chartMotion: boolean
  pressScale: boolean
  panelHover: boolean
  inputFocusLift: boolean
  successPulse: boolean
  errorShake: boolean
  replayOnView: boolean
  replayOnPageReturn: boolean
  replayOnDataChange: boolean
}

export type FontPreset = "premium" | "ios" | "modern" | "tech" | "compact" | "system" | "custom"
export interface TypographySettings {
  preset: FontPreset
  fontStack: string
  globalScale: number
  pageTitlePx: number
  sectionTitlePx: number
  bodyPx: number
  tablePx: number
  formPx: number
  buttonPx: number
  kpiPx: number
  trendKpiPx: number
  chartPx: number
  navPx: number
  loginTitlePx: number
  captionPx: number
  pageTitleWeight: number
  sectionTitleWeight: number
  bodyWeight: number
  buttonWeight: number
  kpiWeight: number
  letterSpacingEm: number
  numberLetterSpacingEm: number
}

export interface DashboardUiSettings {
  defaultPeriod: "today" | "week" | "month"
  showRevenueTrend: boolean
  showKpis: boolean
  showStoreRevenue: boolean
  showCostStructure: boolean
  showStoreOperating: boolean
  sectionOrder: Array<"trend" | "kpis" | "storeRevenue" | "costStructure" | "storeOperating">
}

export interface LoginUiSettings {
  title: string
  subtitle: string
  operationsLabel: string
}

export interface SystemSettings {
  appName: string
  companyName: string
  currency: "TWD"
  moneyDecimals: number
  percentDecimals: number
  labels: {
    dashboard: string
    business: string
    purchases: string
    waste: string
    fixedCosts: string
    variableCosts: string
    people: string
    schedule: string
    settings: string
  }
  foodCostCategories: PurchaseCategory[]
  purchaseCategoryDefinitions: PurchaseCategoryDefinition[]
  wasteRatioBasis: WasteRatioBasis
  variableCostCategories: VariableCostCategory[]
  unitDefinitions: UnitDefinition[]
  labor: LaborSettings
  thresholds: AlertThresholds
  dashboardKpis: KpiId[]
  motion: MotionSettings
  typography: TypographySettings
  dashboardUi: DashboardUiSettings
  loginUi: LoginUiSettings
  rolePermissions: RolePermissionMatrix
  dataScopes: Record<Exclude<UserRole, "super_admin">, DataScope>
  modules: {
    business: boolean
    purchases: boolean
    waste: boolean
    fixedCosts: boolean
    variableCosts: boolean
    people: boolean
    schedule: boolean
  }
}

export const DEFAULT_SETTINGS: SystemSettings = {
  appName: "六星便當｜營運管理",
  companyName: "六星便當",
  currency: "TWD",
  moneyDecimals: 0,
  percentDecimals: 1,
  labels: {
    dashboard: "總覽",
    business: "營業紀錄",
    purchases: "進貨",
    waste: "報廢",
    fixedCosts: "固定成本",
    variableCosts: "變動成本",
    people: "人員",
    schedule: "排班",
    settings: "設定",
  },
  foodCostCategories: ["company", "vegetable", "frozen", "dry_food", "rice", "eggs", "seasoning", "cooking_oil"],
  purchaseCategoryDefinitions: DEFAULT_PURCHASE_CATEGORY_DEFINITIONS,
  wasteRatioBasis: "food_cost",
  variableCostCategories: DEFAULT_VARIABLE_COST_CATEGORIES,
  unitDefinitions: DEFAULT_UNIT_DEFINITIONS,
  labor: {
    defaultMonthlySalary: 30000,
    defaultHourlyRate: 190,
    fullTimeMultiplier: 1.18,
    partTimeMultiplier: 1.12,
    roleMultipliers: { staff: null, manager: null, admin: null },
  },
  thresholds: {
    revenueDropPercent: 15,
    laborRateWarning: 30,
    foodCostRateWarning: 42,
    variableCostRateWarning: 8,
    wasteRateWarning: 3,
    profitRateWarning: 8,
  },
  dashboardKpis: [
    "revenue",
    "totalExpenses",
    "profit",
    "foodCost",
    "laborCost",
    "fixedCost",
    "variableCost",
    "wasteAmount",
  ],
  motion: {
    enabled: true,
    preset: "premium",
    pageMs: 220,
    microMs: 150,
    dropdownMs: 180,
    modalMs: 260,
    formMs: 260,
    queryMs: 300,
    listAddMs: 320,
    listDeleteMs: 240,
    successMs: 520,
    errorMs: 320,
    kpiMs: 420,
    chartMs: 560,
    cardStaggerMs: 60,
    shimmerMs: 1800,
    toastMs: 2200,
    loginIntroMs: 650,
    greenFlowMs: 3200,
    greenGlow: 0.9,
    greenTail: 0.055,
    greenSpacing: 0.5,
    replayCooldownMs: 320,
    viewportThreshold: 0.35,
    pageFade: true,
    countUp: true,
    chartMotion: true,
    pressScale: true,
    panelHover: true,
    inputFocusLift: true,
    successPulse: true,
    errorShake: true,
    replayOnView: true,
    replayOnPageReturn: true,
    replayOnDataChange: true,
  },
  typography: {
    preset: "premium",
    fontStack:
      'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif',
    globalScale: 1,
    pageTitlePx: 30,
    sectionTitlePx: 16,
    bodyPx: 14,
    tablePx: 13,
    formPx: 14,
    buttonPx: 14,
    kpiPx: 30,
    trendKpiPx: 48,
    chartPx: 11,
    navPx: 14,
    loginTitlePx: 26,
    captionPx: 11,
    pageTitleWeight: 600,
    sectionTitleWeight: 500,
    bodyWeight: 400,
    buttonWeight: 500,
    kpiWeight: 600,
    letterSpacingEm: 0,
    numberLetterSpacingEm: -0.015,
  },
  dashboardUi: {
    defaultPeriod: "month",
    showRevenueTrend: true,
    showKpis: true,
    showStoreRevenue: true,
    showCostStructure: true,
    showStoreOperating: true,
    sectionOrder: ["trend", "kpis", "storeRevenue", "costStructure", "storeOperating"],
  },
  loginUi: {
    title: "登入營運管理",
    subtitle: "使用公司 Email 與密碼登入。",
    operationsLabel: "OPERATIONS",
  },
  rolePermissions: {
    employee: {
      dashboard: { view: true, create: false, update: false, delete: false, export: false },
      business: { view: true, create: true, update: true, delete: false, export: false },
      attendance: { view: true, create: false, update: false, delete: false, export: false },
      purchases: { view: true, create: true, update: true, delete: false, export: false },
      waste: { view: true, create: true, update: true, delete: false, export: false },
      fixedCosts: { view: false, create: false, update: false, delete: false, export: false },
      variableCosts: { view: true, create: true, update: true, delete: false, export: false },
      people: { view: false, create: false, update: false, delete: false, export: false },
      schedule: { view: true, create: false, update: false, delete: false, export: false },
      settings: { view: false, create: false, update: false, delete: false, export: false },
      menu: { view: false, create: false, update: false, delete: false, export: false },
      accounts: { view: false, create: false, update: false, delete: false, export: false },
    },
    manager: {
      dashboard: { view: true, create: false, update: false, delete: false, export: true },
      business: { view: true, create: true, update: true, delete: false, export: true },
      attendance: { view: true, create: true, update: true, delete: true, export: true },
      purchases: { view: true, create: true, update: true, delete: false, export: true },
      waste: { view: true, create: true, update: true, delete: false, export: true },
      fixedCosts: { view: true, create: true, update: true, delete: false, export: true },
      variableCosts: { view: true, create: true, update: true, delete: false, export: true },
      people: { view: true, create: false, update: false, delete: false, export: false },
      schedule: { view: true, create: true, update: true, delete: false, export: true },
      settings: { view: false, create: false, update: false, delete: false, export: false },
      menu: { view: false, create: false, update: false, delete: false, export: false },
      accounts: { view: false, create: false, update: false, delete: false, export: false },
    },
    admin: {
      dashboard: { view: true, create: false, update: false, delete: false, export: true },
      business: { view: true, create: true, update: true, delete: true, export: true },
      attendance: { view: true, create: true, update: true, delete: true, export: true },
      purchases: { view: true, create: true, update: true, delete: true, export: true },
      waste: { view: true, create: true, update: true, delete: true, export: true },
      fixedCosts: { view: true, create: true, update: true, delete: true, export: true },
      variableCosts: { view: true, create: true, update: true, delete: true, export: true },
      people: { view: true, create: true, update: true, delete: false, export: true },
      schedule: { view: true, create: true, update: true, delete: true, export: true },
      settings: { view: false, create: false, update: false, delete: false, export: false },
      menu: { view: false, create: false, update: false, delete: false, export: false },
      accounts: { view: false, create: false, update: false, delete: false, export: false },
    },
  },
  dataScopes: { employee: "own", manager: "store", admin: "authorized" },
  modules: {
    business: true,
    purchases: true,
    waste: true,
    fixedCosts: true,
    variableCosts: true,
    people: true,
    schedule: true,
  },
}

export interface DateRange {
  start: ISODate
  end: ISODate
}

export interface AnalyticsSummary {
  pureFoodCost: number
  mealPackaging: number
  drinkCost: number
  drinkPackaging: number
  operatingPurchases: number
  revenue: number
  foodCost: number
  packagingCost: number
  otherPurchases: number
  purchaseTotal: number
  fixedCost: number
  laborCost: number
  variableCost: number
  totalExpenses: number
  profit: number
  wasteAmount: number
  wasteQuantity: number
  foodCostRate: number
  packagingRate: number
  laborRate: number
  fixedCostRate: number
  variableCostRate: number
  expenseRate: number
  profitRate: number
  wasteRate: number
}

export interface TrendPoint {
  label: string
  revenue: number
  profit: number
  expenses: number
}
export interface StoreOperatingSummary extends AnalyticsSummary {
  storeId: ID
  storeCode: string
  storeName: string
}

export function createId(prefix = "record"): ID {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function")
    return `${prefix}_${crypto.randomUUID()}`
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2)}`
}
export function nowISO(): ISODateTime {
  return new Date().toISOString()
}
export function todayLocalISO(): ISODate {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}
export function currentMonthLocal(): string {
  return todayLocalISO().slice(0, 7)
}
export function parseMoney(value: string | number): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0
  const parsed = Number(value.replace(/,/g, "").trim())
  return Number.isFinite(parsed) ? parsed : 0
}
export function formatMoney(value: number, decimals = 0): string {
  return new Intl.NumberFormat("zh-TW", {
    style: "currency",
    currency: "TWD",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value)
}
export function formatPercent(value: number, decimals = 1): string {
  return Number.isFinite(value) ? `${value.toFixed(decimals)}%` : "0%"
}
export function hoursBetween(startTime: string, endTime: string): number {
  const [sh, sm] = startTime.split(":").map(Number)
  const [eh, em] = endTime.split(":").map(Number)
  if (![sh, sm, eh, em].every(Number.isFinite)) return 0
  let minutes = eh * 60 + em - (sh * 60 + sm)
  if (minutes < 0) minutes += 24 * 60
  return minutes / 60
}
export function daysInMonth(year: number, monthIndexZeroBased: number): number {
  return new Date(year, monthIndexZeroBased + 1, 0).getDate()
}
