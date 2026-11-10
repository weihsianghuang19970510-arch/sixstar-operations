import assert from "node:assert/strict"
import fs from "node:fs/promises"
import ts from "typescript"

const source = await fs.readFile(new URL("../src/lib/menuSalesExport.ts", import.meta.url), "utf8")
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const { menuSalesExportSheets } = await import(
  `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
)
const stores = [
  { id: "shop", name: "大業店", storeType: "retail" },
  { id: "factory", name: "美光", storeType: "factory" },
]
const records = [
  { storeId: "shop", businessDate: "2026-11-04", revenue: 190 },
  { storeId: "factory", businessDate: "2026-11-04", revenue: 200 },
]
const sales = [
  {
    storeId: "shop",
    businessDate: "2026-11-04",
    code: "M001",
    name: "雞腿",
    quantity: 2,
    unitPrice: 100,
  },
  {
    storeId: "factory",
    businessDate: "2026-11-04",
    code: "M001",
    name: "雞腿",
    quantity: 2,
    unitPrice: 100,
  },
]
const [detail, daily, byStore] = menuSalesExportSheets(records, sales, stores)
assert.equal(detail.rows.length, 2)
assert.deepEqual(daily.rows[0].slice(-4), [200, 190, 10, "完整"])
assert.deepEqual(daily.rows[1].slice(-4), [200, 200, 0, "完整"])
assert.equal(byStore.rows.length, 2)
console.log("PASS: exported meal counts, gross value, actual revenue, and unallocated difference")
