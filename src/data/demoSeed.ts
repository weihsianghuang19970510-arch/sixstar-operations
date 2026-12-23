import type {
  BusinessRecord,
  Employee,
  FixedCostRecord,
  PurchaseRecord,
  ScheduleRecord,
  Supplier,
  VariableCostRecord,
  WasteRecord,
} from "../types/domain"
import { writeJSON, readJSON } from "./storage"

const VERSION = "v4.6-demo-2026-09"
const MARKER_KEY = "sixstar_demo_seed_marker"

const BUSINESS_KEY = "sixstar_operations_business_records_v2"
const PURCHASES_KEY = "sixstar_operations_purchases_v4"
const SUPPLIER_KEY = "sixstar_operations_suppliers_v2"
const WASTE_KEY = "sixstar_operations_waste_v2"
const FIXED_KEY = "sixstar_operations_fixed_costs_v2"
const VARIABLE_KEY = "sixstar_operations_variable_costs_v1"
const EMPLOYEE_KEY = "sixstar_operations_employees_v2"
const SCHEDULE_KEY = "sixstar_operations_schedules_v2"
const DEV_KEY = "sixstar_dev_session_v1"

const STORE_IDS = ["S001", "S002", "S003", "S004", "S005", "S006", "S007", "S008"]
const BASE_REVENUE = [58000, 52000, 68000, 76000, 82000, 78000, 62000, 85000]
const MONTHLY_FIXED = [85000, 78000, 110000, 128000, 135000, 132000, 98000, 142000]

const COMPANY_PRODUCTS = [
  {
    id: "P001",
    code: "P001",
    name: "六星-裹粉預炸骨腿",
    unit: "支",
    unitCost: 35.38,
    boxFactor: 50,
  },
  {
    id: "P002",
    code: "P002",
    name: "六星-裹粉預炸香雞排",
    unit: "片",
    unitCost: 35.59,
    boxFactor: 20,
  },
  {
    id: "P003",
    code: "P003",
    name: "六星-全熟排骨(古早味)",
    unit: "片",
    unitCost: 21.51,
    boxFactor: 40,
  },
  {
    id: "P004",
    code: "P004",
    name: "六星-加州田園雞腿排",
    unit: "片",
    unitCost: 34.2,
    boxFactor: 40,
  },
  {
    id: "P008",
    code: "P008",
    name: "六星-泰式椒麻雞(雞腿肉)",
    unit: "片",
    unitCost: 34.32,
    boxFactor: 40,
  },
]

function pad(n: number) {
  return String(n).padStart(2, "0")
}
function iso(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
function monthKey(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}
function atNoon(d: Date) {
  return `${iso(d)}T12:00:00.000Z`
}
function daysInMonth(y: number, m: number) {
  return new Date(y, m + 1, 0).getDate()
}
function addDays(date: Date, delta: number) {
  const d = new Date(date)
  d.setDate(d.getDate() + delta)
  return d
}
function clampDay(y: number, m: number, day: number) {
  return Math.min(day, daysInMonth(y, m))
}
function stableNoise(day: number, storeIndex: number, salt: number) {
  const x = Math.sin((day + 1) * 12.9898 + (storeIndex + 1) * 78.233 + salt * 37.719) * 43758.5453
  return x - Math.floor(x)
}
function round(value: number, digits = 0) {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function addUnique<T extends { id: string }>(key: string, items: T[]) {
  const existing = readJSON<T[]>(key, [])
  const ids = new Set(existing.map((x) => x.id))
  const merged = [...existing, ...items.filter((x) => !ids.has(x.id))]
  writeJSON(key, merged)
}

function buildDateSet(today: Date): Date[] {
  const map = new Map<string, Date>()
  const add = (d: Date) => map.set(iso(d), new Date(d.getFullYear(), d.getMonth(), d.getDate()))

  // 本月 1 日到今天
  for (let day = 1; day <= today.getDate(); day++)
    add(new Date(today.getFullYear(), today.getMonth(), day))

  // 前 14 天，避免本週跨月時資料中斷
  for (let i = 1; i <= 14; i++) add(addDays(today, -i))

  // 上月同期
  const prevMonthAnchor = new Date(today.getFullYear(), today.getMonth() - 1, 1)
  const prevMax = clampDay(
    prevMonthAnchor.getFullYear(),
    prevMonthAnchor.getMonth(),
    today.getDate(),
  )
  for (let day = 1; day <= prevMax; day++)
    add(new Date(prevMonthAnchor.getFullYear(), prevMonthAnchor.getMonth(), day))

  // 去年同期
  const lastYear = today.getFullYear() - 1
  const lastYearMax = clampDay(lastYear, today.getMonth(), today.getDate())
  for (let day = 1; day <= lastYearMax; day++) add(new Date(lastYear, today.getMonth(), day))

  return [...map.values()].sort((a, b) => a.getTime() - b.getTime())
}

export function seedDemoData() {
  if (typeof window === "undefined") return
  if (readJSON<string | null>(MARKER_KEY, null) === VERSION) return

  const today = new Date()
  const dates = buildDateSet(today)
  const business: BusinessRecord[] = []
  const purchases: PurchaseRecord[] = []
  const waste: WasteRecord[] = []
  const variableCosts: VariableCostRecord[] = []
  const fixedCosts: FixedCostRecord[] = []
  const employees: Employee[] = []
  const schedules: ScheduleRecord[] = []
  const suppliers: Supplier[] = [
    { id: "demo_supplier_company", name: "六星中央供應", categories: ["company"], active: true },
    { id: "demo_supplier_veg", name: "鮮採蔬果行", categories: ["vegetable"], active: true },
    { id: "demo_supplier_frozen", name: "冷鏈食品供應", categories: ["frozen"], active: true },
    { id: "demo_supplier_packaging", name: "好盒包材", categories: ["packaging"], active: true },
    { id: "demo_supplier_other", name: "門市雜項採購", categories: ["other", "dry_food", "cleaning", "packaging", "cooking_oil", "seasoning"], active: true },
  ]

  // 自動登入成 demo 超級管理員，打開就能直接看總覽。
  writeJSON(DEV_KEY, {
    id: "demo-super-admin",
    email: "demo@sixstar.local",
    role: "super_admin",
    emailVerified: true,
  })

  // 每店：店長 1、正職 2、工讀 2。
  STORE_IDS.forEach((storeId) => {
    const stamp = new Date().toISOString()
    const fullTime = [
      { suffix: "M", name: `${storeId} 店長`, salary: 46000, position: "manager" as const },
      { suffix: "F1", name: `${storeId} 正職A`, salary: 39000, position: "staff" as const },
      { suffix: "F2", name: `${storeId} 正職B`, salary: 37000, position: "staff" as const },
    ]
    fullTime.forEach((x) =>
      employees.push({
        id: `demo_emp_${storeId}_${x.suffix}`,
        name: x.name,
        employeeType: "full_time",
        position: x.position,
        status: "active",
        primaryStoreId: storeId,
        supportStoreIds: [],
        monthlySalary: x.salary,
        createdAt: stamp,
        updatedAt: stamp,
      }),
    )
    ;[
      { suffix: "P1", name: `${storeId} 工讀A`, rate: 200 },
      { suffix: "P2", name: `${storeId} 工讀B`, rate: 190 },
    ].forEach((x) =>
      employees.push({
        id: `demo_emp_${storeId}_${x.suffix}`,
        name: x.name,
        employeeType: "part_time",
        position: "staff",
        status: "active",
        primaryStoreId: storeId,
        supportStoreIds: [],
        hourlyRate: x.rate,
        createdAt: stamp,
        updatedAt: stamp,
      }),
    )
  })

  dates.forEach((date) => {
    const dateStr = iso(date)
    const day = date.getDate()
    const weekday = date.getDay()
    const yearFactor = date.getFullYear() === today.getFullYear() - 1 ? 0.91 : 1
    const previousMonthFactor =
      date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth() - 1
        ? 0.95
        : 1

    STORE_IDS.forEach((storeId, storeIndex) => {
      const base = BASE_REVENUE[storeIndex]
      const weekendFactor = weekday === 0 ? 0.78 : weekday === 6 ? 0.86 : 1
      const wave = 0.9 + stableNoise(day, storeIndex, 1) * 0.22
      let revenue = round(base * weekendFactor * wave * yearFactor * previousMonthFactor)

      // Demo：中科 B 今日刻意做出一個虧損門市，方便看紅色狀態。
      const isCurrentToday = dateStr === iso(today)
      if (storeId === "S006" && isCurrentToday) revenue = 28500

      const cash = round(revenue * (0.48 + stableNoise(day, storeIndex, 2) * 0.12))
      const electronic = revenue - cash
      const stamp = atNoon(date)
      business.push({
        id: `demo_business_${dateStr}_${storeId}`,
        businessDate: dateStr,
        storeId,
        revenue,
        cashAmount: cash,
        electronicPaymentAmount: electronic,
        deliveryPlatformAmount: 0,
        employeeMealCardAmount: 0,
        monthlyCustomerAmount: 0,
        pendingSettlementAmount: 0,
        note: isCurrentToday ? "Demo 今日營業" : "",
        createdAt: stamp,
        updatedAt: stamp,
      })

      // 今日中科 B 使用正常基準成本，讓低收入能清楚呈現虧損。
      const costRevenueBase =
        storeId === "S006" && isCurrentToday ? BASE_REVENUE[storeIndex] : revenue
      const foodTarget = costRevenueBase * (0.28 + stableNoise(day, storeIndex, 3) * 0.035)
      const product = COMPANY_PRODUCTS[(day + storeIndex) % COMPANY_PRODUCTS.length]
      const boxes = Math.max(
        1,
        round((foodTarget * 0.52) / (product.unitCost * product.boxFactor), 1),
      )
      const companyAmount = round(boxes * product.boxFactor * product.unitCost, 2)
      const vegetableAmount = round(foodTarget * 0.27)
      const frozenAmount = round(Math.max(0, foodTarget - companyAmount - vegetableAmount))
      const packagingAmount = round(
        costRevenueBase * (0.035 + stableNoise(day, storeIndex, 4) * 0.008),
      )
      const otherAmount = (day + storeIndex) % 3 === 0 ? round(costRevenueBase * 0.008) : 0

      purchases.push({
        id: `demo_purchase_company_${dateStr}_${storeId}`,
        purchaseDate: dateStr,
        storeId,
        category: "company",
        supplierName: "六星中央供應",
        amount: companyAmount,
        productId: product.id,
        productCode: product.code,
        productName: product.name,
        quantity: boxes,
        unit: "箱",
        purchaseUnitId: "box",
        costUnit: product.unit,
        unitCost: product.unitCost,
        conversionFactor: product.boxFactor,
        convertedQuantity: boxes * product.boxFactor,
        calculatedAmount: companyAmount,
        note: "Demo 公司進貨",
        createdAt: stamp,
        updatedAt: stamp,
      })
      purchases.push({
        id: `demo_purchase_veg_${dateStr}_${storeId}`,
        purchaseDate: dateStr,
        storeId,
        category: "vegetable",
        supplierName: "鮮採蔬果行",
        amount: vegetableAmount,
        note: "",
        createdAt: stamp,
        updatedAt: stamp,
      })
      purchases.push({
        id: `demo_purchase_frozen_${dateStr}_${storeId}`,
        purchaseDate: dateStr,
        storeId,
        category: "frozen",
        supplierName: "冷鏈食品供應",
        amount: frozenAmount,
        note: "",
        createdAt: stamp,
        updatedAt: stamp,
      })
      purchases.push({
        id: `demo_purchase_pack_${dateStr}_${storeId}`,
        purchaseDate: dateStr,
        storeId,
        category: "packaging",
        supplierName: "好盒包材",
        amount: packagingAmount,
        note: "",
        createdAt: stamp,
        updatedAt: stamp,
      })
      if (otherAmount > 0)
        purchases.push({
          id: `demo_purchase_other_${dateStr}_${storeId}`,
          purchaseDate: dateStr,
          storeId,
          category: "other",
          supplierName: "門市雜項採購",
          amount: otherAmount,
          note: "",
          createdAt: stamp,
          updatedAt: stamp,
        })

      const variableAmount = 250 + ((day + storeIndex) % 5) * 170
      const variableCategories = ["stationery", "hardware", "consumables", "repair", "transport"]
      const variableDescriptions = [
        "紙張與簽字筆",
        "燈管與五金零件",
        "清潔與耗材",
        "門市設備小修",
        "臨時交通費",
      ]
      if ((day + storeIndex) % 2 === 0 || isCurrentToday) {
        const ci = (day + storeIndex) % variableCategories.length
        variableCosts.push({
          id: `demo_variable_${dateStr}_${storeId}`,
          costDate: dateStr,
          storeId,
          categoryId: variableCategories[ci],
          description: variableDescriptions[ci],
          amount: variableAmount,
          note: "",
          createdAt: stamp,
          updatedAt: stamp,
        })
      }

      const wasteProduct = COMPANY_PRODUCTS[(day + storeIndex + 2) % COMPANY_PRODUCTS.length]
      const wasteQty = 1 + ((day + storeIndex) % 4)
      waste.push({
        id: `demo_waste_${dateStr}_${storeId}`,
        wasteDate: dateStr,
        storeId,
        productId: wasteProduct.id,
        productCode: wasteProduct.code,
        productName: wasteProduct.name,
        quantity: wasteQty,
        unit: wasteProduct.unit,
        unitCost: wasteProduct.unitCost,
        totalCost: round(wasteQty * wasteProduct.unitCost, 2),
        note: "Demo 報廢",
        createdAt: stamp,
        updatedAt: stamp,
      })

      // 工讀排班
      const p1Hours = weekday === 0 ? 5 : 7
      const p2Hours = weekday === 6 ? 5 : 6
      schedules.push({
        id: `demo_schedule_${dateStr}_${storeId}_P1`,
        scheduleDate: dateStr,
        storeId,
        employeeId: `demo_emp_${storeId}_P1`,
        shiftName: "中班",
        startTime: "11:00",
        endTime: `${pad(11 + p1Hours)}:00`,
        isLeave: false,
        note: "",
        createdAt: stamp,
        updatedAt: stamp,
      })
      schedules.push({
        id: `demo_schedule_${dateStr}_${storeId}_P2`,
        scheduleDate: dateStr,
        storeId,
        employeeId: `demo_emp_${storeId}_P2`,
        shiftName: "晚班",
        startTime: "14:00",
        endTime: `${pad(14 + p2Hours)}:00`,
        isLeave: false,
        note: "",
        createdAt: stamp,
        updatedAt: stamp,
      })
    })
  })

  // 固定成本：把涉及到的月份都建一份，Dashboard 會依每月實際天數分攤。
  const months = [...new Set(dates.map(monthKey))]
  months.forEach((month) => {
    STORE_IDS.forEach((storeId, storeIndex) => {
      const total = MONTHLY_FIXED[storeIndex]
      const rent = round(total * 0.58)
      const electricity = round(total * 0.18)
      const water = round(total * 0.055)
      const gas = round(total * 0.06)
      const internet = 1600
      const telephone = 900
      const other = Math.max(0, total - rent - electricity - water - gas - internet - telephone)
      const stamp = new Date().toISOString()
      fixedCosts.push({
        id: `demo_fixed_${month}_${storeId}`,
        month,
        storeId,
        rent,
        water,
        electricity,
        gas,
        internet,
        telephone,
        other,
        otherDescription: "設備與其他固定支出",
        note: "Demo 固定成本",
        createdAt: stamp,
        updatedAt: stamp,
      })
    })
  })

  addUnique(BUSINESS_KEY, business)
  addUnique(PURCHASES_KEY, purchases)
  addUnique(SUPPLIER_KEY, suppliers)
  addUnique(WASTE_KEY, waste)
  addUnique(FIXED_KEY, fixedCosts)
  addUnique(VARIABLE_KEY, variableCosts)
  addUnique(EMPLOYEE_KEY, employees)
  addUnique(SCHEDULE_KEY, schedules)
  writeJSON(MARKER_KEY, VERSION)
}
