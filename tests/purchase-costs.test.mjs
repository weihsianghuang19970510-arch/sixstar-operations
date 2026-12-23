import assert from "node:assert/strict"
import fs from "node:fs/promises"
import ts from "typescript"

async function load(path) {
  const source = await fs.readFile(new URL(path, import.meta.url), "utf8")
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`)
}

const { supplierMatches, currentBucket, draftBucket, postedBucket, costBreakdown } =
  await load("../src/lib/purchaseCosts.ts")
const { readPages } = await load("../src/data/readPages.ts")
const supplier = { active: true, categories: ["oil", "dry", "spice", "custom", "wash"] }
const rules = {
  foodCostCategories: ["oil", "dry", "spice"],
  purchaseCategoryDefinitions: [
    { id: "oil", name: "食用油" },
    { id: "dry", name: "乾貨", legacyBucket: "other" },
    { id: "spice", name: "調味料" },
    { id: "custom", name: "外帶餐盒", isPackaging: true },
    { id: "wash", name: "清潔用品" },
  ],
}
assert.equal(supplierMatches(supplier, "dry"), true)
assert.equal(supplierMatches(supplier, "custom"), true)
assert.equal(supplierMatches(supplier, "company"), false)
assert.equal(supplierMatches({ ...supplier, active: false }, "oil"), false)
const amounts = [2000, 700, 800, 1000, 500]
const saved = supplier.categories.map((category, index) => ({
  category, amount: amounts[index], supplierName: "同一供應商", costBucket: currentBucket(category, rules),
}))
const total = costBreakdown(saved, rules)
assert.deepEqual([total.purchaseTotal, total.foodCost, total.packagingCost, total.otherPurchases],
  [5000, 3500, 1000, 500])
const old = { category: "dry", amount: 50 }
assert.equal(postedBucket(old, rules), "other")
assert.equal(draftBucket("dry", rules, old), "other")
assert.equal(draftBucket("dry", rules), "food")
assert.equal(draftBucket("oil", rules, old), "food")
assert.equal(draftBucket("wash", rules, saved[0]), "other")
assert.equal(costBreakdown([old, saved[1]], rules).categories.length, 2)
const revised = { ...rules, foodCostCategories: ["wash"] }
assert.deepEqual(costBreakdown(saved, revised), total)
assert.equal(currentBucket("wash", revised), "food")
assert.equal(costBreakdown([{...old,amount: 0.1},{...old,amount: 0.2}], rules).purchaseTotal, 0.3)
const data = Array.from({ length: 1516 }, (_, i) => i)
assert.deepEqual(await readPages((start, end) => Promise.resolve({
  data: data.slice(start, end + 1), error: null,
})), data)
await assert.rejects(readPages(() => Promise.resolve({ data: null, error: Error("read failed") })))
console.log("Purchase rule, split total, history, and pagination checks passed")
