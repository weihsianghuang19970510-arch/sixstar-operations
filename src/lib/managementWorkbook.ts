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
  wasteRatioBasis: "revenue" | "food_cost"
  allRevenue?: number
  allHours?: number
  allPeople?: number
}

type ChartDatum = { label: string; value: number }

const MONEY_HEADERS = new Set([
  "現金",
  "電子支付",
  "外送平台",
  "員工刷餐",
  "月結客戶",
  "待結款項",
  "收入合計",
  "金額",
  "本店單價",
  "原價金額",
  "實際營業額",
  "原價與實收差額",
  "單位成本",
  "報廢金額",
  "人事成本",
  "房租",
  "水費",
  "電費",
  "瓦斯",
  "網路",
  "電話",
  "其他",
  "合計",
  "月薪",
  "時薪",
])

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

function sumWhere(
  sheet: WorkbookSheet | undefined,
  labelHeader: string,
  labels: string[],
  valueHeader: string,
) {
  const labelIndex = columnIndex(sheet, labelHeader)
  const valueIndex = columnIndex(sheet, valueHeader)
  if (!sheet || labelIndex < 0 || valueIndex < 0) return 0
  const accepted = new Set(labels)
  return sheet.rows.reduce(
    (sum, row) =>
      accepted.has(String(row[labelIndex] ?? "")) ? sum + numberAt(row, valueIndex) : sum,
    0,
  )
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
    const coveredDays =
      Math.floor(
        (parseIsoDate(rangeEnd).getTime() - parseIsoDate(rangeStart).getTime()) / 86400000,
      ) + 1
    return sum + (numberAt(row, totalIndex) * coveredDays) / days
  }, 0)
}

function groupSum(
  sheet: WorkbookSheet | undefined,
  labelHeader: string,
  valueHeader: string,
): ChartDatum[] {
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

function dailyRevenueData(sheet: WorkbookSheet | undefined) {
  return groupSum(sheet, "日期", "收入合計").sort((a, b) => a.label.localeCompare(b.label))
}

function rowsForStore(source: WorkbookSheet | undefined, store: string) {
  if (!source) return undefined
  const storeIndex =
    source.headers.indexOf("門市") >= 0
      ? source.headers.indexOf("門市")
      : source.headers.indexOf("主要門市")
  return store === "全部門市" || storeIndex < 0
    ? source
    : { ...source, rows: source.rows.filter((row) => String(row[storeIndex]) === store) }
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

function addAnalysisSheet(
  workbook: ExcelJS.Workbook,
  name: string,
  subtitle: string,
  headers: string[],
  rows: WorkbookCell[][],
  percentColumns: string[] = [],
) {
  const sheet = workbook.addWorksheet(name, {
    views: [
      { state: "frozen", ySplit: 5, xSplit: Math.min(2, headers.length), showGridLines: false },
    ],
  })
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
  note.value =
    name === "每日營運"
      ? "口徑｜月結及待結只計一次營收；固定成本按當月日數分攤；報廢成本為分析指標，不再次加入支出。"
      : name === "門市績效"
        ? "口徑｜營運餘額需同時匯出進貨、固定、變動、人事資料才顯示；比率以同店營業收入為分母。"
        : "口徑｜各分類、供應商、品項占比以同門市同分析類型總額為分母。"
  note.font = { name: "Arial", size: 10, color: { argb: "FF52525B" } }
  note.alignment = { vertical: "middle", indent: 1 }
  const table = sheet.addTable({
    name: `Analysis${workbook.worksheets.length}`,
    ref: "A5",
    headerRow: true,
    totalsRow: false,
    style: { theme: "TableStyleLight1", showRowStripes: false },
    columns: headers.map((header) => ({ name: header })),
    rows,
  })
  table.commit()
  headers.forEach((header, index) => {
    const column = sheet.getColumn(index + 1)
    column.width = ["日期", "門市"].includes(header) ? 17 : header === "分類 / 項目" ? 40 : 16
    column.alignment = { vertical: "middle", horizontal: index < 2 ? "left" : "right" }
    if (percentColumns.includes(header)) column.numFmt = "0.0%"
    else if (header.includes("工時")) column.numFmt = '0.0" 小時"'
    else if (header.includes("天數")) column.numFmt = '0" 天"'
    else if (!["日期", "門市", "分類 / 項目", "分析類型"].includes(header))
      column.numFmt = '"$"#,##0;[Red]("$"#,##0);"—"'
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
      cell.font = {
        name: "Arial",
        size: 10,
        color: { argb: col <= 2 ? "FF18181B" : "FF3F3F46" },
        bold: col <= 2,
      }
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: index % 2 ? "FFF4F4F5" : "FFFFFFFF" },
      }
      cell.border = { bottom: { style: "hair", color: { argb: "FFE4E4E7" } } }
    })
  })
  sheet.autoFilter = {
    from: { row: 5, column: 1 },
    to: { row: Math.max(6, rows.length + 5), column: headers.length },
  }
  sheet.pageSetup = {
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    paperSize: 9,
  }
}

function addOperationalAnalysis(
  workbook: ExcelJS.Workbook,
  sources: WorkbookSheet[],
  options: ExportOptions,
  stores: string[],
) {
  const business = byName(sources, "營業紀錄")
  const purchases = byName(sources, "進貨紀錄")
  const waste = byName(sources, "報廢紀錄")
  const fixed = byName(sources, "固定成本")
  const variable = byName(sources, "變動成本")
  const labor = byName(sources, "人事成本")
  const schedule = byName(sources, "排班紀錄")
  const context = `${options.start} 至 ${options.end}  ｜  僅採用本次有權限且已勾選的資料；空白代表未匯出，並非零。`
  const recordedStores = sources.flatMap((source) => {
    const index =
      source.headers.indexOf("門市") >= 0
        ? source.headers.indexOf("門市")
        : source.headers.indexOf("主要門市")
    return index < 0 ? [] : source.rows.map((row) => String(row[index] ?? "")).filter(Boolean)
  })
  const storeList = [...new Set([...stores, ...recordedStores])]
  if (!storeList.length)
    storeList.push(options.storeLabel === "所有可查看門市" ? "全部門市" : options.storeLabel)
  const comparisonRows = storeList.map((store) => {
    const b = rowsForStore(business, store),
      p = rowsForStore(purchases, store),
      w = rowsForStore(waste, store)
    const f = rowsForStore(fixed, store),
      v = rowsForStore(variable, store),
      l = rowsForStore(labor, store),
      s = rowsForStore(schedule, store)
    const revenue = sumColumn(b, "收入合計"),
      purchase = sumColumn(p, "金額"),
      fixedCost = proratedFixedCost(f, options.start, options.end)
    const variableCost = sumColumn(v, "金額"),
      laborCost = sumColumn(l, "人事成本")
    const hasAllCosts = Boolean(p && f && v && l)
    const days = new Set((b?.rows ?? []).map((row) => String(row[columnIndex(b, "日期")]))).size
    const wasteCost = sumColumn(w, "報廢金額")
    return [
      store,
      b ? revenue : "",
      b ? days : "",
      b && days ? revenue / days : "",
      b ? sumColumn(b, "月結客戶") + sumColumn(b, "待結款項") : "",
      b && revenue ? (sumColumn(b, "月結客戶") + sumColumn(b, "待結款項")) / revenue : "",
      p ? purchase : "",
      p ? foodCostTotal(p) : "",
      b && p && revenue ? foodCostTotal(p) / revenue : "",
      f ? fixedCost : "",
      v ? variableCost : "",
      l ? laborCost : "",
      hasAllCosts ? purchase + fixedCost + variableCost + laborCost : "",
      b && hasAllCosts ? revenue - purchase - fixedCost - variableCost - laborCost : "",
      b && hasAllCosts && revenue
        ? (revenue - purchase - fixedCost - variableCost - laborCost) / revenue
        : "",
      w ? wasteCost : "",
      s ? sumColumn(s, "工時") : "",
      b && p && revenue ? purchase / revenue : "",
      b && f && revenue ? fixedCost / revenue : "",
      b && v && revenue ? variableCost / revenue : "",
      b && l && revenue ? laborCost / revenue : "",
      b && w && revenue ? wasteCost / revenue : "",
    ] as WorkbookCell[]
  })
  addAnalysisSheet(
    workbook,
    "門市績效",
    context,
    [
      "門市",
      "營業收入",
      "營業天數",
      "平均日營收",
      "未收款額",
      "未收款占比",
      "進貨成本",
      "食材成本",
      "食材成本率",
      "固定成本分攤",
      "變動成本",
      "人事成本",
      "已匯出成本合計",
      "營運餘額",
      "營運餘額率",
      "報廢成本",
      "排班工時",
      "進貨成本率",
      "固定成本率",
      "變動成本率",
      "人事成本率",
      "報廢營收比",
    ],
    comparisonRows,
    [
      "未收款占比",
      "食材成本率",
      "營運餘額率",
      "進貨成本率",
      "固定成本率",
      "變動成本率",
      "人事成本率",
      "報廢營收比",
    ],
  )

  const datedSources = [business, purchases, waste, variable, labor, schedule].filter(
    (source): source is WorkbookSheet => Boolean(source),
  )
  const dailyRows: WorkbookCell[][] = []
  storeList.forEach((store) => {
    const scoped = datedSources.map((source) => rowsForStore(source, store)!)
    const dates = new Set<string>()
    scoped.forEach((source) =>
      source.rows.forEach((row) => {
        const date = String(row[columnIndex(source, "日期")] ?? "")
        if (date >= options.start && date <= options.end) dates.add(date)
      }),
    )
    if (fixed) {
      for (
        let timestamp = parseIsoDate(options.start).getTime(),
          last = parseIsoDate(options.end).getTime();
        timestamp <= last;
        timestamp += 86400000
      ) {
        const day = new Date(timestamp)
        dates.add(
          `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`,
        )
      }
    }
    for (const day of [...dates].sort()) {
      const b = rowsForStore(business, store),
        p = rowsForStore(purchases, store),
        w = rowsForStore(waste, store)
      const f = rowsForStore(fixed, store),
        v = rowsForStore(variable, store),
        l = rowsForStore(labor, store),
        s = rowsForStore(schedule, store)
      const revenue = dailySum(b, day, "收入合計"),
        purchase = dailySum(p, day, "金額"),
        fixedCost = dailyFixedCost(f, day)
      const variableCost = dailySum(v, day, "金額"),
        laborCost = dailySum(l, day, "人事成本")
      const cost = purchase + fixedCost + variableCost + laborCost
      const hasAllCosts = Boolean(p && f && v && l)
      dailyRows.push([
        day,
        store,
        b ? revenue : "",
        b ? dailySum(b, day, "現金") : "",
        b ? dailySum(b, day, "電子支付") : "",
        b ? dailySum(b, day, "外送平台") : "",
        b ? dailySum(b, day, "員工刷餐") : "",
        b ? dailySum(b, day, "月結客戶") + dailySum(b, day, "待結款項") : "",
        p ? purchase : "",
        p
          ? dailySum(
              {
                ...p,
                rows: p.rows.filter((row) => String(row[columnIndex(p, "食材成本")]) === "是"),
              },
              day,
              "金額",
            )
          : "",
        w ? dailySum(w, day, "報廢金額") : "",
        f ? fixedCost : "",
        v ? variableCost : "",
        l ? laborCost : "",
        hasAllCosts ? cost : "",
        b && hasAllCosts ? revenue - cost : "",
        b && p && revenue
          ? dailySum(
              {
                ...p,
                rows: p.rows.filter((row) => String(row[columnIndex(p, "食材成本")]) === "是"),
              },
              day,
              "金額",
            ) / revenue
          : "",
        s ? dailySum(s, day, "工時") : "",
      ])
    }
  })
  addAnalysisSheet(
    workbook,
    "每日營運",
    context,
    [
      "日期",
      "門市",
      "營業收入",
      "現金",
      "電子支付",
      "外送平台",
      "員工刷餐",
      "月結與待結",
      "進貨成本",
      "食材成本",
      "報廢成本",
      "固定成本分攤",
      "變動成本",
      "人事成本",
      "已匯出成本合計",
      "營運餘額",
      "食材成本率",
      "排班工時",
    ],
    dailyRows,
    ["食材成本率"],
  )

  const categoryRows: WorkbookCell[][] = []
  storeList.forEach((store) => {
    for (const [source, field, amount, type] of [
      [purchases, "分類", "金額", "進貨分類"],
      [purchases, "供應商", "金額", "進貨供應商"],
      [purchases, columnIndex(purchases,"品號與品項")>=0?"品號與品項":"品項", "金額", "進貨品項"],
      [purchases, "成本歸屬", "金額", "成本歸屬"],
      [purchases, "分類細項", "金額", "分類細項"],
      [variable, "分類", "金額", "變動成本分類"],
      [waste, "品項", "報廢金額", "報廢品項"],
    ] as const) {
      const scoped = rowsForStore(source, store)
      const total = sumColumn(scoped, amount)
      groupSum(scoped, field, amount).forEach((item) =>
        categoryRows.push([store, type, item.label, item.value, total ? item.value / total : 0]),
      )
    }
  })
  addAnalysisSheet(
    workbook,
    "分類與供應商",
    context,
    ["門市", "分析類型", "分類 / 項目", "金額", "同類占比"],
    categoryRows,
    ["同類占比"],
  )
}

function cellBar(value: number, maximum: number) {
  const count = maximum > 0 && value > 0 ? Math.max(1, Math.round((value / maximum) * 12)) : 0
  return "■".repeat(count) + "·".repeat(12 - count)
}

function addCellChart(
  sheet: ExcelJS.Worksheet,
  row: number,
  col: number,
  title: string,
  data: ChartDatum[],
  basis: string,
) {
  sheet.mergeCells(row, col, row, col + 8)
  const heading = sheet.getCell(row, col)
  heading.value = title
  heading.font = { name: "Arial", size: 11, bold: true, color: { argb: "FFFFFFFF" } }
  heading.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF18181B" } }
  heading.alignment = { vertical: "middle", indent: 1 }
  sheet.getRow(row).height = 28
  const total = data.reduce((sum, item) => sum + Math.max(0, item.value), 0)
  const maximum = Math.max(0, ...data.map((item) => item.value))
  data
    .filter((item) => item.value > 0)
    .slice(0, 8)
    .forEach((item, index) => {
      const line = row + 2 + index
      sheet.mergeCells(line, col, line, col + 2)
      sheet.getCell(line, col).value = item.label
      sheet.mergeCells(line, col + 3, line, col + 5)
      sheet.getCell(line, col + 3).value = cellBar(item.value, maximum)
      sheet.getCell(line, col + 3).font = {
        name: "Consolas",
        size: 10,
        color: { argb: "FF3F3F46" },
      }
      sheet.mergeCells(line, col + 6, line, col + 7)
      sheet.getCell(line, col + 6).value = item.value
      sheet.getCell(line, col + 6).numFmt = '"$"#,##0;[Red]("$"#,##0);"—"'
      sheet.getCell(line, col + 8).value = total ? item.value / total : 0
      sheet.getCell(line, col + 8).numFmt = "0.0%"
      for (let offset = 0; offset <= 8; offset++) {
        const cell = sheet.getCell(line, col + offset)
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: index % 2 ? "FFF4F4F5" : "FFFFFFFF" },
        }
        cell.border = { bottom: { style: "hair", color: { argb: "FFE4E4E7" } } }
      }
      sheet.getRow(line).height = 24
    })
  sheet.mergeCells(row + 11, col, row + 11, col + 8)
  sheet.getCell(row + 11, col).value = basis
  sheet.getCell(row + 11, col).font = { name: "Arial", size: 9, color: { argb: "FF71717A" } }
}

function detailColumnWidth(header: string) {
  if (["進貨單號","品號與品項"].includes(header)) return 42
  if (["分類細項","分類","進貨單價","換算係數","成本歸屬"].includes(header)) return 22
  if (["備註", "其他說明", "支出內容", "品項", "支援門市"].includes(header)) return 30
  if (["門市", "供應商", "主要門市", "員工", "姓名"].includes(header)) return 20
  if (["日期", "月份"].includes(header)) return 13
  return 12
}

function addDetailSheet(
  workbook: ExcelJS.Workbook,
  source: WorkbookSheet,
  index: number,
  options: ExportOptions,
) {
  const sheet = workbook.addWorksheet(source.name.slice(0, 31), {
    views: [{ state: "frozen", ySplit: 4, showGridLines: false }],
  })
  sheet.properties.defaultRowHeight = 20
  sheet.getCell("A1").value = `六星營運資料｜${source.name}`
  sheet.getCell("A1").font = { name: "Arial", size: 16, bold: true, color: { argb: "FF18181B" } }
  sheet.getCell("A2").value =
    `${options.start} 至 ${options.end}｜${options.storeLabel}｜依帳號權限匯出`
  sheet.getCell("A2").font = { name: "Arial", size: 9, italic: true, color: { argb: "FF71717A" } }
  const measure =
    source.name === "營業紀錄"
      ? "收入合計"
      : source.name === "菜單銷售明細"
        ? "原價金額"
        : source.name === "每日菜單合計"
          ? "實際營業額"
          : source.name === "門市菜單合計"
            ? ""
            : source.name === "報廢紀錄"
              ? "報廢金額"
              : source.name === "固定成本"
                ? "合計"
                : source.name === "排班紀錄"
                  ? "工時"
                  : source.name === "人事成本"
                    ? "人事成本"
                    : source.name === "人員名單"
                      ? ""
                      : "金額"
  const measureIndex = source.headers.indexOf(measure)
  const storeIndex = source.headers.indexOf("門市")
  const totals = new Map<string, number>()
  if (measureIndex >= 0)
    source.rows.forEach((row) => {
      const key = storeIndex < 0 ? "全部" : String(row[storeIndex])
      totals.set(key, (totals.get(key) ?? 0) + numberAt(row, measureIndex))
    })
  const percentHeader = measureIndex >= 0 ? `占同店${measure} %` : ""
  const displayHeaders = percentHeader ? [...source.headers, percentHeader] : source.headers
  const safeRows = source.rows.map((row) => {
    const values = source.headers.map((_, col) => row[col] ?? "")
    if (source.name === "菜單銷售明細" && numberAt(row, source.headers.indexOf("本店單價")) <= 0) {
      const priceColumn = source.headers.indexOf("本店單價"),
        amountColumn = source.headers.indexOf("原價金額")
      if (priceColumn >= 0) values[priceColumn] = "未設定"
      if (amountColumn >= 0) values[amountColumn] = "未設定"
    }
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
    column.alignment = {
      vertical: "middle",
      horizontal: MONEY_HEADERS.has(header) ? "right" : "left",
      wrapText: ["備註", "其他說明", "支出內容", "品項", "支援門市"].includes(header),
    }
    if (MONEY_HEADERS.has(header)) column.numFmt = '"$"#,##0.00;[Red]("$"#,##0.00);-'
    if (["數量", "換算後數量", "工時", "成本倍數"].includes(header)) column.numFmt = "#,##0.00"
    if (source.name==="進貨紀錄" && ["數量","換算後數量","換算係數","進貨單價"].includes(header))
      column.numFmt = "#,##0.00####"
    if (header === percentHeader) {
      column.numFmt = "0.0%"
      column.width = 18
    }
  })
  sheet.getRow(4).height = 26
  sheet.getRow(4).font = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } }
  sheet.getRow(4).eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF18181B" } }
    cell.alignment = { vertical: "middle" }
  })
  for (let rowIndex = 5; rowIndex < safeRows.length + 5; rowIndex++) {
    const row = sheet.getRow(rowIndex)
    row.height = 24
    row.eachCell((cell) => {
      cell.font = { name: "Arial", size: 10, color: { argb: "FF27272A" } }
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: rowIndex % 2 ? "FFFFFFFF" : "FFF4F4F5" },
      }
    })
  }
  sheet.pageSetup = {
    orientation: displayHeaders.length > 8 ? "landscape" : "portrait",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    paperSize: 9,
  }
}

function addSourceGuide(
  workbook: ExcelJS.Workbook,
  sources: WorkbookSheet[],
  options: ExportOptions,
) {
  const definitions: Array<[string, string, string, string]> = [
    [
      "營業收入",
      "營業紀錄／收入合計",
      "同門市、期間內所有收入合計加總",
      "現金＋電子支付＋外送平台＋員工刷餐＋月結客戶＋待結款項；收款時不重複計入",
    ],
    [
      "平均日營收",
      "營業紀錄／日期、收入合計",
      "營業收入÷有營業紀錄的不同日期數",
      "包含金額為 0、但有紀錄的日期",
    ],
    ["未收款額", "營業紀錄／月結客戶、待結款項", "兩欄金額相加", "屬已認列營收，尚未實際收款"],
    ["進貨成本", "進貨紀錄／金額", "本期進貨金額加總", "依進貨日歸期；不是盤點後的實際耗用成本"],
    [
      "食材成本",
      "進貨紀錄／食材成本、金額",
      "食材成本＝是的進貨金額加總",
      "依入帳設定計入食材和餐點包材，飲品與飲品包材另列。舊單保留原歸屬。",
    ],
    [
      "食材成本率",
      "食材成本、營業收入",
      "食材成本÷營業收入×100%",
      "營業收入為 0 或缺少資料時顯示 —",
    ],
    [
      "固定成本分攤",
      "固定成本／月份、合計",
      "月合計×本報表涵蓋該月日數÷該月總日數",
      "跨月分開計算後加總；按日曆日，不按營業日",
    ],
    ["變動成本", "變動成本／日期、金額", "期間內支出金額加總", "依支出日期歸期"],
    [
      "人事成本",
      "人事成本／日期、人事成本",
      "期間內已計算的人事金額加總",
      "原始日明細在「人事成本」工作表",
    ],
    [
      "已匯出成本合計",
      "進貨、固定、變動、人事成本",
      "進貨成本＋固定成本分攤＋變動成本＋人事成本",
      "未勾選某項時是部分成本，不代表完整利潤",
    ],
    [
      "營運餘額",
      "營業收入、已匯出成本合計",
      "營業收入－已匯出成本合計",
      "不等於會計淨利；報廢成本不再重複扣除",
    ],
    [
      "報廢成本",
      "報廢紀錄／報廢金額",
      "所有報廢類型的金額加總",
      "分析指標；進貨已計成本時不再於營運餘額扣第二次",
    ],
    ["排班工時", "排班紀錄／工時", "期間內排班工時加總", "排班不等於實際出勤；不直接作薪資依據"],
    [
      "菜單餐數",
      "菜單銷售明細／餐數",
      "同門市、日期、菜單品項的餐數加總",
      "只有已填寫餐數的日期會顯示；沒有紀錄留白",
    ],
    [
      "菜單原價金額",
      "菜單銷售明細／本店單價、原價金額",
      "餐數×該店設定單價",
      "單價未設定時留白，不把 0 誤當確定的銷售金額",
    ],
    [
      "菜單實際營業額",
      "每日菜單合計／實際營業額",
      "取對應日期的營業紀錄收入合計",
      "此數字屬整日總額，不能歸到單一品項；折扣門市亦然",
    ],
  ]
  const sheet = workbook.addWorksheet("數字來源與算法", {
    views: [{ state: "frozen", ySplit: 4, showGridLines: false }],
  })
  sheet.properties.tabColor = { argb: "FF18181B" }
  sheet.mergeCells("A1:D1")
  sheet.getCell("A1").value = "先看這裡｜數字從哪裡來"
  sheet.getCell("A1").font = { name: "Arial", size: 18, bold: true, color: { argb: "FFFFFFFF" } }
  sheet.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF18181B" } }
  sheet.getRow(1).height = 38
  sheet.mergeCells("A2:D2")
  sheet.getCell("A2").value =
    `${options.start} 至 ${options.end}｜${options.storeLabel}｜本報表使用已勾選、且帳號有權限的資料。未匯出 ≠ 0。`
  sheet.mergeCells("A3:D3")
  sheet.getCell("A3").value =
    "閱讀順序：先看門市總覽，再看下面的來源與算法；需要查數字時，打開同名明細工作表。"
  const table = sheet.addTable({
    name: "SourceGuide",
    ref: "A4",
    headerRow: true,
    style: { theme: "TableStyleLight1", showRowStripes: true },
    columns: ["指標", "來自哪張表／欄位", "怎麼算", "閱讀提醒"].map((name) => ({ name })),
    rows: definitions,
  })
  table.commit()
  ;[23, 38, 46, 67].forEach((width, index) => {
    sheet.getColumn(index + 1).width = width
  })
  sheet.getRow(4).height = 28
  sheet.getRow(4).eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF18181B" } }
    cell.font = { name: "Arial", size: 11, bold: true, color: { argb: "FFFFFFFF" } }
  })
  definitions.forEach((definition, index) => {
    const row = sheet.getRow(index + 5)
    row.height = definition[3].length > 30 ? 37 : 30
    row.eachCell((cell) => {
      cell.alignment = { vertical: "middle", wrapText: true }
      cell.font = { name: "Arial", size: 10, color: { argb: "FF27272A" } }
    })
  })
  sheet.getCell(`A${definitions.length + 6}`).value = "本次已匯出明細"
  sheet.getCell(`B${definitions.length + 6}`).value = sources
    .map((source) => source.name)
    .join("、")
  sheet.getCell(`B${definitions.length + 6}`).alignment = { wrapText: true }
  sheet.pageSetup = {
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    paperSize: 9,
  }
}

function addMealMatrix(workbook: ExcelJS.Workbook, source: WorkbookSheet, options: ExportOptions) {
  const dateIdx = columnIndex(source, "日期"),
    storeIdx = columnIndex(source, "門市"),
    itemIdx = columnIndex(source, "菜單品項")
  const codeIdx = columnIndex(source, "菜單代碼"),
    countIdx = columnIndex(source, "餐數"),
    priceIdx = columnIndex(source, "本店單價"),
    amountIdx = columnIndex(source, "原價金額")
  if ([dateIdx, storeIdx, itemIdx, countIdx].some((index) => index < 0)) return
  const groups = new Map<string, WorkbookCell[][]>()
  source.rows.forEach((row) => {
    const store = String(row[storeIdx]),
      date = String(row[dateIdx])
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return
    const key = `${store}|${date.slice(0, 7)}`
    groups.set(key, [...(groups.get(key) ?? []), row])
  })
  let sequence = 0
  groups.forEach((rows, key) => {
    const [store, month] = key.split("|")
    const days = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate()
    const sheet = workbook.addWorksheet(
      `餐數${++sequence}_${store.slice(0, 16)}_${month.replace("-", "")}`
        .replace(/[\\/*?:]/g, "_")
        .replaceAll("[", "_")
        .replaceAll("]", "_"),
      { views: [{ state: "frozen", ySplit: 5, xSplit: 2, showGridLines: false }] },
    )
    sheet.properties.tabColor = { argb: "FFB91C1C" }
    sheet.mergeCells(1, 1, 1, days * 2 + 4)
    sheet.getCell("A1").value = `${store}｜${month} 餐數與原價金額`
    sheet.getCell("A1").font = { name: "Arial", size: 16, bold: true, color: { argb: "FFFFFFFF" } }
    sheet.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF18181B" } }
    sheet.getRow(1).height = 36
    sheet.mergeCells(2, 1, 2, days * 2 + 4)
    sheet.getCell("A2").value =
      `匯出期間 ${options.start} 至 ${options.end}｜每個日期分「餐數／原價金額」兩欄。金額＝餐數×本店單價；未設定單價時標示未設定。實際營收請看「每日菜單合計」。`
    sheet.getCell("A2").font = { name: "Arial", size: 10, color: { argb: "FF52525B" } }
    const headers = ["菜單代碼", "菜單品項", "餐數合計", "原價合計"]
    headers.forEach((header, index) => {
      sheet.getCell(4, index + 1).value = header
      sheet.mergeCells(4, index + 1, 5, index + 1)
    })
    for (let day = 1; day <= days; day++) {
      const col = 5 + (day - 1) * 2
      const date = `${month}-${String(day).padStart(2, "0")}`
      const weekday = "日一二三四五六"[parseIsoDate(date).getDay()]
      sheet.mergeCells(4, col, 4, col + 1)
      sheet.getCell(4, col).value = `${day} 日（${weekday}）`
      sheet.getCell(5, col).value = "餐數"
      sheet.getCell(5, col + 1).value = "原價金額"
      sheet.getColumn(col).width = 10
      sheet.getColumn(col + 1).width = 14
      for (const rowNumber of [4, 5])
        for (const column of [col, col + 1]) {
          const cell = sheet.getCell(rowNumber, column)
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF18181B" } }
          cell.font = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } }
          cell.alignment = { horizontal: "center", vertical: "middle" }
        }
    }
    for (let col = 1; col <= 4; col++) {
      sheet.getColumn(col).width = [14, 30, 14, 16][col - 1]
      for (const row of [4, 5]) {
        const cell = sheet.getCell(row, col)
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF18181B" } }
        cell.font = { name: "Arial", bold: true, color: { argb: "FFFFFFFF" } }
        cell.alignment = { vertical: "middle", horizontal: "center" }
      }
    }
    const items = new Map<string, WorkbookCell[][]>()
    rows.forEach((row) => {
      const code = String(row[codeIdx] ?? "")
      const item = String(row[itemIdx])
      const itemKey = `${code}|${item}`
      items.set(itemKey, [...(items.get(itemKey) ?? []), row])
    })
    let rowNumber = 6
    items.forEach((itemRows, itemKey) => {
      const [code, item] = itemKey.split("|")
      const count = itemRows.reduce((sum, row) => sum + numberAt(row, countIdx), 0)
      const priced = itemRows.every((row) => numberAt(row, priceIdx) > 0)
      sheet.getCell(rowNumber, 1).value = code
      sheet.getCell(rowNumber, 2).value = item
      sheet.getCell(rowNumber, 3).value = count
      sheet.getCell(rowNumber, 4).value = priced
        ? itemRows.reduce((sum, row) => sum + numberAt(row, amountIdx), 0)
        : "未設定單價"
      for (let day = 1; day <= days; day++) {
        const date = `${month}-${String(day).padStart(2, "0")}`
        const matching = itemRows.filter((row) => String(row[dateIdx]) === date)
        if (!matching.length) continue
        const col = 5 + (day - 1) * 2
        sheet.getCell(rowNumber, col).value = matching.reduce(
          (sum, row) => sum + numberAt(row, countIdx),
          0,
        )
        sheet.getCell(rowNumber, col + 1).value = matching.every(
          (row) => numberAt(row, priceIdx) > 0,
        )
          ? matching.reduce((sum, row) => sum + numberAt(row, amountIdx), 0)
          : "未設定"
      }
      for (let col = 1; col <= days * 2 + 4; col++) {
        const cell = sheet.getCell(rowNumber, col)
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: rowNumber % 2 ? "FFF4F4F5" : "FFFFFFFF" },
        }
        cell.border = { bottom: { style: "hair", color: { argb: "FFE4E4E7" } } }
        if (col >= 3 && col % 2 === 0) cell.numFmt = '"$"#,##0'
      }
      sheet.getRow(rowNumber).height = 24
      rowNumber++
    })
    sheet.getCell(rowNumber, 2).value = "合計餐數"
    sheet.getCell(rowNumber, 3).value = rows.reduce((sum, row) => sum + numberAt(row, countIdx), 0)
    for (let day = 1; day <= days; day++) {
      const date = `${month}-${String(day).padStart(2, "0")}`
      const col = 5 + (day - 1) * 2
      sheet.getCell(rowNumber, col).value = rows
        .filter((row) => String(row[dateIdx]) === date)
        .reduce((sum, row) => sum + numberAt(row, countIdx), 0)
    }
    for (let col = 1; col <= days * 2 + 4; col++) {
      const cell = sheet.getCell(rowNumber, col)
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE4E4E7" } }
      cell.font = { name: "Arial", bold: true, color: { argb: "FF18181B" } }
    }
    sheet.pageSetup = {
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      paperSize: 9,
    }
  })
}

function card(
  sheet: ExcelJS.Worksheet,
  startCol: number,
  startRow: number,
  label: string,
  value: string | number,
  format?: string,
  share?: number | string,
  shareLabel = "占營收",
) {
  const endCol = startCol + 4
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
  for (let row = startRow; row <= startRow + 2; row++)
    for (let col = startCol; col <= endCol; col++) {
      sheet.getCell(row, col).border = {
        bottom: { style: "thin", color: { argb: "FFD4D4D8" } },
        left: col === startCol ? { style: "thin", color: { argb: "FFD4D4D8" } } : undefined,
        right: col === endCol ? { style: "thin", color: { argb: "FFD4D4D8" } } : undefined,
      }
    }
}

function addSummarySheet(
  workbook: ExcelJS.Workbook,
  sheets: WorkbookSheet[],
  options: ExportOptions,
  sheetName: string,
) {
  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ state: "frozen", ySplit: 3, showGridLines: false }],
  })
  sheet.properties.tabColor = { argb: sheetName === "全部門市" ? "FF18181B" : "FFB91C1C" }
  for (let col = 1; col <= 20; col++) sheet.getColumn(col).width = 13
  sheet.properties.defaultRowHeight = 20
  sheet.mergeCells("A1:T1")
  sheet.mergeCells("A2:T2")
  sheet.getRow(1).height = 34
  sheet.getRow(2).height = 26
  sheet.getCell("A1").value = "六星便當  營運管理報告"
  sheet.getCell("A1").font = { name: "Arial", size: 16, bold: true, color: { argb: "FF18181B" } }
  sheet.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFFFF" } }
  sheet.getCell("A1").border = { bottom: { style: "medium", color: { argb: "FFB91C1C" } } }
  sheet.getCell("A1").alignment = { vertical: "middle", indent: 1 }
  sheet.getCell("A2").value =
    `${options.start} 至 ${options.end}  |  ${options.storeLabel}  |  金額單位：新台幣`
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
  const foodCost =
    purchases?.rows.reduce((sum, row) => {
      if (columnIndex(purchases, "食材成本") >= 0)
        return (
          sum +
          (String(row[columnIndex(purchases, "食材成本")]) === "是"
            ? numberAt(row, columnIndex(purchases, "金額"))
            : 0)
        )
      const category = String(row[columnIndex(purchases, "分類")] ?? "")
      return (
        sum +
        (options.foodCostCategoryLabels.includes(category)
          ? numberAt(row, columnIndex(purchases, "金額"))
          : 0)
      )
    }, 0) ?? 0
  const wasteCost = sumColumn(waste, "報廢金額")
  const fixedCost = proratedFixedCost(fixed, options.start, options.end)
  const variableCost = sumColumn(variable, "金額")
  const laborCost = sumColumn(labor, "人事成本")
  const totalCost = purchaseCost + fixedCost + variableCost + laborCost
  const balance = revenue - totalCost
  const days = new Set(
    (business?.rows ?? [])
      .map((row) => String(row[columnIndex(business, "日期")] || ""))
      .filter(Boolean),
  ).size
  const hours = sumColumn(schedule, "工時")
  const money = '"$"#,##0;[Red]("$"#,##0);-'
  const pct = "0.0%"
  const shareOfRevenue = (amount: number) => (business && revenue > 0 ? amount / revenue : "—")
  const metrics: Array<[string, string | number, string?, (number | string)?, string?]> = [
    [
      "營業收入",
      business ? revenue : "—",
      money,
      options.allRevenue ? revenue / options.allRevenue : "—",
      "占全部門市",
    ],
    [
      "平均日營收",
      business && days ? revenue / days : "—",
      money,
      business && days ? `${days} 個有紀錄日` : "—",
    ],
    [
      "已匯出成本合計",
      purchases || fixed || variable || labor ? totalCost : "—",
      money,
      shareOfRevenue(totalCost),
    ],
    [
      "營運餘額（已匯出項目）",
      business && (purchases || fixed || variable || labor) ? balance : "—",
      money,
      shareOfRevenue(balance),
    ],
    ["食材成本率", business && revenue && purchases ? foodCost / revenue : "—", pct],
    [
      options.wasteRatioBasis === "food_cost" ? "報廢率（占食材成本）" : "報廢率（占營收）",
      business && waste && (options.wasteRatioBasis === "food_cost" ? foodCost > 0 : revenue > 0)
        ? wasteCost / (options.wasteRatioBasis === "food_cost" ? foodCost : revenue)
        : "—",
      pct,
    ],
    ["外送收入占比", business && revenue ? delivery / revenue : "—", pct],
    ["電子支付占比", business && revenue ? electronic / revenue : "—", pct],
    ["員工刷餐占比", business && revenue ? employeeMealCard / revenue : "—", pct],
    ["進貨成本", purchases ? purchaseCost : "—", money, shareOfRevenue(purchaseCost)],
    ["期間固定成本（分攤）", fixed ? fixedCost : "—", money, shareOfRevenue(fixedCost)],
    ["實際人事成本", labor ? laborCost : "—", money, shareOfRevenue(laborCost)],
    ["變動成本", variable ? variableCost : "—", money, shareOfRevenue(variableCost)],
    [
      "排班總工時",
      schedule ? hours : "—",
      '#,##0.0" 小時"',
      options.allHours ? hours / options.allHours : "—",
      "占全部門市",
    ],
    [
      "人員筆數",
      people ? people.rows.length : "—",
      '#,##0" 人"',
      options.allPeople && people ? people.rows.length / options.allPeople : "—",
      "占全部門市",
    ],
    ["報廢金額", waste ? wasteCost : "—", money, shareOfRevenue(wasteCost)],
    ["外送平台收入", business ? delivery : "—", money, shareOfRevenue(delivery)],
    ["員工刷餐收入", business ? employeeMealCard : "—", money, shareOfRevenue(employeeMealCard)],
    ["月結客戶", business ? monthlyCustomer : "—", money, shareOfRevenue(monthlyCustomer)],
    ["待結款項", business ? pendingSettlement : "—", money, shareOfRevenue(pendingSettlement)],
    [
      "月結及待結合計",
      business ? monthlyCustomer + pendingSettlement : "—",
      money,
      shareOfRevenue(monthlyCustomer + pendingSettlement),
    ],
    ["現金收入", business ? cash : "—", money, shareOfRevenue(cash)],
    [
      "非月結／待結收入",
      business ? revenue - monthlyCustomer - pendingSettlement : "—",
      money,
      shareOfRevenue(revenue - monthlyCustomer - pendingSettlement),
    ],
    [
      "月結及待結占比",
      business && revenue ? (monthlyCustomer + pendingSettlement) / revenue : "—",
      pct,
    ],
  ]
  metrics.forEach(([label, value, format, share, shareLabel], index) =>
    card(
      sheet,
      (index % 4) * 5 + 1,
      4 + Math.floor(index / 4) * 4,
      label,
      value,
      format,
      share,
      shareLabel,
    ),
  )

  const daily = dailyRevenueData(business)
  const revenueMix: ChartDatum[] = [
    { label: "現金", value: cash },
    { label: "電子支付", value: electronic },
    { label: "外送平台", value: delivery },
    { label: "員工刷餐", value: employeeMealCard },
    { label: "月結客戶", value: monthlyCustomer },
    { label: "待結款項", value: pendingSettlement },
  ]
  const costMix: ChartDatum[] = [
    { label: "進貨", value: purchaseCost },
    { label: "固定成本（分攤）", value: fixedCost },
    { label: "人事成本", value: laborCost },
    { label: "變動成本", value: variableCost },
  ]
  const storeRevenue = groupSum(business, "門市", "收入合計")
  const purchaseCategories = groupSum(purchases, "分類", "金額")
  const wasteItems = groupSum(waste, "品項", "報廢金額")
  addCellChart(
    sheet,
    30,
    1,
    "每日營收｜最近 8 日",
    daily.slice(-8),
    "來源：營業紀錄 → 日期、收入合計；長條相對於本表最高日。",
  )
  addCellChart(
    sheet,
    30,
    11,
    "收入來源",
    revenueMix,
    "來源：營業紀錄 → 各付款欄；占比＝該欄÷付款欄合計。",
  )
  addCellChart(sheet, 44, 1, "成本結構", costMix, "來源：進貨、固定成本分攤、人事成本、變動成本。")
  addCellChart(sheet, 44, 11, "門市營收", storeRevenue, "來源：營業紀錄 → 門市、收入合計。")
  addCellChart(sheet, 58, 1, "進貨分類", purchaseCategories, "來源：進貨紀錄 → 分類、金額。")
  addCellChart(
    sheet,
    58,
    11,
    "報廢品項",
    wasteItems,
    "來源：報廢紀錄 → 品項、報廢金額；僅作分析，不重複扣支出。",
  )
  sheet.mergeCells("A72:T74")
  sheet.getCell("A72").value =
    `■ 僅比較同區塊數字大小，不代表警示；右側金額及百分比才是精確數字。月結與待結已計入營收，收款時不再重複計入。${options.storeLabel === "所有可查看門市" || options.storeLabel === "全部門市" ? "明細包含全部可匯出門市。" : `明細僅包含${options.storeLabel}。`}來源與算法請看「數字來源與算法」。`
  sheet.getCell("A72").font = { name: "Arial", size: 10, color: { argb: "FF52525B" } }
  sheet.getCell("A72").alignment = { wrapText: true, vertical: "middle" }
  sheet.pageSetup = {
    printArea: "A1:T74",
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    paperSize: 9,
  }
}

export async function buildManagementWorkbook(sheets: WorkbookSheet[], options: ExportOptions) {
  const { default: ExcelJSRuntime } = await import("exceljs")
  const workbook = new ExcelJSRuntime.Workbook()
  workbook.creator = "六星便當營運管理"
  workbook.created = new Date()
  const selectedStore =
    options.storeLabel === "所有可查看門市" || options.storeLabel === "全部門市"
      ? ""
      : options.storeLabel
  const exportSheets = selectedStore
    ? sheets.map((source) => {
        const storeColumn =
          source.headers.indexOf("門市") >= 0
            ? source.headers.indexOf("門市")
            : source.headers.indexOf("主要門市")
        return storeColumn < 0
          ? source
          : {
              ...source,
              rows: source.rows.filter((row) => String(row[storeColumn]) === selectedStore),
            }
      })
    : sheets
  if (
    exportSheets.length > 0 &&
    exportSheets.every((sheet) =>
      ["菜單銷售明細", "每日菜單合計", "門市菜單合計"].includes(sheet.name),
    )
  ) {
    addSourceGuide(workbook, exportSheets, options)
    const menu = byName(exportSheets, "菜單銷售明細")
    if (menu) addMealMatrix(workbook, menu, options)
    exportSheets.forEach((sheet, index) => addDetailSheet(workbook, sheet, index, options))
    return workbook
  }
  const storeLabels = [
    ...new Set(
      (options.storeNames ?? []).filter(
        (name) => name && (!selectedStore || name === selectedStore),
      ),
    ),
  ]
  const reportOptions = {
    ...options,
    allRevenue: sumColumn(byName(exportSheets, "營業紀錄"), "收入合計"),
    allHours: sumColumn(byName(exportSheets, "排班紀錄"), "工時"),
    allPeople: byName(exportSheets, "人員名單")?.rows.length ?? 0,
  }
  const selected = options.storeLabel === "所有可查看門市" ? "全部門市" : options.storeLabel
  const summaryName =
    selected === "全部門市"
      ? "全部門市"
      : `門市_${selected}`
          .replace(/[\\/*?:]/g, "_")
          .replaceAll("[", "_")
          .replaceAll("]", "_")
          .slice(0, 31)
  addSummarySheet(workbook, exportSheets, { ...reportOptions, storeLabel: selected }, summaryName)
  addSourceGuide(workbook, exportSheets, options)
  const menu = byName(exportSheets, "菜單銷售明細")
  if (menu) addMealMatrix(workbook, menu, options)
  addOperationalAnalysis(workbook, exportSheets, options, storeLabels)
  exportSheets
    .filter((sheet) => !["每日菜單合計", "門市菜單合計"].includes(sheet.name))
    .forEach((sheet, index) => addDetailSheet(workbook, sheet, index, options))
  const summary = workbook.getWorksheet(summaryName)!
  summary.getRow(3).height = 28
  const links = [
    summaryName,
    "門市績效",
    "每日營運",
    "數字來源與算法",
    ...workbook.worksheets
      .filter((sheet) => sheet.name.startsWith("餐數"))
      .map((sheet) => sheet.name),
  ]
  links.slice(0, 8).forEach((target, index) => {
    const column = index * 2 + 1
    summary.mergeCells(3, column, 3, column + 1)
    const cell = summary.getCell(3, column)
    cell.value = {
      text: target === summaryName ? "總覽" : target,
      hyperlink: `#'${target.replaceAll("'", "''")}'!A1`,
      tooltip: `開啟 ${target}`,
    }
    cell.font = {
      name: "Arial",
      size: 10,
      bold: target === summaryName,
      color: { argb: target === summaryName ? "FFFFFFFF" : "FF52525B" },
      underline: false,
    }
    cell.alignment = { horizontal: "center", vertical: "middle" }
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: target === summaryName ? "FF18181B" : "FFF4F4F5" },
    }
  })
  return workbook
}

export async function downloadManagementWorkbook(sheets: WorkbookSheet[], options: ExportOptions) {
  const workbook = await buildManagementWorkbook(sheets, options)
  const buffer = await workbook.xlsx.writeBuffer()
  const { default: ExcelJSRuntime } = await import("exceljs")
  const verified = new ExcelJSRuntime.Workbook()
  await verified.xlsx.load(buffer)
  if (
    verified.worksheets.length !== workbook.worksheets.length ||
    verified.getWorksheet(workbook.worksheets[0].name)?.name !== workbook.worksheets[0].name
  )
    throw new Error("Excel 工作簿驗證失敗，檔案未下載。")
  const storeSuffix =
    options.storeLabel === "所有可查看門市" || options.storeLabel === "全部門市"
      ? ""
      : `_${options.storeLabel.replace(/[\\/:*?"<>|]/g, "_")}`
  downloadExcel(`六星營運報表${storeSuffix}_${options.start}_${options.end}.xlsx`, buffer)
}
