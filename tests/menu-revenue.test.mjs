import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import ts from 'typescript'

const source = await fs.readFile(new URL('../src/lib/menuRevenue.ts', import.meta.url), 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const { withMenuRevenue } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
const records = [
  { id: 'menu-day', revenue: 500, cashAmount: 500 },
  { id: 'legacy-day', revenue: 180, cashAmount: 180 },
]
const sales = [
  { businessRecordId: 'menu-day', quantity: 3, unitPrice: 108 },
  { businessRecordId: 'menu-day', quantity: 2, unitPrice: 90 },
]
const result = withMenuRevenue(records, sales)
assert.equal(result[0].revenue, 504)
assert.equal(result[1].revenue, 180)
assert.equal(result[0].cashAmount, 500)
assert.equal(records[0].revenue, 500)
console.log('PASS: menu meals × saved store price; legacy revenue and payment reconciliation preserved')
