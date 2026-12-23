import assert from "node:assert/strict"
import fs from "node:fs/promises"
import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"
import ts from "typescript"
import ExcelJS from "exceljs"

const asModule = (code) => `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
const compile = async (path) =>
  ts.transpileModule(await fs.readFile(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText
const excel = pathToFileURL(createRequire(import.meta.url).resolve("exceljs")).href
const excelDownload = asModule(await compile("../src/lib/excelDownload.ts"))
const code = (await compile("../src/lib/managementWorkbook.ts"))
  .replace('"./excelDownload"', JSON.stringify(excelDownload))
  .replace('"exceljs"', JSON.stringify(excel))
const { buildManagementWorkbook } = await import(asModule(code))

const options = {
  start: "2026-09-01",
  end: "2026-09-21",
  storeLabel: "大業店",
  storeNames: ["大業店"],
  foodCostCategoryLabels: ["食材"],
  wasteRatioBasis: "revenue",
}
const sources = [
  {
    name: "營業紀錄",
    headers: [
      "日期",
      "門市",
      "現金",
      "電子支付",
      "外送平台",
      "員工刷餐",
      "月結客戶",
      "待結款項",
      "收入合計",
      "備註",
    ],
    rows: [["2026-09-01", "大業店", 10000, 2000, 1000, 1000, 500, 700, 15200, "測試備註"]],
  },
  {
    name: "固定成本",
    headers: ["月份", "門市", "房租", "合計", "備註"],
    rows: [["2026-09", "大業店", 30000, 30000, ""]],
  },
]
const book = await buildManagementWorkbook(sources, options)
const loaded = new ExcelJS.Workbook()
await loaded.xlsx.load(await book.xlsx.writeBuffer())
assert.deepEqual(
  loaded.worksheets.map((sheet) => sheet.name),
  ["門市_大業店", "數字來源與算法", "門市績效", "每日營運", "分類與供應商", "營業紀錄", "固定成本"],
)
const summary = loaded.getWorksheet("門市_大業店")
assert.equal(summary.getCell("A1").value, "六星便當  營運管理報告")
assert.equal(summary.getCell("A1").fill.fgColor.argb, "FFFFFFFF")
assert.equal(summary.getCell("A5").value, 15200)
assert.equal(summary.getCell("F5").value, 15200)
assert.equal(summary.getCell("K5").value, 21000)
assert.equal(summary.getCell("P5").value, -5800)
assert.match(summary.getCell("A72").value, /月結與待結/)
assert.equal(summary.getImages().length, 0)
assert.equal(summary.getCell("A30").value, "每日營收｜最近 8 日")
assert.equal(summary.getColumn(20).width, 13)
assert.equal(summary.getCell("D32").font.color.argb, "FF3F3F46")
assert.equal(
  loaded.getWorksheet("數字來源與算法").getCell("C11").value,
  "月合計×本報表涵蓋該月日數÷該月總日數",
)
assert.equal(summary.getCell("F25").value, 10000)
assert.equal(summary.getCell("K25").value, 14000)
assert.equal(summary.getCell("P25").value, 1200 / 15200)
const performance = loaded.getWorksheet("門市績效")
assert.equal(performance.getCell("A6").value, "大業店")
assert.equal(performance.getCell("B6").value, 15200)
assert.equal(performance.getCell("K6").value, "")
assert.equal(performance.getCell("M6").value, "")
const daily = loaded.getWorksheet("每日營運")
assert.equal(daily.getCell("A6").value, "2026-09-01")
assert.equal(daily.getCell("C6").value, 15200)
assert.equal(daily.getCell("L6").value, 1000)
assert.equal(daily.getCell("A26").value, "2026-09-21")
assert.equal(daily.getCell("L26").value, 1000)
assert.equal(loaded.getWorksheet("分類與供應商").getCell("A3").value, "資料列數  0")
const detail = loaded.getWorksheet("營業紀錄")
assert.equal(detail.getCell("A4").value, "日期")
assert.equal(detail.getCell("F5").value, 1000)
assert.equal(detail.getCell("G5").value, 500)
assert.equal(detail.getCell("H5").value, 700)
assert.equal(detail.getCell("J5").value, "測試備註")
assert.equal(detail.getCell("K4").value, "占同店收入合計 %")
assert.equal(detail.getCell("K5").value, 1)
assert.equal(detail.getCell("A4").fill.fgColor.argb, "FF18181B")
assert.equal(detail.getColumn(10).width, 30)
assert.equal(detail.views[0].ySplit, 4)
const partial = await buildManagementWorkbook([sources[0]], options)
assert.equal(partial.getWorksheet("門市_大業店").getCell("K5").value, "—")
assert.equal(partial.getWorksheet("門市_大業店").getCell("P5").value, "—")
const multiStore = await buildManagementWorkbook(
  [
    {
      ...sources[0],
      rows: [...sources[0].rows, ["2026-09-01", "松山店", 3000, 0, 0, 0, 0, 0, 3000, ""]],
    },
  ],
  { ...options, storeLabel: "所有可查看門市", storeNames: ["大業店", "松山店"] },
)
const reopened = new ExcelJS.Workbook()
await reopened.xlsx.load(await multiStore.xlsx.writeBuffer())
assert.deepEqual(
  reopened.worksheets.slice(0, 3).map((sheet) => sheet.name),
  ["全部門市", "數字來源與算法", "門市績效"],
)
assert.equal(reopened.getWorksheet("門市_大業店"), undefined)
assert.equal(reopened.getWorksheet("門市_松山店"), undefined)
assert.equal(reopened.getWorksheet("全部門市").getCell("A5").value, 18200)
assert.equal(reopened.getWorksheet("全部門市").getCell("C3").value.text, "門市績效")
assert.equal(reopened.getWorksheet("營業紀錄").getCell("K6").value, 1)
assert.equal(reopened.getWorksheet("門市績效").getCell("B6").value, 15200)
assert.equal(reopened.getWorksheet("門市績效").getCell("B7").value, 3000)
const singleStore = await buildManagementWorkbook(
  [
    {
      ...sources[0],
      rows: [...sources[0].rows, ["2026-09-01", "松山店", 3000, 0, 0, 0, 0, 0, 3000, ""]],
    },
  ],
  { ...options, storeNames: ["大業店", "松山店"] },
)
const singleReopened = new ExcelJS.Workbook()
await singleReopened.xlsx.load(await singleStore.xlsx.writeBuffer())
assert.equal(singleReopened.getWorksheet("全部門市"), undefined)
assert.equal(singleReopened.getWorksheet("門市_松山店"), undefined)
assert.equal(singleReopened.getWorksheet("營業紀錄").getCell("B5").value, "大業店")
assert.equal(singleReopened.getWorksheet("營業紀錄").getCell("B6").value, null)
assert.equal(singleReopened.getWorksheet("門市績效").getCell("A7").value, null)
const completeSources = [
  sources[0],
  {
    name: "進貨紀錄",
    headers: ["日期", "門市", "分類", "供應商", "品項", "金額", "食材成本"],
    rows: [["2026-09-01", "大業店", "食材", "卜蜂", "雞腿", 2000, "是"]],
  },
  {
    name: "報廢紀錄",
    headers: ["日期", "門市", "用途", "品項", "報廢金額"],
    rows: [
      ["2026-09-01", "大業店", "報廢", "雞腿", 100],
      ["2026-09-01", "大業店", "員工餐", "雞腿", 50],
      ["2026-09-01", "大業店", "瑕疵品", "雞腿", 25],
      ["2026-09-01", "大業店", "未來新增原因", "雞腿", 10],
    ],
  },
  sources[1],
  {
    name: "變動成本",
    headers: ["日期", "門市", "分類", "金額"],
    rows: [["2026-09-01", "大業店", "耗材", 300]],
  },
  {
    name: "人事成本",
    headers: ["日期", "門市", "員工", "人事成本"],
    rows: [["2026-09-01", "大業店", "店長", 500]],
  },
]
const complete = await buildManagementWorkbook(completeSources, options)
const completeReopened = new ExcelJS.Workbook()
await completeReopened.xlsx.load(await complete.xlsx.writeBuffer())
const completePerformance = completeReopened.getWorksheet("門市績效")
assert.equal(completePerformance.getCell("M6").value, 23800)
assert.equal(completePerformance.getCell("N6").value, -8600)
assert.equal(completePerformance.getCell("R6").value, 2000 / 15200)
assert.equal(completePerformance.getCell("P6").value, 185)
const completeDaily = completeReopened.getWorksheet("每日營運")
assert.equal(completeDaily.getCell("I6").value, 2000)
assert.equal(completeDaily.getCell("K6").value, 185)
assert.equal(completeDaily.getCell("O6").value, 3800)
const categories = completeReopened.getWorksheet("分類與供應商")
assert.equal(categories.getCell("B6").value, "進貨分類")
assert.equal(categories.getCell("C7").value, "卜蜂")
assert.equal(categories.getCell("E7").value, 1)
console.log(
  "PASS: management XLSX roundtrip, 24 KPIs, 3 analysis tabs, store separation, fixed-cost allocation, omitted-cost transparency",
)

const menuOnly = await buildManagementWorkbook(
  [
    {
      name: "菜單銷售明細",
      headers: ["日期", "門市", "店型", "菜單代碼", "菜單品項", "餐數", "本店單價", "原價金額"],
      rows: [["2026-09-01", "大業店", "一般門市", "M001", "雞腿", 2, 108, 216]],
    },
    {
      name: "每日菜單合計",
      headers: [
        "日期",
        "門市",
        "店型",
        "總餐數",
        "原價金額",
        "實際營業額",
        "原價與實收差額",
        "計價狀態",
      ],
      rows: [["2026-09-01", "大業店", "一般門市", 2, 216, 200, 16, "完整"]],
    },
    {
      name: "門市菜單合計",
      headers: ["門市", "有銷售天數", "總餐數", "原價金額", "實際營業額", "原價與實收差額"],
      rows: [["大業店", 1, 2, 216, 200, 16]],
    },
  ],
  options,
)
const menuOnlyReopened = new ExcelJS.Workbook()
await menuOnlyReopened.xlsx.load(await menuOnly.xlsx.writeBuffer())
assert.deepEqual(
  menuOnlyReopened.worksheets.map((sheet) => sheet.name),
  ["數字來源與算法", "餐數1_大業店_202609", "菜單銷售明細", "每日菜單合計", "門市菜單合計"],
)
assert.equal(menuOnlyReopened.getWorksheet("每日菜單合計").getCell("G5").value, 16)
assert.equal(menuOnlyReopened.getWorksheet("餐數1_大業店_202609").getCell("C6").value, 2)
assert.equal(menuOnlyReopened.getWorksheet("餐數1_大業店_202609").getCell("E6").value, 2)
assert.equal(menuOnlyReopened.getWorksheet("餐數1_大業店_202609").getCell("F6").value, 216)
assert.equal(
  menuOnlyReopened.worksheets.reduce((count, sheet) => count + sheet.getImages().length, 0),
  0,
)
console.log("PASS: menu-only XLSX has daily meal matrix, no embedded images, and opens cleanly")

const qSource = (await compile("../src/lib/qItemWorkbook.ts"))
  .replace('"./excelDownload"', JSON.stringify(excelDownload))
  .replace('"exceljs"', JSON.stringify(excel))
const { populateQWorkbook } = await import(asModule(qSource))
const qBook = new ExcelJS.Workbook()
const qRows = ["食材","餐點包材","飲品","飲品包材","營運用品","停用","保留"].map((kind,i)=>({
  code:"Q9000"+i, name:i===6?"":"樣品"+i, is_active:i<5, aliases:"",default_unit:"包",
  kind,category:"類別"+i,detail:"細項"+i,
  conversions:i===0?[{supplierId:"",unit:"包",factor:0.6,baseUnit:"公斤"}]:[]
}))
populateQWorkbook(qBook,qRows,[])
const savedQ = new ExcelJS.Workbook()
await savedQ.xlsx.load(await qBook.xlsx.writeBuffer())
const indexQ=savedQ.getWorksheet("品項對照")
assert.equal(indexQ.rowCount,10)
assert.equal(indexQ.getCell("D5").value,"是")
assert.equal(indexQ.getCell("D6").value,"否")
assert.equal(indexQ.getCell("C9").value,"停用")
assert.equal(indexQ.getCell("C10").value,"空白保留")
assert.equal(savedQ.getWorksheet("包裝換算").getCell("E4").value,0.6)
assert.equal(savedQ.getWorksheet("分類統計").rowCount,8)
const qReport = await buildManagementWorkbook([sources[0],{
  name:"進貨紀錄",headers:["日期","門市","分類","供應商","品號與品項","金額","食材成本","成本歸屬","分類細項"],
  rows:qRows.slice(0,5).map((q,i)=>["2026-09-01","大業店",q.category,"同一家",q.code+" · "+q.name,(i+1)*100,i<2?"是":"否",q.kind,q.detail])
}],options)
const savedReport=new ExcelJS.Workbook()
await savedReport.xlsx.load(await qReport.xlsx.writeBuffer())
assert.equal(savedReport.getWorksheet("門市績效").getCell("H6").value,300)
assert.equal(savedReport.getWorksheet("每日營運").getCell("I6").value,1500)
assert.equal(savedReport.getWorksheet("每日營運").getCell("J6").value,300)
assert.ok(savedReport.getWorksheet("分類與供應商").getSheetValues().some(r=>r?.[2]==="分類細項"&&r?.[3]==="細項1"&&r?.[4]===200))
console.log("Q workbook and combined food-cost report checks passed")
