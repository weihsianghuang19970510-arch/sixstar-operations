import type { BusinessRecord } from "../types/domain"
import type { MenuSale } from "../data/menu"
import type { Store } from "../types/domain"

export function paymentTotal(
  record: Pick<
    BusinessRecord,
    | "cashAmount"
    | "electronicPaymentAmount"
    | "deliveryPlatformAmount"
    | "employeeMealCardAmount"
    | "monthlyCustomerAmount"
    | "pendingSettlementAmount"
  >,
): number {
  return (
    record.cashAmount +
    record.electronicPaymentAmount +
    record.deliveryPlatformAmount +
    record.employeeMealCardAmount +
    record.monthlyCustomerAmount +
    record.pendingSettlementAmount
  )
}

/** Meal counts preserve the full-price estimate; recorded proceeds determine discounted sales. */
export function withMenuRevenue(
  records: BusinessRecord[],
  sales: MenuSale[],
  stores: Store[],
): BusinessRecord[] {
  const totals = new Map<string, number>()
  const factoryStoreIds = new Set(
    stores.filter((store) => store.storeType === "factory").map((store) => store.id),
  )
  for (const sale of sales)
    totals.set(
      sale.businessRecordId,
      (totals.get(sale.businessRecordId) ?? 0) + sale.quantity * sale.unitPrice,
    )
  return records.map((record) => {
    if (!totals.has(record.id)) return record
    const proceeds = paymentTotal(record)
    const factory = record.revenueMode
      ? record.revenueMode === "factory"
      : factoryStoreIds.has(record.storeId)
    const gross = totals.get(record.id)!
    // Existing factory records may have zero placeholder prices; retain their recorded amount.
    const revenue = factory && gross > 0 ? gross : proceeds
    return { ...record, revenue: Math.round(revenue * 100) / 100 }
  })
}
