import assert from "node:assert/strict"
import fs from "node:fs/promises"
import ts from "typescript"

const source = await fs.readFile(
  new URL("../src/lib/productUnitSelection.ts", import.meta.url),
  "utf8",
)
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const { selectCostUnitId, calculatePackagingFactors } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
)
const units = [
  { id: "old-id", name: "份", code: "portion", is_active: true },
  { id: "new-id", name: "公斤", code: "kg", is_active: true },
  { id: "disabled-id", name: "台斤", code: "jin", is_active: false },
]
assert.equal(selectCostUnitId({ unit: "公斤", costUnitId: "old-id" }, units), "new-id")
assert.equal(selectCostUnitId({ unit: "kg", costUnitId: "old-id" }, units), "new-id")
assert.equal(selectCostUnitId({ unit: "台斤", costUnitId: "old-id" }, units), null)
assert.equal(selectCostUnitId({ unit: "不存在", costUnitId: "old-id" }, units), null)
assert.deepEqual(
  calculatePackagingFactors({
    unitsPerBox: 5,
    unitsPerPack: 10,
    unitsPerServing: 0,
    baseIsBox: false,
    baseIsPack: false,
  }),
  { boxFactor: 50, packFactor: 10 },
)
assert.deepEqual(
  calculatePackagingFactors({
    unitsPerBox: 5,
    unitsPerPack: 10,
    unitsPerServing: 0,
    baseIsBox: true,
    baseIsPack: false,
  }),
  { boxFactor: 1, packFactor: 0.2 },
)
assert.deepEqual(
  calculatePackagingFactors({
    unitsPerBox: 5,
    unitsPerPack: 10,
    unitsPerServing: 0,
    baseIsBox: false,
    baseIsPack: true,
  }),
  { boxFactor: 5, packFactor: 1 },
)
assert.deepEqual(
  calculatePackagingFactors({
    unitsPerBox: 5,
    unitsPerPack: 1000,
    unitsPerServing: 120,
    baseIsBox: false,
    baseIsPack: false,
  }),
  { boxFactor: 5000 / 120, packFactor: 1000 / 120 },
)
console.log(
  "PASS: visible cost unit wins over stale stored ID; box and pack factors follow selected base unit",
)
