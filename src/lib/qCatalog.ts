import type { QKind, PurchaseCostBucket } from "../types/domain"

export type QConversion = { supplierId: string; unit: string; baseUnit: string; factor: number }
export type QItem = {
  code: string
  name: string
  aliases: string
  supplier_names?: Record<string,string>
  kind: QKind
  category: string
  detail: string
  default_unit: string
  is_active: boolean
  conversions: QConversion[]
  updated_at?: string
}
export type QHistory = { q_code: string; q_unit_price: number; unit_name_snapshot: string; purchase_date: string }
export const qKinds: QKind[] = ["食材", "餐點包材", "飲品", "飲品包材", "營運用品"]
export const qUnits = ["公斤","台斤","公克","公升","毫升","箱","包","袋","桶","瓶","罐","個","盒","顆","支","片","份","條","捲","組","雙","杯","對","件","盤","張","斤","把","綑","板"]
export function qBucket(kind?: QKind): PurchaseCostBucket {
  return kind === "食材" ? "food" : kind === "餐點包材" ? "packaging" : "other"
}
export function normalizeQ(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/臺/g,"台").replace(/薑/g,"姜")
    .replace(/蕃/g,"番").replace(/[\s()，,、．./\-]+/g, "")
}
export function qSearch(items: QItem[], query: string, recent: QHistory[] = []) {
  const rank = new Map<string, number>()
  for (const r of recent) if (!rank.has(r.q_code)) rank.set(r.q_code, rank.size)
  const terms = query.trim().split(/\s+/).map(normalizeQ).filter(Boolean)
  const found: { item: QItem; score: number; order: number }[] = []
  for (const item of items) {
    const name = normalizeQ(item.name)
    const code = item.code.toLowerCase()
    const aliases = normalizeQ(item.aliases)
    let score = 0
    for (const term of terms) {
      const id = /^\d+$/.test(term) ? "q" + term : term
      if (code === id) continue
      if (name === term) score += 1
      else if (code.startsWith(id)) score += 2
      else if (name.startsWith(term)) score += 3
      else if (name.includes(term)) score += 4
      else if (aliases.includes(term)) score += 5
      else { score = Infinity; break }
    }
    if (Number.isFinite(score)) found.push({ item, score, order: rank.get(item.code) ?? 99999 })
  }
  return found.sort((a,b)=>a.score-b.score || a.order-b.order || a.item.code.localeCompare(b.item.code)).map(x=>x.item)
}
function scaled(value: string, digits: number) {
  const [whole, frac = ""] = value.split(".")
  return BigInt(whole + frac.padEnd(digits, "0"))
}
export function qAmount(quantity = "", price = "") {
  if (!/^\d{1,10}(\.\d{1,4})?$/.test(quantity) || !/^\d{1,10}(\.\d{1,6})?$/.test(price)) return 0
  // Mirror PostgreSQL numeric multiplication with one half-up rounding to cents.
  const cents = (scaled(quantity,4) * scaled(price,6) + 50000000n) / 100000000n
  return cents < 100000000000000n ? Number(cents) / 100 : 0
}
export function metricUnit(unit: string) {
  if (["公斤","kg","KG","台斤","臺斤","斤","公克","克","g","毫克"].includes(unit))
    return { baseUnit:"公斤", factor:["台斤","臺斤","斤"].includes(unit) ? 0.6 : ["公克","克","g"].includes(unit) ? 0.001 : unit === "毫克" ? 0.000001 : 1 }
  if (["公升","L","升","毫升","ml","cc"].includes(unit))
    return { baseUnit:"公升", factor:["毫升","ml","cc"].includes(unit) ? 0.001 : 1 }
}
export function qConversion(item: QItem | undefined, unit: string, supplierId: string) {
  const rows = item?.conversions ?? []
  return metricUnit(unit) ?? rows.find(r=>r.supplierId===supplierId && r.unit===unit)
    ?? rows.find(r=>!r.supplierId && r.unit===unit)
}
