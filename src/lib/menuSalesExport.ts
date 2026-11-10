import type { BusinessRecord, Store } from "../types/domain"
import type { MenuSale } from "../data/menu"
import type { WorkbookSheet } from "./managementWorkbook"

export function menuSalesExportSheets(
  records: BusinessRecord[],
  sales: MenuSale[],
  stores: Store[],
): WorkbookSheet[] {
  const storeName = (id: string) => stores.find((store) => store.id === id)?.name ?? id
  const recordByDay = new Map(
    records.map((record) => [`${record.businessDate}:${record.storeId}`, record]),
  )
  const storeType = (id: string, date: string) =>
    (recordByDay.get(`${date}:${id}`)?.revenueMode ??
      stores.find((store) => store.id === id)?.storeType) === "factory"
      ? "科技廠"
      : "一般門市"
  const daily = new Map<
    string,
    { date: string; storeId: string; quantity: number; gross: number }
  >()
  const incompleteDays = new Set<string>()
  for (const sale of sales) {
    const key = `${sale.businessDate}:${sale.storeId}`
    if (sale.unitPrice <= 0) incompleteDays.add(key)
    const row = daily.get(key) ?? {
      date: sale.businessDate,
      storeId: sale.storeId,
      quantity: 0,
      gross: 0,
    }
    row.quantity += sale.quantity
    row.gross += sale.quantity * sale.unitPrice
    daily.set(key, row)
  }
  const actualByDay = new Map(
    records.map((record) => [`${record.businessDate}:${record.storeId}`, record.revenue]),
  )
  const storeTotals = new Map<
    string,
    { days: number; quantity: number; gross: number; actual: number; incomplete: boolean }
  >()
  for (const row of daily.values()) {
    const current = storeTotals.get(row.storeId) ?? {
      days: 0,
      quantity: 0,
      gross: 0,
      actual: 0,
      incomplete: false,
    }
    current.days++
    current.quantity += row.quantity
    current.gross += row.gross
    current.actual += actualByDay.get(`${row.date}:${row.storeId}`) ?? 0
    current.incomplete ||= incompleteDays.has(`${row.date}:${row.storeId}`)
    storeTotals.set(row.storeId, current)
  }
  const sortedSales = [...sales].sort(
    (a, b) =>
      a.businessDate.localeCompare(b.businessDate) ||
      storeName(a.storeId).localeCompare(storeName(b.storeId), "zh-TW") ||
      a.code.localeCompare(b.code, undefined, { numeric: true }),
  )
  return [
    {
      name: "菜單銷售明細",
      headers: ["日期", "門市", "店型", "菜單代碼", "菜單品項", "餐數", "本店單價", "原價金額"],
      rows: sortedSales.map((sale) => [
        sale.businessDate,
        storeName(sale.storeId),
        storeType(sale.storeId, sale.businessDate),
        sale.code,
        sale.name,
        sale.quantity,
        sale.unitPrice,
        sale.quantity * sale.unitPrice,
      ]),
    },
    {
      name: "每日菜單合計",
      headers: [
        "日期",
        "門市",
        "店型",
        "總餐數",
        "原價金額",
        "實際營業額",
        "原價與實收差額",
        "計價狀態",
      ],
      rows: [...daily.values()]
        .sort(
          (a, b) =>
            a.date.localeCompare(b.date) ||
            storeName(a.storeId).localeCompare(storeName(b.storeId), "zh-TW"),
        )
        .map((row) => {
          const actual = actualByDay.get(`${row.date}:${row.storeId}`) ?? 0
          const incomplete = incompleteDays.has(`${row.date}:${row.storeId}`)
          return [
            row.date,
            storeName(row.storeId),
            storeType(row.storeId, row.date),
            row.quantity,
            row.gross,
            actual,
            incomplete ? "" : row.gross - actual,
            incomplete ? "歷史菜單售價未設定" : "完整",
          ]
        }),
    },
    {
      name: "門市菜單合計",
      headers: ["門市", "有銷售天數", "總餐數", "原價金額", "實際營業額", "原價與實收差額"],
      rows: [...storeTotals].map(([id, row]) => [
        storeName(id),
        row.days,
        row.quantity,
        row.gross,
        row.actual,
        row.incomplete ? "" : row.gross - row.actual,
      ]),
    },
  ]
}
