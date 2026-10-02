import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'
import ExcelJS from 'exceljs'

const asModule = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`
const compile = async path => ts.transpileModule(await fs.readFile(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const calendar = asModule(await compile('../src/lib/scheduleCalendar.ts'))
const excel = pathToFileURL(createRequire(import.meta.url).resolve('exceljs')).href
const moduleCode = (await compile('../src/lib/scheduleExport.ts')).replace('"./scheduleCalendar"', JSON.stringify(calendar)).replace('"exceljs"', JSON.stringify(excel))
const { prepareScheduleExport, createScheduleExcel } = await import(asModule(moduleCode))
const people = [{ id: 'a', name: '測試店長', position: 'manager', primaryStoreId: 'one', supportStoreIds: [] }, { id: 'b', name: '測試員工', position: 'staff', primaryStoreId: 'one', supportStoreIds: [] }]
const base = { employeeId: 'a', storeId: 'one', scheduleDate: '2026-09-28', shiftName: '晚班', startTime: '22:00', endTime: '06:00', isLeave: false, note: '不得匯出的私人備註', salary: 99999 }
const records = [base, { ...base, scheduleDate: '2026-09-29', isLeave: true, leaveType: '病' }, { ...base, employeeId: 'hidden', storeId: 'two' }, { ...base, scheduleDate: '2026-10-05' }]
const data = prepareScheduleExport('one', '測試店', '2026-10-02', people, records)
assert.equal(data.rows.length, 2)
assert.equal(data.rows[0].cells[0], '晚班\n22:00–06:00\n（隔日）')
assert.equal(data.rows[0].cells[1], '休假')
assert.equal(data.rows[0].cells[2], '—')
assert.equal(data.days[6], '2026-10-04')
assert(!JSON.stringify(data).includes('私人'))
assert(!JSON.stringify(data).includes('99999'))
assert(!JSON.stringify(data).includes('病'))
assert.throws(() => prepareScheduleExport('missing', '', '2026-10-02', people, records), /尚無/)
const [file] = await createScheduleExcel(data)
assert(file.name.endsWith('.xlsx'))
const book = new ExcelJS.Workbook()
await book.xlsx.load(await file.blob.arrayBuffer())
const sheet = book.getWorksheet('每週班表')
assert.equal(sheet.getCell('A6').value, '測試店長（店長）')
assert.equal(sheet.getCell('B6').value, data.rows[0].cells[0])
assert.equal(sheet.getCell('C6').value, '休假')
assert.equal(sheet.getCell('H5').value, '10-04 星期日')
assert.equal(sheet.views[0].xSplit, 1)
assert.equal(sheet.pageSetup.orientation, 'landscape')
console.log('PASS: week/store filtering, manager, overnight, leave privacy, blank days, empty week, XLSX round-trip and print settings')
