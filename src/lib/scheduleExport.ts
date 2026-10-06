import type { ScheduleRecord } from "../types/domain"
import type { ScheduleDaySetting } from "../data/scheduleDaySettings"
import { monthDates } from "./scheduleCalendar"
import { excelFile } from "./excelDownload"

type Person = { id: string; name: string; position: string; primaryStoreId: string; supportStoreIds: string[] }
export type ScheduleExport = { storeName: string; days: string[]; generatedAt: string; rows: { id: string; name: string; cells: string[] }[]; entries: { date: string; name: string; detail: string }[]; closedDates: string[]; mealTimes: Record<string, string> }
export type ScheduleExportFile = { name: string; blob: Blob }
const weekdays = ["日", "一", "二", "三", "四", "五", "六"]
const legend = "紅底＝門市自行設定不營業，仍可排班；紅字「休」＝休假。僅含已儲存班次，不含薪資與備註。"

export function prepareScheduleExport(storeId: string, storeName: string, date: string, people: Person[], records: ScheduleRecord[], daySettings: ScheduleDaySetting[] = []): ScheduleExport {
  const days = monthDates(date)
  const selected = records.filter(row => row.storeId === storeId && days.includes(row.scheduleDate))
  const ids = [...new Set([...people.filter(p => p.primaryStoreId === storeId || p.supportStoreIds.includes(storeId)).map(p => p.id), ...selected.map(r => r.employeeId)])]
  const nameOf = (id: string) => { const p = people.find(item => item.id === id); return p ? `${p.name}${p.position === "manager" ? "（店長）" : ""}` : "未在目前名單的人員" }
  const detail = (row: ScheduleRecord) => row.isLeave ? "休" : `${row.shiftName}\n${row.startTime}–${row.endTime}${row.endTime < row.startTime ? "\n（隔日）" : ""}`
  return { storeName, days, generatedAt: new Date().toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false }),
    rows: ids.map(id => ({ id, name: nameOf(id), cells: days.map(day => { const matches = selected.filter(row => row.employeeId === id && row.scheduleDate === day); return matches.length ? matches.map(detail).join("\n") : "—" }) })),
    entries: selected.map(row => ({ date: row.scheduleDate, name: nameOf(row.employeeId), detail: detail(row).replaceAll("\n", " ") })),
    closedDates: daySettings.filter(row => row.storeId === storeId && row.isClosed && days.includes(row.workDate)).map(row => row.workDate),
    mealTimes: Object.fromEntries(daySettings.filter(row => row.storeId === storeId && days.includes(row.workDate)).map(row => [row.workDate, row.mealTime])),
  }
}

function filename(data: ScheduleExport) {
  return Array.from(`六星班表_${data.storeName}_${data.days[0].slice(0, 7)}`).map(char => char.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(char) ? "_" : char).join("")
}

export async function createScheduleExcel(data: ScheduleExport): Promise<ScheduleExportFile[]> {
  const ExcelJS = (await import("exceljs")).default
  const book = new ExcelJS.Workbook()
  book.creator = "六星營運管理"
  book.created = new Date()
  // Excel's A3 paper code is 8; ExcelJS accepts it at runtime although its enum omits A3.
  const sheet = book.addWorksheet("整月班表", { views: [{ state: "frozen", xSplit: 1, ySplit: 6, showGridLines: false }], pageSetup: { orientation: "landscape", paperSize: 8 as 9, fitToPage: true, fitToWidth: 1, fitToHeight: 1 } })
  sheet.columns = [{ width: 22 }, ...Array.from({ length: 16 }, () => ({ width: 17 }))]
  sheet.mergeCells("A2:Q2")
  sheet.getCell("A2").value = `${data.storeName} ${data.days[0].slice(0, 7)} 整月班表`
  sheet.getCell("A2").font = { name: "Microsoft JhengHei", size: 16, bold: true, color: { argb: "FF18181B" } }
  sheet.getRow(2).height = 28
  sheet.getCell("A3").value = `${data.days[0]} ～ ${data.days.at(-1)}`
  sheet.getCell("A4").value = `匯出時間（台北）：${data.generatedAt}`
  let rowNumber = 6
  for (const subset of [data.days.slice(0, 15), data.days.slice(15)]) {
    if (!subset.length) continue
    const headerRow = sheet.getRow(rowNumber++)
    headerRow.values = ["人員", ...subset.map(day => `${Number(day.slice(-2))} 日（${weekdays[new Date(`${day}T12:00:00`).getDay()]}）`)]
    headerRow.height = 28
    for (let col = 1; col <= 17; col++) {
      const cell = headerRow.getCell(col)
      cell.font = { name: "Microsoft JhengHei", size: 10, bold: true, color: { argb: "FFFFFFFF" } }
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true }
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: data.closedDates.includes(subset[col - 2]) ? "FF991B1B" : "FF18181B" } }
    }
    const start = data.days.indexOf(subset[0])
    data.rows.forEach((item, index) => {
      const cells = item.cells.slice(start, start + subset.length)
      const row = sheet.getRow(rowNumber++)
      row.values = [item.name, ...cells]
      row.height = Math.max(45, ...cells.map(cell => cell.split("\n").length * 15 + 12))
      for (let col = 1; col <= 17; col++) {
        const cell = row.getCell(col)
        cell.font = { name: "Microsoft JhengHei", size: 10, bold: col === 1 || cell.value === "休", color: { argb: cell.value === "休" ? "FFB91C1C" : "FF27272A" } }
        cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true }
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: col > 1 && data.closedDates.includes(subset[col - 2]) ? "FFFDECEC" : index % 2 ? "FFF4F4F5" : "FFFFFFFF" } }
        cell.border = { bottom: { style: "hair", color: { argb: "FFD4D4D8" } } }
      }
    })
    const mealRow = sheet.getRow(rowNumber++)
    mealRow.values = ["供餐時間", ...subset.map(day => data.mealTimes[day] || "—")]
    mealRow.height = 38
    for (let col = 1; col <= 17; col++) {
      const cell = mealRow.getCell(col)
      cell.font = { name: "Microsoft JhengHei", size: 10, bold: col === 1, color: { argb: "FF27272A" } }
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: col > 1 && data.closedDates.includes(subset[col - 2]) ? "FFF7DADA" : "FFE4E4E7" } }
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true }
    }
    rowNumber++
  }
  sheet.mergeCells(rowNumber, 1, rowNumber, 17)
  sheet.getCell(rowNumber, 1).value = legend
  sheet.getCell(rowNumber, 1).font = { name: "Microsoft JhengHei", size: 10, color: { argb: "FF637069" } }
  sheet.getRow(rowNumber).height = 24
  sheet.pageSetup.printArea = `A1:Q${rowNumber}`
  return [excelFile(`${filename(data)}.xlsx`, await book.xlsx.writeBuffer())]
}

export async function createScheduleImages(data: ScheduleExport): Promise<ScheduleExportFile[]> {
  await document.fonts.ready
  const canvas = document.createElement("canvas")
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("此瀏覽器無法產生圖片，請改用 Excel 匯出。")
  const left = 30, nameWidth = 180, dayWidth = 90, columns = 16
  canvas.width = left * 2 + nameWidth + dayWidth * columns
  ctx.font = '14px "Microsoft JhengHei", "PingFang TC", sans-serif'
  const wrap = (value: string, width: number) => value.split("\n").flatMap(part => {
    const lines: string[] = []; let line = ""
    for (const char of part) { if (ctx.measureText(line + char).width > width - 12 && line) { lines.push(line); line = "" }; line += char }
    lines.push(line)
    return lines
  })
  const sections = [data.days.slice(0, 15), data.days.slice(15)]
  const prepared = sections.filter(days => days.length).map(days => {
    const start = data.days.indexOf(days[0])
    const rows = data.rows.map(row => ({ name: wrap(row.name, nameWidth), cells: row.cells.slice(start, start + days.length).map(value => wrap(value, dayWidth)) }))
    const heights = rows.map(row => Math.max(54, row.name.length * 19 + 12, ...row.cells.map(lines => lines.length * 19 + 12)))
    const meal = days.map(day => wrap(data.mealTimes[day] || "—", dayWidth))
    const mealHeight = Math.max(48, ...meal.map(lines => lines.length * 19 + 12))
    return { days, rows, heights, meal, mealHeight }
  })
  canvas.height = 165 + prepared.reduce((sum, section) => sum + 40 + section.heights.reduce((total, height) => total + height, 0) + section.mealHeight + 22, 0) + 50
  ctx.fillStyle = "#050505"; ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = "#FFFFFF"; ctx.font = 'bold 32px "Microsoft JhengHei", sans-serif'; ctx.fillText(`${data.storeName} ${data.days[0].slice(0, 7)} 整月班表`, left, 48)
  ctx.font = '17px "Microsoft JhengHei", sans-serif'; ctx.fillStyle = "#A1A1AA"
  ctx.fillText(`${data.days[0]} ～ ${data.days.at(-1)}`, left, 80)
  ctx.fillText(`匯出時間（台北）：${data.generatedAt}`, left, 108)
  let y = 140
  for (const section of prepared) {
    ctx.fillStyle = "#18181B"; ctx.fillRect(left, y, nameWidth + dayWidth * columns, 40)
    ctx.fillStyle = "#FFFFFF"; ctx.font = '15px "Microsoft JhengHei", sans-serif'; ctx.fillText("人員", left + 12, y + 26)
    section.days.forEach((day, index) => {
      if (data.closedDates.includes(day)) { ctx.fillStyle = "#991B1B"; ctx.fillRect(left + nameWidth + index * dayWidth, y, dayWidth, 40) }
      ctx.fillStyle = "#FFFFFF"
      ctx.fillText(`${Number(day.slice(-2))}（${weekdays[new Date(`${day}T12:00:00`).getDay()]}）`, left + nameWidth + index * dayWidth + 7, y + 26)
    })
    y += 40
    section.rows.forEach((row, rowIndex) => {
      const height = section.heights[rowIndex]
      ctx.fillStyle = rowIndex % 2 ? "#111113" : "#0A0A0A"; ctx.fillRect(left, y, nameWidth + dayWidth * columns, height)
      section.days.forEach((day, column) => { if (data.closedDates.includes(day)) { ctx.fillStyle = "#2A1111"; ctx.fillRect(left + nameWidth + column * dayWidth, y, dayWidth, height) } })
      ctx.font = '14px "Microsoft JhengHei", sans-serif'
      row.name.forEach((line, index) => { ctx.fillStyle = "#FFFFFF"; ctx.fillText(line, left + 10, y + 22 + index * 19) })
      row.cells.forEach((lines, column) => lines.forEach((line, index) => { ctx.fillStyle = line === "休" ? "#F87171" : line === "—" ? "#71717A" : "#E4E4E7"; ctx.fillText(line, left + nameWidth + column * dayWidth + 6, y + 22 + index * 19) }))
      ctx.strokeStyle = "#27272A"; ctx.beginPath(); ctx.moveTo(left, y + height); ctx.lineTo(left + nameWidth + dayWidth * columns, y + height); ctx.stroke()
      y += height
    })
    ctx.fillStyle = "#27272A"; ctx.fillRect(left, y, nameWidth + dayWidth * columns, section.mealHeight)
    section.days.forEach((day, column) => { if (data.closedDates.includes(day)) { ctx.fillStyle = "#4A1A1A"; ctx.fillRect(left + nameWidth + column * dayWidth, y, dayWidth, section.mealHeight) } })
    ctx.fillStyle = "#FFFFFF"; ctx.font = 'bold 14px "Microsoft JhengHei", sans-serif'; ctx.fillText("供餐時間", left + 10, y + 25)
    ctx.font = '14px "Microsoft JhengHei", sans-serif'
    section.meal.forEach((lines, column) => lines.forEach((line, index) => { ctx.fillText(line, left + nameWidth + column * dayWidth + 6, y + 25 + index * 19) }))
    y += section.mealHeight
    y += 22
  }
  ctx.fillStyle = "#A1A1AA"; ctx.font = '15px "Microsoft JhengHei", sans-serif'; ctx.fillText(legend, left, y + 18)
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("圖片產生失敗，請改用 Excel 匯出。")), "image/png"))
  canvas.width = canvas.height = 0
  return [{ name: `${filename(data)}.png`, blob }]
}
