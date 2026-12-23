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

const { qAmount, qConversion, qBucket, qSearch } = await load("../src/lib/qCatalog.ts")
const { countsAsFood } = await load("../src/lib/purchaseCosts.ts")
const qLines = ["食材","餐點包材","飲品","飲品包材","營運用品"].map((qKind,i)=>({
  category:"q_catalog", qKind, qCategory:"分類"+i, qDetail:"細項", costBucket:qBucket(qKind),
  amount:[300,120,60,20,45][i], supplierName:"同一供應商"
}))
const split = costBreakdown([...qLines, saved[3], old],rules)
assert.deepEqual([split.pureFoodCost,split.foodCost,split.packagingCost,split.mealPackaging,split.otherPurchases,
  split.drinkCost,split.drinkPackaging,split.operatingPurchases,split.purchaseTotal],[300,420,1120,120,175,60,20,95,1595])
assert.equal(split.pureFoodCost+split.packagingCost+split.otherPurchases,split.purchaseTotal)
assert.equal(split.categories.filter(row=>row.included).reduce((s,row)=>s+row.amount,0),420)
assert.equal(countsAsFood(saved[3],rules),false)
assert.deepEqual(qLines.map(row=>countsAsFood(row,rules)),[true,true,false,false,false])
assert.equal(qAmount("1","1.005"),1.01)
assert.equal(qAmount("2.5","15.25"),38.13)
assert.equal(qAmount("2.12345","1"),0)
assert.equal(qAmount("","5"),0)
assert.equal(qAmount("2","0"),0)
assert.equal(qConversion(null,"台斤","A").factor,0.6)
assert.equal(qConversion(null,"箱","A"),undefined)
const conversions=[{supplierId:"",unit:"箱",factor:10,baseUnit:"公斤"},{supplierId:"A",unit:"箱",factor:12,baseUnit:"公斤"}]
assert.equal(qConversion({conversions},"箱","A").factor,12)
assert.equal(qConversion({conversions},"箱","B").factor,10)
const goods=[{code:"Q20033",name:"大A",aliases:"大陸妹"},{code:"Q13001",name:"豬血",aliases:""},{code:"Q13018",name:"豬血",aliases:""}]
for(const term of ["大陸妹","大a","q20033","２００３３","Ｑ２００３３"])assert.equal(qSearch(goods,term)[0].code,"Q20033")
assert.equal(qSearch(goods,"豬血").length,2)
assert.equal(qSearch(goods,"豬血",[{q_code:"Q13018"}])[0].code,"Q13018")
assert.equal(qSearch(goods,"Q13001",[{q_code:"Q13018"}])[0].code,"Q13001")
console.log("Q-code lookup, rounding, history, supplier units and non-overlap checks passed")
