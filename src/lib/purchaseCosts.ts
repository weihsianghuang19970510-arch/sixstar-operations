import type {
  PurchaseCostBucket,
  PurchaseRecord,
  Supplier,
  SystemSettings,
} from "../types/domain"

type Rules = Pick<SystemSettings, "purchaseCategoryDefinitions" | "foodCostCategories">
type Line = Pick<PurchaseRecord, "category" | "amount" | "costBucket">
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

export function costBreakdown(lines: Line[], rules: Rules) {
  const totals = { food: 0, packaging: 0, other: 0 }
  const detail = new Map<string, {
    category: string
    bucket: PurchaseCostBucket
    amount: number
    count: number
  }>()
  for (const line of lines) {
    const bucket = postedBucket(line, rules)
    const cents = Math.round((line.amount + Number.EPSILON) * 100)
    totals[bucket] += cents
    const key = bucket + "/" + line.category
    const entry = detail.get(key) ?? { category: line.category, bucket, amount: 0, count: 0 }
    entry.amount += cents
    entry.count++
    detail.set(key, entry)
  }
  return {
    foodCost: totals.food / 100,
    packagingCost: totals.packaging / 100,
    otherPurchases: totals.other / 100,
    purchaseTotal: (totals.food + totals.packaging + totals.other) / 100,
    categories: Array.from(detail.values(), (entry) => ({
      ...entry,
      amount: entry.amount / 100,
      name: rules.purchaseCategoryDefinitions.find((c) => c.id === entry.category)?.name ?? entry.category,
    })).sort((a, b) => b.amount - a.amount),
  }
}
