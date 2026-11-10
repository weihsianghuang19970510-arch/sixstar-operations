import assert from "node:assert/strict"
import fs from "node:fs/promises"
import ts from "typescript"

const source = await fs.readFile(new URL("../src/lib/menuRevenue.ts", import.meta.url), "utf8")
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const { withMenuRevenue } = await import(
  `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
)
const records = [
  {
    id: "menu-day",
    storeId: "retail",
    revenue: 500,
    cashAmount: 500,
    electronicPaymentAmount: 0,
    deliveryPlatformAmount: 0,
    employeeMealCardAmount: 0,
    monthlyCustomerAmount: 0,
    pendingSettlementAmount: 0,
  },
  {
    id: "legacy-day",
    storeId: "retail",
    revenue: 180,
    cashAmount: 180,
    electronicPaymentAmount: 0,
    deliveryPlatformAmount: 0,
    employeeMealCardAmount: 0,
    monthlyCustomerAmount: 0,
    pendingSettlementAmount: 0,
  },
  {
    id: "factory-day",
    storeId: "factory",
    revenue: 0,
    cashAmount: 0,
    electronicPaymentAmount: 0,
    deliveryPlatformAmount: 0,
    employeeMealCardAmount: 0,
    monthlyCustomerAmount: 0,
    pendingSettlementAmount: 0,
  },
]
const sales = [
  { businessRecordId: "menu-day", quantity: 3, unitPrice: 108 },
  { businessRecordId: "menu-day", quantity: 2, unitPrice: 90 },
  { businessRecordId: "factory-day", quantity: 3, unitPrice: 108 },
]
const result = withMenuRevenue(records, sales, [
  { id: "retail", storeType: "retail" },
  { id: "factory", storeType: "factory" },
])
assert.equal(result[0].revenue, 500)
assert.equal(result[1].revenue, 180)
assert.equal(result[2].revenue, 324)
assert.equal(result[0].cashAmount, 500)
assert.equal(records[0].revenue, 500)
const oldFactory = withMenuRevenue(
  [{ ...records[2], cashAmount: 608004 }],
  [{ ...sales[2], unitPrice: 0 }],
  [{ id: "factory", storeType: "factory" }],
)
assert.equal(oldFactory[0].revenue, 608004)
console.log("PASS: discounted proceeds, full-price factory sales, and legacy revenue")
