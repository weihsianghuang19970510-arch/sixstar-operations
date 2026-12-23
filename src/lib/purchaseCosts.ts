import type {
  PurchaseCostBucket,
  PurchaseRecord,
  Supplier,
  SystemSettings,
} from "../types/domain"

type Rules = Pick<SystemSettings, "purchaseCategoryDefinitions" | "foodCostCategories">
type Line = Pick<PurchaseRecord, "category" | "amount"> & Partial<PurchaseRecord>
export const bucketNames = { food: "食材", packaging: "包材", other: "其他進貨" }

export function supplierMatches(supplier: Supplier, category: string) {
  return supplier.active && supplier.categories.includes(category)
}

export function currentBucket(category: string, rules: Rules): PurchaseCostBucket {
  if (rules.foodCostCategories.includes(category)) return "food"
  const item = rules.purchaseCategoryDefinitions.find((c) => c.id === category)
  return (item?.isPackaging ?? (category === "packaging" || item?.name === "包材"))
    ? "packaging"
    : "other"
}

// Stored snapshots win. Older rows use the category as frozen at the upgrade.
export function postedBucket(row: Pick<Line, "category" | "costBucket">, rules: Rules): PurchaseCostBucket {
  return row.costBucket ??
    rules.purchaseCategoryDefinitions.find((c) => c.id === row.category)?.legacyBucket ??
    currentBucket(row.category, rules)
}

export function draftBucket(category: string, rules: Rules, original?: Line) {
  return original && original.category === category
    ? postedBucket(original, rules)
    : currentBucket(category, rules)
}

export function countsAsFood(row: Line, rules: Rules) {
  return postedBucket(row, rules) === "food" || row.qKind === "餐點包材"
}

export function purchaseLabel(row: Line, rules: Rules) {
  return row.qKind ?? (row.category === "company" ? "卜蜂" : bucketNames[postedBucket(row,rules)])
}

export function costBreakdown(lines: Line[], rules: Rules) {
  const totals = { food: 0, packaging: 0, other: 0 }
  let mealPackaging = 0, drinks = 0, drinkPacks = 0
  const detail = new Map<string, {
    category: string
    name: string
    bucket: PurchaseCostBucket
    kind: string
    included: boolean
    amount: number
    count: number
    entries: Line[]
  }>()
  for (const line of lines) {
    const bucket = postedBucket(line, rules)
    const cents = Math.round((line.amount + Number.EPSILON) * 100)
    totals[bucket] += cents
    if (line.qKind === "餐點包材" && bucket === "packaging") mealPackaging += cents
    if (line.qKind === "飲品") drinks += cents
    if (line.qKind === "飲品包材") drinkPacks += cents
    const category = line.qKind ? JSON.stringify([line.qKind,line.qCategory]) : line.category
    const key = bucket + "/" + category
    const name = line.qCategory ?? rules.purchaseCategoryDefinitions.find((c) => c.id === line.category)?.name ?? line.category
    const entry = detail.get(key) ?? {
      category, bucket, amount: 0, count: 0, entries: [] as Line[],
      name, kind: purchaseLabel(line, rules), included: countsAsFood(line,rules),
    }
    entry.amount += cents
    entry.count++
    entry.entries.push(line)
    detail.set(key, entry)
  }
  // Expense totals always use disjoint buckets. Only new Q meal packaging is in the combined KPI.
  return {
    foodCost: (totals.food + mealPackaging) / 100,
    pureFoodCost: totals.food / 100,
    mealPackaging: mealPackaging / 100,
    packagingCost: totals.packaging / 100,
    otherPurchases: totals.other / 100,
    drinkCost: drinks / 100,
    drinkPackaging: drinkPacks / 100,
    operatingPurchases: (totals.other - drinks - drinkPacks) / 100,
    purchaseTotal: (totals.food + totals.packaging + totals.other) / 100,
    categories: Array.from(detail.values(), (entry) => ({
      ...entry, amount: entry.amount / 100,
    })).sort((a,b) => b.amount - a.amount),
  }
}
