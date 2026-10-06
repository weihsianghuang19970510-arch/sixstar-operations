import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'
import ExcelJS from 'exceljs'

const asModule = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`
const compile = async path => ts.transpileModule(await fs.readFile(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const calendar = asModule(await compile('../src/lib/scheduleCalendar.ts'))
const excelDownload = asModule(await compile('../src/lib/excelDownload.ts'))
const { excelFile } = await import(excelDownload)
const excel = pathToFileURL(createRequire(import.meta.url).resolve('exceljs')).href
const moduleCode = (await compile('../src/lib/scheduleExport.ts')).replace('"./scheduleCalendar"', JSON.stringify(calendar)).replace('"./excelDownload"', JSON.stringify(excelDownload)).replace('"exceljs"', JSON.stringify(excel))
const { prepareScheduleExport, createScheduleExcel, createScheduleImages } = await import(asModule(moduleCode))
const people = [{ id: 'a', name: '測試店長', position: 'manager', primaryStoreId: 'one', supportStoreIds: [] }, { id: 'b', name: '測試員工', position: 'staff', primaryStoreId: 'one', supportStoreIds: [] }]
const base = { employeeId: 'a', storeId: 'one', scheduleDate: '2026-10-01', shiftName: '晚班', startTime: '22:00', endTime: '06:00', isLeave: false, note: '不得匯出的私人備註', salary: 99999 }
const records = [base, { ...base, scheduleDate: '2026-10-02', isLeave: true, leaveType: '病' }, { ...base, employeeId: 'hidden', storeId: 'two' }, { ...base, scheduleDate: '2026-09-28' }]
const data = prepareScheduleExport('one', '測試店', '2026-10-02', people, records)
assert.equal(data.rows.length, 2)
assert.equal(data.rows[0].cells[0], '晚班\n22:00–06:00\n（隔日）')
assert.equal(data.rows[0].cells[1], '休假')
assert.equal(data.rows[0].cells[2], '—')
assert.equal(data.days.length, 31)
assert.equal(data.days.at(-1), '2026-10-31')
assert(!JSON.stringify(data).includes('私人'))
assert(!JSON.stringify(data).includes('99999'))
assert(!JSON.stringify(data).includes('病'))
assert.throws(() => prepareScheduleExport('missing', '', '2026-10-02', people, records), /尚無/)
const [file] = await createScheduleExcel(data)
assert(file.name.endsWith('.xlsx'))
assert.equal(file.blob.type, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
assert.equal(excelFile('舊檔名.xls', await file.blob.arrayBuffer()).name, '舊檔名.xlsx')
assert.throws(() => excelFile('假Excel.xls', new TextEncoder().encode('<table></table>')), /產生失敗/)
const book = new ExcelJS.Workbook()
await book.xlsx.load(await file.blob.arrayBuffer())
const sheet = book.getWorksheet('整月班表')
assert.equal(book.worksheets.length, 1)
assert.equal(sheet.getCell('A5').value, '1–15 日')
assert.equal(sheet.getCell('A7').value, '測試店長（店長）')
assert.equal(sheet.getCell('B7').value, data.rows[0].cells[0])
assert.equal(sheet.getCell('C7').value, '休假')
assert.equal(sheet.getCell('P6').value, '15 日（四）')
assert.equal(sheet.getCell('A10').value, '16 日至月底')
assert.equal(sheet.getCell('B11').value, '16 日（五）')
assert.equal(sheet.getCell('Q11').value, '31 日（六）')
assert.equal(sheet.getCell('A12').value, '測試店長（店長）')
assert.equal(sheet.views[0].xSplit, 1)
assert.equal(sheet.pageSetup.orientation, 'landscape')
assert.equal(sheet.pageSetup.paperSize, 8)
assert.equal(sheet.pageSetup.fitToHeight, 1)
const feb = prepareScheduleExport('one', '測試店', '2028-02-01', people, [{ ...base, scheduleDate: '2028-02-29' }])
const [febFile] = await createScheduleExcel(feb)
const febBook = new ExcelJS.Workbook()
await febBook.xlsx.load(await febFile.blob.arrayBuffer())
assert.equal(febBook.getWorksheet('整月班表').getCell('O11').value, '29 日（二）')
const drawn = []
const context = { measureText: value => ({ width: value.length * 11 }), fillRect() {}, fillText: value => drawn.push(value), beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} }
globalThis.document = { fonts: { ready: Promise.resolve() }, createElement: () => ({ width: 0, height: 0, getContext: () => context, toBlob: callback => callback(new Blob(['png'], { type: 'image/png' })) }) }
const images = await createScheduleImages(data)
assert.equal(images.length, 1)
assert(images[0].name.endsWith('.png'))
assert(drawn.includes('1–15 日'))
assert(drawn.includes('16 日至月底'))
console.log('PASS: one-sheet 1–15/16–end XLSX, 29/31 days, print fit, one-image layout, overnight and privacy')
