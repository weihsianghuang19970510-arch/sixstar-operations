import type ExcelJS from "exceljs"
import { downloadExcel } from "./excelDownload"

export type WorkbookCell = string | number
export type WorkbookSheet = { name: string; headers: string[]; rows: WorkbookCell[][] }

type ExportOptions = {
  start: string
  end: string
  storeLabel: string
  storeNames?: string[]
  foodCostCategoryLabels: string[]
  foodCostSuppliers?: Array<{ name: string; category: string; include: boolean }>
  wasteRatioBasis: "revenue" | "food_cost"
  allRevenue?: number
  allHours?: number
  allPeople?: number
}

type ChartDatum = { label: string; value: number }

const COLORS = ["#18181B", "#B91C1C", "#52525B", "#15803D", "#A1A1AA", "#7F1D1D", "#71717A"]
const MONEY_HEADERS = new Set(["現金", "電子支付", "外送平台", "員工刷餐", "月結客戶", "待結款項", "收入合計", "金額", "本店單價", "原價金額", "實際營業額", "原價與實收差額", "單位成本", "報廢金額", "人事成本", "房租", "水費", "電費", "瓦斯", "網路", "電話", "其他", "合計", "月薪", "時薪"])

function byName(sheets: WorkbookSheet[], name: string) {
  return sheets.find((sheet) => sheet.name === name)
}

function columnIndex(sheet: WorkbookSheet | undefined, header: string) {
  return sheet?.headers.indexOf(header) ?? -1
}

function numberAt(row: WorkbookCell[], index: number) {
  if (index < 0) return 0
  const value = Number(row[index])
  return Number.isFinite(value) ? value : 0
}

function sumColumn(sheet: WorkbookSheet | undefined, header: string) {
  const index = columnIndex(sheet, header)
  return sheet?.rows.reduce((sum, row) => sum + numberAt(row, index), 0) ?? 0
}

function sumWhere(sheet: WorkbookSheet | undefined, labelHeader: string, labels: string[], valueHeader: string) {
  const labelIndex = columnIndex(sheet, labelHeader)
  const valueIndex = columnIndex(sheet, valueHeader)
  if (!sheet || labelIndex < 0 || valueIndex < 0) return 0
  const accepted = new Set(labels)
  return sheet.rows.reduce((sum, row) => accepted.has(String(row[labelIndex] ?? "")) ? sum + numberAt(row, valueIndex) : sum, 0)
}

function parseIsoDate(value: string) {
  const [year, month, day] = value.split("-").map(Number)
  return new Date(year, month - 1, day)
}

function proratedFixedCost(sheet: WorkbookSheet | undefined, start: string, end: string) {
  if (!sheet) return 0
  const monthIndex = columnIndex(sheet, "月份")
  const totalIndex = columnIndex(sheet, "合計")
  return sheet.rows.reduce((sum, row) => {
    const month = String(row[monthIndex] ?? "")
    const [year, monthNumber] = month.split("-").map(Number)
    if (!year || !monthNumber) return sum
    const days = new Date(year, monthNumber, 0).getDate()
    const monthStart = `${month}-01`
    const monthEnd = `${month}-${String(days).padStart(2, "0")}`
    const rangeStart = monthStart > start ? monthStart : start
    const rangeEnd = monthEnd < end ? monthEnd : end
    if (rangeStart > rangeEnd) return sum
    const coveredDays = Math.floor((parseIsoDate(rangeEnd).getTime() - parseIsoDate(rangeStart).getTime()) / 86400000) + 1
    return sum + numberAt(row, totalIndex) * coveredDays / days
  }, 0)
}

function groupSum(sheet: WorkbookSheet | undefined, labelHeader: string, valueHeader: string): ChartDatum[] {
  const labelIndex = columnIndex(sheet, labelHeader)
  const valueIndex = columnIndex(sheet, valueHeader)
  if (!sheet || labelIndex < 0 || valueIndex < 0) return []
  const grouped = new Map<string, number>()
  sheet.rows.forEach((row) => {
    const label = String(row[labelIndex] || "未分類")
    grouped.set(label, (grouped.get(label) ?? 0) + numberAt(row, valueIndex))
  })
  return [...grouped].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value)
}

function currency(value: number) {
  return new Intl.NumberFormat("zh-TW", { style: "currency", currency: "TWD", maximumFractionDigits: 0 }).format(value)
}

function compact(value: number) {
  return new Intl.NumberFormat("zh-TW", { notation: "compact", maximumFractionDigits: 1 }).format(value)
}

function canvasBase(title: string, subtitle?: string) {
  const canvas = document.createElement("canvas")
  canvas.width = 1000
  canvas.height = 440
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("瀏覽器無法建立圖表")
  ctx.fillStyle = "#FFFFFF"
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = "#B91C1C"
  ctx.fillRect(38, 26, 7, 32)
  ctx.fillStyle = "#18181B"
  ctx.font = "700 28px Arial, sans-serif"
  ctx.fillText(title, 60, 51)
  if (subtitle) {
    ctx.fillStyle = "#71717A"
    ctx.font = "17px Arial, sans-serif"
    ctx.fillText(subtitle, 60, 82)
  }
  ctx.fillStyle = "#E4E4E7"
  ctx.fillRect(38, 95, 924, 1)
  return { canvas, ctx }
}

function emptyChart(title: string, subtitle = "此期間沒有資料，或未選擇對應匯出項目") {
  const { canvas, ctx } = canvasBase(title)
  ctx.fillStyle = "#F4F4F5"
  ctx.fillRect(38, 112, 924, 260)
  ctx.fillStyle = "#71717A"
  ctx.font = "22px Arial, sans-serif"
  ctx.textAlign = "center"
  ctx.fillText(subtitle, 500, 250)
  return canvas.toDataURL("image/png")
}

function lineChart(title: string, data: ChartDatum[]) {
  if (!data.length) return emptyChart(title)
  const total = data.reduce((sum, item) => sum + item.value, 0)
  const { canvas, ctx } = canvasBase(title, `每日收入合計  ·  期間 ${currency(total)}  ·  日均 ${currency(total / data.length)}`)
  const left = 86, top = 112, width = 842, height = 245
  const max = Math.max(...data.map((item) => item.value), 1)
  ctx.strokeStyle = "#E4E4E7"
  ctx.lineWidth = 1
  for (let i = 0; i <= 4; i++) {
    const y = top + height * i / 4
    ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(left + width, y); ctx.stroke()
    ctx.fillStyle = "#71717A"; ctx.font = "15px Arial"; ctx.textAlign = "right"
    ctx.fillText(compact(max * (1 - i / 4)), left - 12, y + 5)
  }
  ctx.strokeStyle = "#B91C1C"
  ctx.lineWidth = 4
  ctx.lineJoin = "round"
  ctx.beginPath()
  data.forEach((item, index) => {
    const x = left + (data.length === 1 ? width / 2 : width * index / (data.length - 1))
    const y = top + height - item.value / max * height
    if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y)
  })
  ctx.stroke()
  data.forEach((item, index) => {
    const x = left + (data.length === 1 ? width / 2 : width * index / (data.length - 1))
    const y = top + height - item.value / max * height
    if (data.length <= 16 || index % Math.ceil(data.length / 16) === 0 || index === data.length - 1) {
      ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = "#B91C1C"; ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill()
    }
    if (index % Math.max(1, Math.ceil(data.length / 7)) === 0 || index === data.length - 1) {
      ctx.fillStyle = "#71717A"; ctx.font = "14px Arial"; ctx.textAlign = "center"
      ctx.fillText(item.label.slice(5), x, top + height + 28)
    }
  })
  return canvas.toDataURL("image/png")
}

function donutChart(title: string, data: ChartDatum[]) {
  const positive = data.filter((item) => item.value > 0)
  if (!positive.length) return emptyChart(title)
  const { canvas, ctx } = canvasBase(title, "金額與占比 · 僅顯示有資料的項目")
  const total = positive.reduce((sum, item) => sum + item.value, 0)
  let angle = -Math.PI / 2
  positive.forEach((item, index) => {
    const portion = item.value / total * Math.PI * 2
    ctx.beginPath(); ctx.moveTo(270, 245); ctx.arc(270, 245, 125, angle, angle + portion); ctx.closePath()
    ctx.fillStyle = COLORS[index % COLORS.length]; ctx.fill(); angle += portion
  })
  ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.arc(270, 245, 72, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = "#18181B"; ctx.font = "700 25px Arial"; ctx.textAlign = "center"; ctx.fillText(compact(total), 270, 252)
  positive.slice(0, 6).forEach((item, index) => {
    const y = 135 + index * 47
    ctx.fillStyle = COLORS[index % COLORS.length]; ctx.fillRect(500, y - 16, 20, 20)
    ctx.fillStyle = "#27272A"; ctx.font = "17px Arial"; ctx.textAlign = "left"
    ctx.fillText(item.label, 535, y)
    ctx.fillStyle = "#52525B"; ctx.font = "16px Arial"; ctx.textAlign = "right"
    ctx.fillText(`${currency(item.value)}  ·  ${(item.value / total * 100).toFixed(1)}%`, 945, y)
  })
  return canvas.toDataURL("image/png")
}

function horizontalBarChart(title: string, data: ChartDatum[], limit = 7) {
  const rows = data.filter((item) => item.value > 0).slice(0, limit)
  if (!rows.length) return emptyChart(title)
  const { canvas, ctx } = canvasBase(title, "依金額排序 · 同時列出占比")
  const max = Math.max(...rows.map((item) => item.value), 1)
  const total = data.reduce((sum, item) => sum + Math.max(0, item.value), 0)
  rows.forEach((item, index) => {
    const y = 115 + index * 43
    const width = 480 * item.value / max
    ctx.fillStyle = "#F4F4F5"; ctx.fillRect(335, y, 480, 22)
    ctx.fillStyle = index === 0 ? "#B91C1C" : "#27272A"; ctx.fillRect(335, y, width, 22)
    ctx.fillStyle = "#27272A"; ctx.font = "17px Arial"; ctx.textAlign = "right"
    const label = item.label.length > 14 ? `${item.label.slice(0, 13)}…` : item.label
    ctx.fillText(label, 315, y + 17)
    ctx.textAlign = "right"; ctx.font = "15px Arial"; ctx.fillText(`${compact(item.value)} · ${total ? (item.value / total * 100).toFixed(1) : "0.0"}%`, 950, y + 17)
  })
  return canvas.toDataURL("image/png")
}

function dailyRevenueData(sheet: WorkbookSheet | undefined) {
  return groupSum(sheet, "日期", "收入合計").sort((a, b) => a.label.localeCompare(b.label))
}

function rowsForStore(source: WorkbookSheet | undefined, store: string) {
  if (!source) return undefined
  const storeIndex = source.headers.indexOf("門市") >= 0 ? source.headers.indexOf("門市") : source.headers.indexOf("主要門市")
  return store === "全部門市" || storeIndex < 0 ? source : { ...source, rows: source.rows.filter((row) => String(row[storeIndex]) === store) }
}

function dailyFixedCost(source: WorkbookSheet | undefined, day: string) {
  if (!source) return 0
  const month = day.slice(0, 7)
  const [year, monthNumber] = month.split("-").map(Number)
  const days = new Date(year, monthNumber, 0).getDate()
  return sumWhere(source, "月份", [month], "合計") / days
}

function dailySum(source: WorkbookSheet | undefined, day: string, header: string) {
  return sumWhere(source, "日期", [day], header)
}

function foodCostTotal(source: WorkbookSheet | undefined) {
  return sumWhere(source, "食材成本", ["是"], "金額")
}

function addAnalysisSheet(workbook: ExcelJS.Workbook, name: string, subtitle: string, headers: string[], rows: WorkbookCell[][], percentColumns: string[] = []) {
  const sheet = workbook.addWorksheet(name, { views: [{ state: "frozen", ySplit: 5, xSplit: Math.min(2, headers.length), showGridLines: false }] })
  sheet.properties.tabColor = { argb: "FFB91C1C" }
  sheet.properties.defaultRowHeight = 22
  sheet.mergeCells(1, 1, 1, headers.length)
  sheet.mergeCells(2, 1, 2, headers.length)
  sheet.getRow(1).height = 38
  sheet.getRow(2).height = 29
  const title = sheet.getCell("A1")
  title.value = `六星便當  /  ${name}`
  title.font = { name: "Arial", size: 19, bold: true, color: { argb: "FFFFFFFF" } }
  title.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF18181B" } }
  title.alignment = { vertical: "middle", indent: 1 }
  const context = sheet.getCell("A2")
  context.value = subtitle
  context.font = { name: "Arial", size: 10, color: { argb: "FF52525B" } }
  context.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF4F4F5" } }
  context.alignment = { vertical: "middle", indent: 1 }
  sheet.getCell("A3").value = `資料列數  ${rows.length.toLocaleString("zh-TW")}`
  sheet.getCell("A3").font = { name: "Arial", size: 10, bold: true, color: { argb: "FFB91C1C" } }
  sheet.mergeCells(4, 1, 4, headers.length)
  sheet.getRow(4).height = 27
  const note = sheet.getCell("A4")
  note.value = name === "每日營運" ? "口徑｜月結及待結只計一次營收；固定成本按當月日數分攤；報廢成本為分析指標，不再次加入支出。" : name === "門市績效" ? "口徑｜營運餘額需同時匯出進貨、固定、變動、人事資料才顯示；比率以同店營業收入為分母。" : "口徑｜各分類、供應商、品項占比以同門市同分析類型總額為分母。"
  note.font = { name: "Arial", size: 10, color: { argb: "FF52525B" } }
  note.alignment = { vertical: "middle", indent: 1 }
  const table = sheet.addTable({ name: `Analysis${workbook.worksheets.length}`, ref: "A5", headerRow: true, totalsRow: false, style: { theme: "TableStyleLight1", showRowStripes: false }, columns: headers.map((header) => ({ name: header })), rows })
  table.commit()
  headers.forEach((header, index) => {
    const column = sheet.getColumn(index + 1)
    column.width = ["日期", "門市"].includes(header) ? 17 : header === "分類 / 項目" ? 28 : 16
    column.alignment = { vertical: "middle", horizontal: index < 2 ? "left" : "right" }
    if (percentColumns.includes(header)) column.numFmt = "0.0%"
    else if (header.includes("工時")) column.numFmt = '0.0" 小時"'
    else if (header.includes("天數")) column.numFmt = '0" 天"'
    else if (!["日期", "門市", "分類 / 項目", "分析類型"].includes(header)) column.numFmt = '"$"#,##0;[Red]("$"#,##0);"—"'
  })
  const headerRow = sheet.getRow(5)
  headerRow.height = 30
  headerRow.eachCell((cell) => {
    cell.font = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } }
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF18181B" } }
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true }
  })
  rows.forEach((_, index) => {
    const row = sheet.getRow(index + 6)
    row.height = 25
    row.eachCell((cell, col) => {
      cell.font = { name: "Arial", size: 10, color: { argb: col <= 2 ? "FF18181B" : "FF3F3F46" }, bold: col <= 2 }
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: index % 2 ? "FFF4F4F5" : "FFFFFFFF" } }
      cell.border = { bottom: { style: "hair", color: { argb: "FFE4E4E7" } } }
    })
  })
  sheet.autoFilter = { from: { row: 5, column: 1 }, to: { row: Math.max(6, rows.length + 5), column: headers.length } }
  sheet.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }
}

function addOperationalAnalysis(workbook: ExcelJS.Workbook, sources: WorkbookSheet[], options: ExportOptions, stores: string[]) {
  const business = byName(sources, "營業紀錄")
  const purchases = byName(sources, "進貨紀錄")
  const waste = byName(sources, "報廢紀錄")
  const fixed = byName(sources, "固定成本")
  const variable = byName(sources, "變動成本")
  const labor = byName(sources, "人事成本")
  const schedule = byName(sources, "排班紀錄")
  const context = `${options.start} 至 ${options.end}  ｜  僅採用本次有權限且已勾選的資料；空白代表未匯出，並非零。`
  const recordedStores = sources.flatMap((source) => {
    const index = source.headers.indexOf("門市") >= 0 ? source.headers.indexOf("門市") : source.headers.indexOf("主要門市")
    return index < 0 ? [] : source.rows.map((row) => String(row[index] ?? "")).filter(Boolean)
  })
  const storeList = [...new Set([...stores, ...recordedStores])]
  if (!storeList.length) storeList.push(options.storeLabel === "所有可查看門市" ? "全部門市" : options.storeLabel)
  const comparisonRows = storeList.map((store) => {
    const b = rowsForStore(business, store), p = rowsForStore(purchases, store), w = rowsForStore(waste, store)
    const f = rowsForStore(fixed, store), v = rowsForStore(variable, store), l = rowsForStore(labor, store), s = rowsForStore(schedule, store)
    const revenue = sumColumn(b, "收入合計"), purchase = sumColumn(p, "金額"), fixedCost = proratedFixedCost(f, options.start, options.end)
    const variableCost = sumColumn(v, "金額"), laborCost = sumColumn(l, "人事成本")
    const hasAllCosts = Boolean(p && f && v && l)
    const days = new Set((b?.rows ?? []).map((row) => String(row[columnIndex(b, "日期")]))).size
    const wasteCost = sumColumn(w, "報廢金額")
    return [store, b ? revenue : "", b ? days : "", b && days ? revenue / days : "", b ? sumColumn(b, "月結客戶") + sumColumn(b, "待結款項") : "", b && revenue ? (sumColumn(b, "月結客戶") + sumColumn(b, "待結款項")) / revenue : "", p ? purchase : "", p ? foodCostTotal(p) : "", b && p && revenue ? foodCostTotal(p) / revenue : "", f ? fixedCost : "", v ? variableCost : "", l ? laborCost : "", hasAllCosts ? purchase + fixedCost + variableCost + laborCost : "", b && hasAllCosts ? revenue - purchase - fixedCost - variableCost - laborCost : "", b && hasAllCosts && revenue ? (revenue - purchase - fixedCost - variableCost - laborCost) / revenue : "", w ? wasteCost : "", s ? sumColumn(s, "工時") : "", b && p && revenue ? purchase / revenue : "", b && f && revenue ? fixedCost / revenue : "", b && v && revenue ? variableCost / revenue : "", b && l && revenue ? laborCost / revenue : "", b && w && revenue ? wasteCost / revenue : ""] as WorkbookCell[]
  })
  addAnalysisSheet(workbook, "門市績效", context, ["門市", "營業收入", "營業天數", "平均日營收", "未收款額", "未收款占比", "進貨成本", "食材成本", "食材成本率", "固定成本分攤", "變動成本", "人事成本", "已匯出成本合計", "營運餘額", "營運餘額率", "報廢成本", "排班工時", "進貨成本率", "固定成本率", "變動成本率", "人事成本率", "報廢營收比"], comparisonRows, ["未收款占比", "食材成本率", "營運餘額率", "進貨成本率", "固定成本率", "變動成本率", "人事成本率", "報廢營收比"])

  const datedSources = [business, purchases, waste, variable, labor, schedule].filter((source): source is WorkbookSheet => Boolean(source))
  const dailyRows: WorkbookCell[][] = []
  storeList.forEach((store) => {
    const scoped = datedSources.map((source) => rowsForStore(source, store)!)
    const dates = new Set<string>()
    scoped.forEach((source) => source.rows.forEach((row) => { const date = String(row[columnIndex(source, "日期")] ?? ""); if (date >= options.start && date <= options.end) dates.add(date) }))
    if (fixed) {
      for (let timestamp = parseIsoDate(options.start).getTime(), last = parseIsoDate(options.end).getTime(); timestamp <= last; timestamp += 86400000) {
        const day = new Date(timestamp)
        dates.add(`${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`)
      }
    }
    for (const day of [...dates].sort()) {
      const b = rowsForStore(business, store), p = rowsForStore(purchases, store), w = rowsForStore(waste, store)
      const f = rowsForStore(fixed, store), v = rowsForStore(variable, store), l = rowsForStore(labor, store), s = rowsForStore(schedule, store)
      const revenue = dailySum(b, day, "收入合計"), purchase = dailySum(p, day, "金額"), fixedCost = dailyFixedCost(f, day)
      const variableCost = dailySum(v, day, "金額"), laborCost = dailySum(l, day, "人事成本")
      const cost = purchase + fixedCost + variableCost + laborCost
      const hasAllCosts = Boolean(p && f && v && l)
      dailyRows.push([day, store, b ? revenue : "", b ? dailySum(b, day, "現金") : "", b ? dailySum(b, day, "電子支付") : "", b ? dailySum(b, day, "外送平台") : "", b ? dailySum(b, day, "員工刷餐") : "", b ? dailySum(b, day, "月結客戶") + dailySum(b, day, "待結款項") : "", p ? purchase : "", p ? dailySum({ ...p, rows: p.rows.filter((row) => String(row[columnIndex(p, "食材成本")]) === "是") }, day, "金額") : "", w ? dailySum(w, day, "報廢金額") : "", f ? fixedCost : "", v ? variableCost : "", l ? laborCost : "", hasAllCosts ? cost : "", b && hasAllCosts ? revenue - cost : "", b && p && revenue ? dailySum({ ...p, rows: p.rows.filter((row) => String(row[columnIndex(p, "食材成本")]) === "是") }, day, "金額") / revenue : "", s ? dailySum(s, day, "工時") : ""])
    }
  })
  addAnalysisSheet(workbook, "每日營運", context, ["日期", "門市", "營業收入", "現金", "電子支付", "外送平台", "員工刷餐", "月結與待結", "進貨成本", "食材成本", "報廢成本", "固定成本分攤", "變動成本", "人事成本", "已匯出成本合計", "營運餘額", "食材成本率", "排班工時"], dailyRows, ["食材成本率"])

  const categoryRows: WorkbookCell[][] = []
  storeList.forEach((store) => {
    for (const [source, field, amount, type] of [[purchases, "分類", "金額", "進貨分類"], [purchases, "供應商", "金額", "進貨供應商"], [purchases, "品項", "金額", "進貨品項"], [variable, "分類", "金額", "變動成本分類"], [waste, "品項", "報廢金額", "報廢品項"]] as const) {
      const scoped = rowsForStore(source, store)
      const total = sumColumn(scoped, amount)
      groupSum(scoped, field, amount).forEach((item) => categoryRows.push([store, type, item.label, item.value, total ? item.value / total : 0]))
    }
  })
  addAnalysisSheet(workbook, "分類與供應商", context, ["門市", "分析類型", "分類 / 項目", "金額", "同類占比"], categoryRows, ["同類占比"])
}

function addChart(workbook: ExcelJS.Workbook, sheet: ExcelJS.Worksheet, base64: string, col: number, row: number) {
  const id = workbook.addImage({ base64, extension: "png" })
  sheet.addImage(id, `${String.fromCharCode(65 + col)}${row + 1}:${String.fromCharCode(70 + col)}${row + 16}`)
}

function detailColumnWidth(header: string) {
  if (["備註", "其他說明", "支出內容", "品項", "支援門市"].includes(header)) return 30
  if (["門市", "供應商", "主要門市", "員工", "姓名"].includes(header)) return 20
  if (["日期", "月份"].includes(header)) return 13
  return 12
}

function addDetailSheet(workbook: ExcelJS.Workbook, source: WorkbookSheet, index: number, options: ExportOptions) {
  const sheet = workbook.addWorksheet(source.name.slice(0, 31), { views: [{ state: "frozen", ySplit: 4, showGridLines: false }] })
  sheet.properties.defaultRowHeight = 20
  sheet.getCell("A1").value = `六星營運資料｜${source.name}`
  sheet.getCell("A1").font = { name: "Arial", size: 16, bold: true, color: { argb: "FF18181B" } }
  sheet.getCell("A2").value = `${options.start} 至 ${options.end}｜${options.storeLabel}｜依帳號權限匯出`
  sheet.getCell("A2").font = { name: "Arial", size: 9, italic: true, color: { argb: "FF71717A" } }
  const measure = source.name === "營業紀錄" ? "收入合計" : source.name === "菜單銷售明細" ? "原價金額" : source.name === "每日菜單合計" ? "實際營業額" : source.name === "門市菜單合計" ? "" : source.name === "報廢紀錄" ? "報廢金額" : source.name === "固定成本" ? "合計" : source.name === "排班紀錄" ? "工時" : source.name === "人事成本" ? "人事成本" : source.name === "人員名單" ? "" : "金額"
  const measureIndex = source.headers.indexOf(measure)
  const storeIndex = source.headers.indexOf("門市")
  const totals = new Map<string, number>()
  if (measureIndex >= 0) source.rows.forEach((row) => {
    const key = storeIndex < 0 ? "全部" : String(row[storeIndex])
    totals.set(key, (totals.get(key) ?? 0) + numberAt(row, measureIndex))
  })
  const percentHeader = measureIndex >= 0 ? `占同店${measure} %` : ""
  const displayHeaders = percentHeader ? [...source.headers, percentHeader] : source.headers
  const safeRows = source.rows.map((row) => {
    const values = source.headers.map((_, col) => row[col] ?? "")
    if (!percentHeader) return values
    const key = storeIndex < 0 ? "全部" : String(row[storeIndex])
    const denominator = totals.get(key) ?? 0
    return [...values, denominator > 0 ? numberAt(row, measureIndex) / denominator : ""]
  })
  const table = sheet.addTable({
    name: `ExportTable${index + 1}`,
    ref: "A4",
    headerRow: true,
    totalsRow: false,
    style: { theme: "TableStyleLight1", showRowStripes: false },
    columns: displayHeaders.map((name) => ({ name })),
    rows: safeRows,
  })
  table.commit()
  displayHeaders.forEach((header, colIndex) => {
    const column = sheet.getColumn(colIndex + 1)
    column.width = detailColumnWidth(header)
    column.alignment = { vertical: "middle", horizontal: MONEY_HEADERS.has(header) ? "right" : "left", wrapText: ["備註", "其他說明", "支出內容", "品項", "支援門市"].includes(header) }
    if (MONEY_HEADERS.has(header)) column.numFmt = '"$"#,##0.00;[Red]("$"#,##0.00);-'
    if (["數量", "換算後數量", "工時", "成本倍數"].includes(header)) column.numFmt = "#,##0.00"
    if (header === percentHeader) { column.numFmt = "0.0%"; column.width = 18 }
  })
  sheet.getRow(4).height = 26
  sheet.getRow(4).font = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } }
  sheet.getRow(4).eachCell((cell) => { cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF18181B" } }; cell.alignment = { vertical: "middle" } })
  for (let rowIndex = 5; rowIndex < safeRows.length + 5; rowIndex++) {
    const row = sheet.getRow(rowIndex)
    row.height = 24
    row.eachCell((cell) => { cell.font = { name: "Arial", size: 10, color: { argb: "FF27272A" } }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: rowIndex % 2 ? "FFFFFFFF" : "FFF4F4F5" } } })
  }
  sheet.pageSetup = { orientation: displayHeaders.length > 8 ? "landscape" : "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }
}

function card(sheet: ExcelJS.Worksheet, startCol: number, startRow: number, label: string, value: string | number, format?: string, share?: number | string, shareLabel = "占營收") {
  const endCol = startCol + 2
  sheet.mergeCells(startRow, startCol, startRow, endCol)
  sheet.mergeCells(startRow + 1, startCol, startRow + 1, endCol)
  sheet.mergeCells(startRow + 2, startCol, startRow + 2, endCol)
  const labelCell = sheet.getCell(startRow, startCol)
  labelCell.value = label
  labelCell.font = { name: "Arial", size: 9, bold: true, color: { argb: "FFFFFFFF" } }
  labelCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF18181B" } }
  labelCell.alignment = { horizontal: "center", vertical: "middle" }
  const valueCell = sheet.getCell(startRow + 1, startCol)
  valueCell.value = value
  valueCell.font = { name: "Arial", size: 15, bold: true, color: { argb: "FF18181B" } }
  valueCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF4F4F5" } }
  valueCell.alignment = { horizontal: "center", vertical: "middle" }
  if (format && typeof value === "number") valueCell.numFmt = format
  const shareCell = sheet.getCell(startRow + 2, startCol)
  shareCell.value = share ?? ""
  shareCell.font = { name: "Arial", size: 9, color: { argb: "FF52525B" } }
  shareCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF4F4F5" } }
  shareCell.alignment = { horizontal: "center", vertical: "middle" }
  if (typeof share === "number") shareCell.numFmt = `0.0% "${shareLabel}"`
  for (let row = startRow; row <= startRow + 2; row++) for (let col = startCol; col <= endCol; col++) {
    sheet.getCell(row, col).border = { bottom: { style: "thin", color: { argb: "FFD4D4D8" } }, left: col === startCol ? { style: "thin", color: { argb: "FFD4D4D8" } } : undefined, right: col === endCol ? { style: "thin", color: { argb: "FFD4D4D8" } } : undefined }
  }
}

function addSummarySheet(workbook: ExcelJS.Workbook, sheets: WorkbookSheet[], options: ExportOptions, sheetName: string) {
  const sheet = workbook.addWorksheet(sheetName, { views: [{ state: "frozen", ySplit: 3, showGridLines: false }] })
  sheet.properties.tabColor = { argb: sheetName === "全部門市" ? "FF18181B" : "FFB91C1C" }
  for (let col = 1; col <= 12; col++) sheet.getColumn(col).width = 14
  sheet.properties.defaultRowHeight = 20
  sheet.mergeCells("A1:L1")
  sheet.mergeCells("A2:L2")
  sheet.getRow(1).height = 34
  sheet.getRow(2).height = 26
  sheet.getCell("A1").value = "六星便當  營運管理報告"
  sheet.getCell("A1").font = { name: "Arial", size: 16, bold: true, color: { argb: "FF18181B" } }
  sheet.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFFFF" } }
  sheet.getCell("A1").border = { bottom: { style: "medium", color: { argb: "FFB91C1C" } } }
  sheet.getCell("A1").alignment = { vertical: "middle", indent: 1 }
  sheet.getCell("A2").value = `${options.start} 至 ${options.end}  |  ${options.storeLabel}  |  金額單位：新台幣`
  sheet.getCell("A2").font = { name: "Arial", size: 11, color: { argb: "FF52525B" } }
  sheet.getCell("A2").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFFFF" } }
  sheet.getCell("A2").alignment = { vertical: "middle", indent: 1 }

  const business = byName(sheets, "營業紀錄")
  const purchases = byName(sheets, "進貨紀錄")
  const waste = byName(sheets, "報廢紀錄")
  const fixed = byName(sheets, "固定成本")
  const variable = byName(sheets, "變動成本")
  const schedule = byName(sheets, "排班紀錄")
  const people = byName(sheets, "人員名單")
  const labor = byName(sheets, "人事成本")
  const revenue = sumColumn(business, "收入合計")
  const cash = sumColumn(business, "現金")
  const electronic = sumColumn(business, "電子支付")
  const delivery = sumColumn(business, "外送平台")
  const employeeMealCard = sumColumn(business, "員工刷餐")
  const monthlyCustomer = sumColumn(business, "月結客戶")
  const pendingSettlement = sumColumn(business, "待結款項")
  const purchaseCost = sumColumn(purchases, "金額")
  const foodCost = purchases?.rows.reduce((sum, row) => {
    if (columnIndex(purchases, "食材成本") >= 0)
      return sum + (String(row[columnIndex(purchases, "食材成本")]) === "是" ? numberAt(row, columnIndex(purchases, "金額")) : 0)
    const category = String(row[columnIndex(purchases, "分類")] ?? "")
    const supplier = String(row[columnIndex(purchases, "供應商")] ?? "")
    const override = options.foodCostSuppliers?.find((item) => item.name === supplier && item.category === category)
    return sum + ((override ? override.include : options.foodCostCategoryLabels.includes(category)) ? numberAt(row, columnIndex(purchases, "金額")) : 0)
  }, 0) ?? 0
  const wasteCost = sumColumn(waste, "報廢金額")
  const fixedCost = proratedFixedCost(fixed, options.start, options.end)
  const variableCost = sumColumn(variable, "金額")
  const laborCost = sumColumn(labor, "人事成本")
  const totalCost = purchaseCost + fixedCost + variableCost + laborCost
  const balance = revenue - totalCost
  const days = new Set((business?.rows ?? []).map((row) => String(row[columnIndex(business, "日期")] || "")).filter(Boolean)).size
  const hours = sumColumn(schedule, "工時")
  const money = '"$"#,##0;[Red]("$"#,##0);-'
  const pct = "0.0%"
  const shareOfRevenue = (amount: number) => business && revenue > 0 ? amount / revenue : "—"
  const metrics: Array<[string, string | number, string?, (number | string)?, string?]> = [
    ["營業收入", business ? revenue : "—", money, options.allRevenue ? revenue / options.allRevenue : "—", "占全部門市"],
    ["平均日營收", business && days ? revenue / days : "—", money, business && days ? 1 / days : "—", "占期間營收"],
    ["已匯出成本合計", purchases || fixed || variable || labor ? totalCost : "—", money, shareOfRevenue(totalCost)],
    ["營運餘額（已匯出項目）", business && (purchases || fixed || variable || labor) ? balance : "—", money, shareOfRevenue(balance)],
    ["食材成本率", business && revenue && purchases ? foodCost / revenue : "—", pct],
    [options.wasteRatioBasis === "food_cost" ? "報廢率（占食材成本）" : "報廢率（占營收）", business && waste && (options.wasteRatioBasis === "food_cost" ? foodCost > 0 : revenue > 0) ? wasteCost / (options.wasteRatioBasis === "food_cost" ? foodCost : revenue) : "—", pct],
    ["外送收入占比", business && revenue ? delivery / revenue : "—", pct],
    ["電子支付占比", business && revenue ? electronic / revenue : "—", pct],
    ["員工刷餐占比", business && revenue ? employeeMealCard / revenue : "—", pct],
    ["進貨成本", purchases ? purchaseCost : "—", money, shareOfRevenue(purchaseCost)],
    ["期間固定成本（分攤）", fixed ? fixedCost : "—", money, shareOfRevenue(fixedCost)],
    ["實際人事成本", labor ? laborCost : "—", money, shareOfRevenue(laborCost)],
    ["變動成本", variable ? variableCost : "—", money, shareOfRevenue(variableCost)],
    ["排班總工時", schedule ? hours : "—", "#,##0.0\" 小時\"", options.allHours ? hours / options.allHours : "—", "占全部門市"],
    ["人員筆數", people ? people.rows.length : "—", "#,##0\" 人\"", options.allPeople && people ? people.rows.length / options.allPeople : "—", "占全部門市"],
    ["報廢金額", waste ? wasteCost : "—", money, shareOfRevenue(wasteCost)],
    ["外送平台收入", business ? delivery : "—", money, shareOfRevenue(delivery)],
    ["員工刷餐收入", business ? employeeMealCard : "—", money, shareOfRevenue(employeeMealCard)],
    ["月結客戶", business ? monthlyCustomer : "—", money, shareOfRevenue(monthlyCustomer)],
    ["待結款項", business ? pendingSettlement : "—", money, shareOfRevenue(pendingSettlement)],
    ["月結及待結合計", business ? monthlyCustomer + pendingSettlement : "—", money, shareOfRevenue(monthlyCustomer + pendingSettlement)],
    ["現金收入", business ? cash : "—", money, shareOfRevenue(cash)],
    ["非月結／待結收入", business ? revenue - monthlyCustomer - pendingSettlement : "—", money, shareOfRevenue(revenue - monthlyCustomer - pendingSettlement)],
    ["月結及待結占比", business && revenue ? (monthlyCustomer + pendingSettlement) / revenue : "—", pct],
  ]
  metrics.forEach(([label, value, format, share, shareLabel], index) => card(sheet, index % 4 * 3 + 1, 4 + Math.floor(index / 4) * 4, label, value, format, share, shareLabel))

  const daily = dailyRevenueData(business)
  const revenueMix: ChartDatum[] = [{ label: "現金", value: cash }, { label: "電子支付", value: electronic }, { label: "外送平台", value: delivery }, { label: "員工刷餐", value: employeeMealCard }, { label: "月結客戶", value: monthlyCustomer }, { label: "待結款項", value: pendingSettlement }]
  const costMix: ChartDatum[] = [{ label: "進貨", value: purchaseCost }, { label: "固定成本（分攤）", value: fixedCost }, { label: "人事成本", value: laborCost }, { label: "變動成本", value: variableCost }]
  const storeRevenue = groupSum(business, "門市", "收入合計")
  const purchaseCategories = groupSum(purchases, "分類", "金額")
  const wasteItems = groupSum(waste, "品項", "報廢金額")
  const charts = [
    lineChart("每日營收趨勢", daily),
    donutChart("收入來源占比", revenueMix),
    donutChart("成本結構", costMix),
    horizontalBarChart("各店營收比較", storeRevenue),
    horizontalBarChart("進貨分類排行", purchaseCategories),
    horizontalBarChart("報廢品項排行", wasteItems),
  ]
  ;[[0, 29], [6, 29], [0, 47], [6, 47], [0, 65], [6, 65]].forEach(([col, row], index) => addChart(workbook, sheet, charts[index], col, row))
  sheet.getCell("A84").value = `月結與待結計入營業收入，但尚未收款；同一筆銷售只記一次，收款時不可再次計入新營收。${options.storeLabel === "所有可查看門市" || options.storeLabel === "全部門市" ? "明細包含全部可匯出門市。" : `明細僅包含${options.storeLabel}。`}固定成本按期間天數分攤；成本與營運餘額僅計入本次選取的項目。`
  sheet.mergeCells("A84:L86")
  sheet.getCell("A84").font = { name: "Arial", size: 10, color: { argb: "FF64748B" } }
  sheet.getCell("A84").alignment = { wrapText: true, vertical: "middle" }
  sheet.pageSetup = { printArea: "A1:L86", orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }
}

export async function buildManagementWorkbook(sheets: WorkbookSheet[], options: ExportOptions) {
  const { default: ExcelJSRuntime } = await import("exceljs")
  const workbook = new ExcelJSRuntime.Workbook()
  workbook.creator = "六星便當營運管理"
  workbook.created = new Date()
  const selectedStore = options.storeLabel === "所有可查看門市" || options.storeLabel === "全部門市" ? "" : options.storeLabel
  const exportSheets = selectedStore ? sheets.map((source) => {
    const storeColumn = source.headers.indexOf("門市") >= 0 ? source.headers.indexOf("門市") : source.headers.indexOf("主要門市")
    return storeColumn < 0 ? source : { ...source, rows: source.rows.filter((row) => String(row[storeColumn]) === selectedStore) }
  }) : sheets
  if (exportSheets.length > 0 && exportSheets.every((sheet) => ["菜單銷售明細", "每日菜單合計", "門市菜單合計"].includes(sheet.name))) {
    exportSheets.forEach((sheet, index) => addDetailSheet(workbook, sheet, index, options))
    return workbook
  }
  const storeLabels = [...new Set((options.storeNames ?? []).filter((name) => name && (!selectedStore || name === selectedStore)))]
  const reportOptions = { ...options, allRevenue: sumColumn(byName(exportSheets, "營業紀錄"), "收入合計"), allHours: sumColumn(byName(exportSheets, "排班紀錄"), "工時"), allPeople: byName(exportSheets, "人員名單")?.rows.length ?? 0 }
  const selected = options.storeLabel === "所有可查看門市" ? "全部門市" : options.storeLabel
  const labels = selected === "全部門市" ? [selected, ...storeLabels].filter((label, index, all) => all.indexOf(label) === index) : [selected]
  const dashboardTabs: Array<{ label: string; name: string }> = []
  labels.forEach((label, index) => {
    const scoped = label === "全部門市" ? exportSheets : exportSheets.map((source) => {
      const storeColumn = source.headers.indexOf("門市") >= 0 ? source.headers.indexOf("門市") : source.headers.indexOf("主要門市")
      return storeColumn < 0 ? source : { ...source, rows: source.rows.filter((row) => String(row[storeColumn]) === label) }
    })
    const name = label === "全部門市" ? "全部門市" : `門市_${label}`.replace(/[\\/*?:]/g, "_").replaceAll("[", "_").replaceAll("]", "_").slice(0, 31)
    const sheetName = name || `門市_${index + 1}`
    dashboardTabs.push({ label, name: sheetName })
    addSummarySheet(workbook, scoped, { ...reportOptions, storeLabel: label }, sheetName)
  })
  dashboardTabs.forEach(({ name }) => {
    const sheet = workbook.getWorksheet(name)!
    sheet.getRow(3).height = 27
    dashboardTabs.slice(0, 12).forEach(({ label, name: target }, index) => {
      const cell = sheet.getCell(3, index + 1)
      cell.value = { text: label, hyperlink: `#'${target.replaceAll("'", "''")}'!A1`, tooltip: `查看 ${label} 的數字與圖表` }
      cell.font = { name: "Arial", size: 10, bold: target === name, color: { argb: target === name ? "FFFFFFFF" : "FF52525B" }, underline: false }
      cell.alignment = { horizontal: "center", vertical: "middle" }
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: target === name ? "FF18181B" : "FFF4F4F5" } }
    })
  })
  addOperationalAnalysis(workbook, exportSheets, options, storeLabels)
  exportSheets.forEach((sheet, index) => addDetailSheet(workbook, sheet, index, options))
  return workbook
}

export async function downloadManagementWorkbook(sheets: WorkbookSheet[], options: ExportOptions) {
  const workbook = await buildManagementWorkbook(sheets, options)
  const buffer = await workbook.xlsx.writeBuffer()
  const { default: ExcelJSRuntime } = await import("exceljs")
  const verified = new ExcelJSRuntime.Workbook()
  await verified.xlsx.load(buffer)
  if (verified.worksheets.length !== workbook.worksheets.length || verified.getWorksheet(workbook.worksheets[0].name)?.name !== workbook.worksheets[0].name)
    throw new Error("Excel 工作簿驗證失敗，檔案未下載。")
  const storeSuffix = options.storeLabel === "所有可查看門市" || options.storeLabel === "全部門市" ? "" : `_${options.storeLabel.replace(/[\\/:*?"<>|]/g,"_")}`
  downloadExcel(`六星營運報表${storeSuffix}_${options.start}_${options.end}.xlsx`, buffer)
}
