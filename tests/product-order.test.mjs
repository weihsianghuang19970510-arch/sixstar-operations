import assert from "node:assert/strict"
import fs from "node:fs/promises"
import ts from "typescript"

const source = await fs.readFile(new URL("../src/lib/productSort.ts", import.meta.url), "utf8")
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const { compareProductCodes } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
)
const products = ["P010", "P2", "P001", "P003", "P011", "P002"].map((code) => ({
  code,
  name: code,
}))
assert.deepEqual(
  products.sort(compareProductCodes).map((item) => item.code),
  ["P001", "P002", "P2", "P003", "P010", "P011"],
)
console.log("PASS: product codes use natural numeric order")
