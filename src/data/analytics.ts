import {
  type AnalyticsSummary,
  type DateRange,
  type Store,
  type StoreOperatingSummary,
  type SystemSettings,
  type TrendPoint,
  daysInMonth,
} from "../types/domain"
import { getBusinessRecords } from "./businessRecords"
import { getFixedCosts, totalFixedCost } from "./fixedCosts"
import { getPurchases } from "./purchases"
import { costBreakdown } from "../lib/purchaseCosts"
import { getSettings, getStores } from "./settings"
import { getVariableCosts } from "./variableCosts"
import { getWasteRecords } from "./waste"
import { getLaborCostRows, type LaborCostRow } from "./attendance"

const ZERO: AnalyticsSummary = {
  revenue: 0,
  foodCost: 0,
  pureFoodCost: 0,
  mealPackaging: 0,
  drinkCost: 0,
  drinkPackaging: 0,
  operatingPurchases: 0,
  packagingCost: 0,
  otherPurchases: 0,
  purchaseTotal: 0,
  fixedCost: 0,
  laborCost: 0,
  variableCost: 0,
  totalExpenses: 0,
  profit: 0,
  wasteAmount: 0,
  wasteQuantity: 0,
  foodCostRate: 0,
  packagingRate: 0,
  laborRate: 0,
  fixedCostRate: 0,
  variableCostRate: 0,
  expenseRate: 0,
  profitRate: 0,
  wasteRate: 0,
}
const parseDate = (v: string) => {
  const [y, m, d] = v.split("-").map(Number)
  return new Date(y, m - 1, d)
}
const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
const inRange = (v: string, r: DateRange) => v >= r.start && v <= r.end
const ratio = (v: number, b: number) => (b > 0 ? (v / b) * 100 : 0)
function fixedCostProration(month: string, amount: number, r: DateRange) {
  const [y, mn] = month.split("-").map(Number),
    days = daysInMonth(y, mn - 1),
    ms = `${month}-01`,
    me = `${month}-${String(days).padStart(2, "0")}`,
    start = ms > r.start ? ms : r.start,
    end = me < r.end ? me : r.end
  if (start > end) return 0
  const count = Math.floor((parseDate(end).getTime() - parseDate(start).getTime()) / 86400000) + 1
  return amount * (count / days)
}

type Snapshot = {
  business: Awaited<ReturnType<typeof getBusinessRecords>>
  purchases: Awaited<ReturnType<typeof getPurchases>>
  waste: Awaited<ReturnType<typeof getWasteRecords>>
  fixedCosts: Awaited<ReturnType<typeof getFixedCosts>>
  laborRows: LaborCostRow[]
  settings: SystemSettings
  variableCosts: Awaited<ReturnType<typeof getVariableCosts>>
}

async function loadSnapshot(range: DateRange): Promise<Snapshot> {
  const [business, purchases, waste, fixedCosts, laborRows, settings, variableCosts] =
    await Promise.all([
      getBusinessRecords(range),
      getPurchases(range),
      getWasteRecords(range),
      getFixedCosts(range),
      getLaborCostRows(range.start, range.end),
      getSettings(),
      getVariableCosts(range),
    ])
  return { business, purchases, waste, fixedCosts, laborRows, settings, variableCosts }
}

function calculateFromSnapshot(
  snapshot: Snapshot,
  range: DateRange,
  storeIds: string[] = [],
): AnalyticsSummary {
  const { business, purchases, waste, fixedCosts, laborRows, settings, variableCosts } =
    snapshot
  const selected = (id: string | undefined) =>
    storeIds.length === 0 || (!!id && storeIds.includes(id))
  const activeBusiness = business.filter(
    (r) => inRange(r.businessDate, range) && selected(r.storeId),
  )
  const businessDayKeys = new Set(activeBusiness.map((r) => `${r.businessDate}:${r.storeId}`))
  const revenue = activeBusiness.reduce((s, r) => s + r.revenue, 0)
  const p = purchases.filter((r) => inRange(r.purchaseDate, range) && selected(r.storeId))
  const { purchaseTotal, foodCost, packagingCost, otherPurchases, pureFoodCost, mealPackaging,
    drinkCost, drinkPackaging, operatingPurchases } = costBreakdown(p, settings)
  const fixedCost = fixedCosts
    .filter((r) => selected(r.storeId))
    .reduce((s, r) => s + fixedCostProration(r.month, totalFixedCost(r), range), 0)
  const laborCost = laborRows
    .filter(
      (r) =>
        inRange(r.costDate, range) &&
        selected(r.storeId) &&
        businessDayKeys.has(`${r.costDate}:${r.storeId}`),
    )
    .reduce((sum, row) => sum + row.laborCost, 0)
  const variableCost = variableCosts
    .filter((r) => inRange(r.costDate, range) && selected(r.storeId))
    .reduce((s, r) => s + r.amount, 0)
  const wr = waste.filter((r) => inRange(r.wasteDate, range) && selected(r.storeId)),
    wasteAmount = wr.reduce((s, r) => s + r.totalCost, 0),
    wasteQuantity = wr.reduce((s, r) => s + r.quantity, 0)
  const totalExpenses = purchaseTotal + fixedCost + laborCost + variableCost,
    profit = revenue - totalExpenses,
    wasteBase = settings.wasteRatioBasis === "food_cost" ? foodCost : revenue
  return {
    revenue,
    foodCost,
    pureFoodCost, mealPackaging, drinkCost, drinkPackaging, operatingPurchases,
    packagingCost,
    otherPurchases,
    purchaseTotal,
    fixedCost,
    laborCost,
    variableCost,
    totalExpenses,
    profit,
    wasteAmount,
    wasteQuantity,
    foodCostRate: ratio(foodCost, revenue),
    packagingRate: ratio(packagingCost, revenue),
    laborRate: ratio(laborCost, revenue),
    fixedCostRate: ratio(fixedCost, revenue),
    variableCostRate: ratio(variableCost, revenue),
    expenseRate: ratio(totalExpenses, revenue),
    profitRate: ratio(profit, revenue),
    wasteRate: ratio(wasteAmount, wasteBase),
  }
}

export async function calculateSummary(
  range: DateRange,
  storeIds: string[] = [],
): Promise<AnalyticsSummary> {
  return calculateFromSnapshot(await loadSnapshot(range), range, storeIds)
}
export function previousPeriod(range: DateRange): DateRange {
  const start = parseDate(range.start),
    end = parseDate(range.end),
    days = Math.floor((end.getTime() - start.getTime()) / 86400000) + 1,
    pe = new Date(start)
  pe.setDate(pe.getDate() - 1)
  const ps = new Date(pe)
  ps.setDate(ps.getDate() - days + 1)
  return { start: isoDate(ps), end: isoDate(pe) }
}
export function yearAgoPeriod(range: DateRange): DateRange {
  const s = parseDate(range.start),
    e = parseDate(range.end)
  s.setFullYear(s.getFullYear() - 1)
  e.setFullYear(e.getFullYear() - 1)
  return { start: isoDate(s), end: isoDate(e) }
}
export function monthAgoPeriod(range: DateRange): DateRange {
  const shift = (value: string) => {
    const d = parseDate(value),
      day = d.getDate(),
      target = new Date(d.getFullYear(), d.getMonth() - 1, 1),
      max = daysInMonth(target.getFullYear(), target.getMonth())
    target.setDate(Math.min(day, max))
    return isoDate(target)
  }
  return { start: shift(range.start), end: shift(range.end) }
}

function storeSummariesFromSnapshot(
  snapshot: Snapshot,
  range: DateRange,
  stores: Store[],
): StoreOperatingSummary[] {
  return stores.map((store) => ({
    storeId: store.id,
    storeCode: store.code,
    storeName: store.name,
    ...calculateFromSnapshot(snapshot, range, [store.id]),
  }))
}
export async function storeSummaries(
  range: DateRange,
  storesInput?: Store[],
): Promise<StoreOperatingSummary[]> {
  const [snapshot, stores] = await Promise.all([
    loadSnapshot(range),
    storesInput ? Promise.resolve(storesInput) : getStores(),
  ])
  return storeSummariesFromSnapshot(snapshot, range, stores)
}

function trendFromSnapshot(
  snapshot: Snapshot,
  range: DateRange,
  storeIds: string[] = [],
): TrendPoint[] {
  const start = parseDate(range.start),
    end = parseDate(range.end),
    days = Math.floor((end.getTime() - start.getTime()) / 86400000) + 1,
    points: TrendPoint[] = []
  const includeYear = start.getFullYear() !== end.getFullYear()
  const dayLabel = (d: Date) =>
    includeYear
      ? `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`
      : `${d.getMonth() + 1}/${d.getDate()}`
  const add = (label: string, segment: DateRange) => {
    const s = calculateFromSnapshot(snapshot, segment, storeIds)
    points.push({ label, revenue: s.revenue, profit: s.profit, expenses: s.totalExpenses })
  }
  if (days <= 45) {
    const c = new Date(start)
    while (c <= end) {
      const date = isoDate(c)
      add(dayLabel(c), { start: date, end: date })
      c.setDate(c.getDate() + 1)
    }
    return points
  }
  if (days <= 120) {
    const c = new Date(start)
    while (c <= end) {
      const segmentStart = new Date(c),
        segmentEnd = new Date(c)
      segmentEnd.setDate(segmentEnd.getDate() + 6)
      if (segmentEnd > end) segmentEnd.setTime(end.getTime())
      add(dayLabel(segmentStart), { start: isoDate(segmentStart), end: isoDate(segmentEnd) })
      c.setDate(c.getDate() + 7)
    }
    return points
  }
  const c = new Date(start.getFullYear(), start.getMonth(), 1)
  while (c <= end) {
    const y = c.getFullYear(),
      m = c.getMonth(),
      ms = isoDate(c) < range.start ? range.start : isoDate(c),
      meDate = new Date(y, m, daysInMonth(y, m)),
      me = isoDate(meDate) > range.end ? range.end : isoDate(meDate)
    add(includeYear ? `${y}/${m + 1}月` : `${m + 1}月`, { start: ms, end: me })
    c.setMonth(c.getMonth() + 1)
  }
  return points
}
export async function trend(range: DateRange, storeIds: string[] = []): Promise<TrendPoint[]> {
  return trendFromSnapshot(await loadSnapshot(range), range, storeIds)
}

export async function dashboardBundle(
  range: DateRange,
  storeIds: string[] = [],
  comparisonRange: DateRange | null = previousPeriod(range),
) {
  const loadRange = comparisonRange
    ? {
        start: comparisonRange.start < range.start ? comparisonRange.start : range.start,
        end: comparisonRange.end > range.end ? comparisonRange.end : range.end,
      }
    : range
  const [snapshot, stores] = await Promise.all([loadSnapshot(loadRange), getStores()])
  const selectedStores = stores.filter((s) => storeIds.length === 0 || storeIds.includes(s.id))
  return {
    summary: calculateFromSnapshot(snapshot, range, storeIds),
    previousSummary: comparisonRange
      ? calculateFromSnapshot(snapshot, comparisonRange, storeIds)
      : { ...ZERO },
    settings: snapshot.settings,
    costLines: costBreakdown(
      snapshot.purchases.filter((r) =>
        inRange(r.purchaseDate, range) && (!storeIds.length || storeIds.includes(r.storeId)),
      ),
      snapshot.settings,
    ).categories,
    storeCostLines: selectedStores.map((store) => ({
      storeId: store.id,
      lines: costBreakdown(
        snapshot.purchases.filter((r) => r.storeId === store.id && inRange(r.purchaseDate, range)),
        snapshot.settings,
      ).categories,
    })),
    stores,
    trendPoints: trendFromSnapshot(snapshot, range, storeIds),
    storesData: storeSummariesFromSnapshot(snapshot, range, selectedStores),
    comparisonStoresData: comparisonRange
      ? storeSummariesFromSnapshot(snapshot, comparisonRange, selectedStores)
      : [],
  }
}
export function emptySummary() {
  return { ...ZERO }
}
