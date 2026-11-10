import type { DashboardSummary, StoreOperatingSummary } from "../types/domain"
import { getBusinessRecords } from "./businessRecords"
import { getFixedCosts, totalFixedCost } from "./fixedCosts"
import { laborCostForMonth } from "./schedules"
import { getPurchases } from "./purchases"
import { getStores } from "./settings"
import { getWasteRecords } from "./waste"

export async function getDashboardSummary(
  month: string,
  storeId?: string,
): Promise<DashboardSummary> {
  const [businessRecords, purchases, wasteRecords, fixedCosts, labor] = await Promise.all([
    getBusinessRecords(),
    getPurchases(),
    getWasteRecords(),
    getFixedCosts(),
    laborCostForMonth(month, storeId),
  ])

  const revenue = businessRecords
    .filter(
      (record) => record.businessDate.startsWith(month) && (!storeId || record.storeId === storeId),
    )
    .reduce((sum, record) => sum + record.revenue, 0)

  const purchaseTotal = purchases
    .filter(
      (record) => record.purchaseDate.startsWith(month) && (!storeId || record.storeId === storeId),
    )
    .reduce((sum, record) => sum + record.amount, 0)

  const waste = wasteRecords
    .filter(
      (record) => record.wasteDate.startsWith(month) && (!storeId || record.storeId === storeId),
    )
    .reduce((sum, record) => sum + record.totalCost, 0)

  const fixed = fixedCosts
    .filter((record) => record.month === month && (!storeId || record.storeId === storeId))
    .reduce((sum, record) => sum + totalFixedCost(record), 0)

  const totalExpenses = purchaseTotal + waste + fixed + labor
  return {
    revenue,
    purchases: purchaseTotal,
    waste,
    fixedCosts: fixed,
    labor,
    totalExpenses,
    profit: revenue - totalExpenses,
  }
}

export async function getStoreOperatingSummaries(month: string): Promise<StoreOperatingSummary[]> {
  const stores = await getStores()
  const summaries = await Promise.all(
    stores.map(async (store) => {
      const summary = await getDashboardSummary(month, store.id)
      return {
        storeId: store.id,
        storeCode: store.code,
        storeName: store.name,
        revenue: summary.revenue,
        purchases: summary.purchases,
        waste: summary.waste,
        fixedCosts: summary.fixedCosts,
        labor: summary.labor,
        profit: summary.profit,
      }
    }),
  )
  return summaries
}
