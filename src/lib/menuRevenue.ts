import type { BusinessRecord } from "../types/domain"
import type { MenuSale } from "../data/menu"

/** Saved menu prices are the source of truth; payment channels remain for reconciliation. */
export function withMenuRevenue(records: BusinessRecord[], sales: MenuSale[]): BusinessRecord[] {
  const totals = new Map<string, number>()
  for (const sale of sales) totals.set(sale.businessRecordId, (totals.get(sale.businessRecordId) ?? 0) + sale.quantity * sale.unitPrice)
  return records.map((record) => totals.has(record.id) ? { ...record, revenue: Math.round(totals.get(record.id)! * 100) / 100 } : record)
}
