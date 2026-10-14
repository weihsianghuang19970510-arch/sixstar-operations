import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'
import ExcelJS from 'exceljs'

const asModule = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`
const compile = async path => ts.transpileModule(await fs.readFile(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const excel = pathToFileURL(createRequire(import.meta.url).resolve('exceljs')).href
const excelDownload = asModule(await compile('../src/lib/excelDownload.ts'))
const code = (await compile('../src/lib/managementWorkbook.ts')).replace('"./excelDownload"', JSON.stringify(excelDownload)).replace('"exceljs"', JSON.stringify(excel))
const { buildManagementWorkbook } = await import(asModule(code))
const transparentPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL/nwAAAABJRU5ErkJggg=='
globalThis.document = { createElement: () => ({ getContext: () => ({ fillRect() {}, fillText() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, arc() {}, closePath() {}, fill() {} }), toDataURL: () => transparentPng }) }

const options = { start: '2026-09-01', end: '2026-09-21', storeLabel: '大業店', storeNames: ['大業店'], foodCostCategoryLabels: ['食材'], foodCostSuppliers: [], wasteRatioBasis: 'revenue' }
const sources = [
  { name: '營業紀錄', headers: ['日期', '門市', '現金', '電子支付', '外送平台', '員工刷餐', '月結客戶', '待結款項', '收入合計', '備註'], rows: [['2026-09-01', '大業店', 10000, 2000, 1000, 1000, 500, 700, 15200, '測試備註']] },
  { name: '固定成本', headers: ['月份', '門市', '房租', '合計', '備註'], rows: [['2026-09', '大業店', 30000, 30000, '']] },
]
const book = await buildManagementWorkbook(sources, options)
const loaded = new ExcelJS.Workbook()
await loaded.xlsx.load(await book.xlsx.writeBuffer())
assert.deepEqual(loaded.worksheets.map(sheet => sheet.name), ['門市_大業店', '全部門市', '營業紀錄', '固定成本'])
const summary = loaded.getWorksheet('門市_大業店')
assert.equal(summary.getCell('A1').value, '六星便當｜營運管理報告')
assert.equal(summary.getCell('A1').fill.fgColor.argb, 'FF18181B')
assert.equal(summary.getCell('A5').value, 15200)
assert.equal(summary.getCell('D5').value, 15200)
assert.equal(summary.getCell('G5').value, 21000)
assert.equal(summary.getCell('J5').value, -5800)
assert.match(summary.getCell('A84').value, /月結與待結/)
const detail = loaded.getWorksheet('營業紀錄')
assert.equal(detail.getCell('A4').value, '日期')
assert.equal(detail.getCell('F5').value, 1000)
assert.equal(detail.getCell('G5').value, 500)
assert.equal(detail.getCell('H5').value, 700)
assert.equal(detail.getCell('J5').value, '測試備註')
assert.equal(detail.getCell('K4').value, '占同店收入合計 %')
assert.equal(detail.getCell('K5').value, 1)
assert.equal(detail.getCell('A4').fill.fgColor.argb, 'FF18181B')
assert.equal(detail.getColumn(10).width, 30)
assert.equal(detail.views[0].ySplit, 4)
const partial = await buildManagementWorkbook([sources[0]], options)
assert.equal(partial.getWorksheet('門市_大業店').getCell('G5').value, '—')
assert.equal(partial.getWorksheet('門市_大業店').getCell('J5').value, '—')
const multiStore = await buildManagementWorkbook([{ ...sources[0], rows: [...sources[0].rows, ['2026-09-01', '松山店', 3000, 0, 0, 0, 0, 0, 3000, '']] }], { ...options, storeNames: ['大業店', '松山店'] })
const reopened = new ExcelJS.Workbook()
await reopened.xlsx.load(await multiStore.xlsx.writeBuffer())
assert.deepEqual(reopened.worksheets.slice(0, 3).map(sheet => sheet.name), ['門市_大業店', '門市_松山店', '全部門市'])
assert.equal(reopened.getWorksheet('門市_大業店').getCell('A5').value, 15200)
assert.equal(reopened.getWorksheet('門市_松山店').getCell('A5').value, 3000)
assert.equal(reopened.getWorksheet('全部門市').getCell('A5').value, 18200)
assert.equal(reopened.getWorksheet('門市_大業店').getCell('B3').value.text, '松山店')
assert.equal(reopened.getWorksheet('營業紀錄').getCell('K6').value, 1)
console.log('PASS: management XLSX roundtrip, black-first styling, 21/30 fixed-cost allocation, omitted-cost transparency')
