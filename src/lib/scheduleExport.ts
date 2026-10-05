import type { ScheduleRecord } from "../types/domain"
import { monthDates } from "./scheduleCalendar"
import { excelFile } from "./excelDownload"

type Person = { id: string; name: string; position: string; primaryStoreId: string; supportStoreIds: string[] }
export type ScheduleExport = { storeName: string; days: string[]; generatedAt: string; rows: { name: string; cells: string[] }[]; entries: { date: string; name: string; detail: string }[] }
export type ScheduleExportFile = { name: string; blob: Blob }
const weekdays = ["日", "一", "二", "三", "四", "五", "六"]
const legend = "— 未排班；休假不顯示假別原因。僅含已儲存班次，不含薪資與備註。"

export function prepareScheduleExport(storeId: string, storeName: string, date: string, people: Person[], records: ScheduleRecord[]): ScheduleExport {
  const days = monthDates(date)
  const selected = records.filter(row => row.storeId === storeId && days.includes(row.scheduleDate))
  if (!selected.length) throw new Error("此門市本月尚無已儲存的班次，請先完成排班。")
  const ids = [...new Set([...people.filter(p => p.primaryStoreId === storeId || p.supportStoreIds.includes(storeId)).map(p => p.id), ...selected.map(r => r.employeeId)])]
  const nameOf = (id: string) => { const p = people.find(item => item.id === id); return p ? `${p.name}${p.position === "manager" ? "（店長）" : ""}` : "未在目前名單的人員" }
  const detail = (row: ScheduleRecord) => row.isLeave ? "休假" : `${row.shiftName}\n${row.startTime}–${row.endTime}${row.endTime < row.startTime ? "\n（隔日）" : ""}`
  return { storeName, days, generatedAt: new Date().toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false }),
    rows: ids.map(id => ({ name: nameOf(id), cells: days.map(day => { const matches = selected.filter(row => row.employeeId === id && row.scheduleDate === day); return matches.length ? matches.map(detail).join("\n") : "—" }) })),
    entries: selected.map(row => ({ date: row.scheduleDate, name: nameOf(row.employeeId), detail: detail(row).replaceAll("\n", " ") })),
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
  for (const [part, subset] of [["上半月", data.days.slice(0, 16)], ["下半月", data.days.slice(16)]] as const) {
    if (!subset.length) continue
    const sheet = book.addWorksheet(part, { views: [{ state: "frozen", xSplit: 1, ySplit: 5, showGridLines: false }], pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:5" } })
    sheet.columns = [{ width: 22 }, ...subset.map(() => ({ width: 18 }))]
    sheet.getCell("A2").value = `${data.storeName} ${data.days[0].slice(0, 7)} 整月班表 · ${part}`
    sheet.getCell("A2").font = { name: "Microsoft JhengHei", size: 16, bold: true, color: { argb: "FF173D32" } }
    sheet.getRow(2).height = 28
    sheet.getCell("A3").value = `${data.days[0]} ～ ${data.days.at(-1)}`
    sheet.getCell("A4").value = `匯出時間（台北）：${data.generatedAt}`
    sheet.getRow(5).values = ["人員", ...subset.map(day => `${Number(day.slice(-2))} 日（${weekdays[new Date(`${day}T12:00:00`).getDay()]}）`)]
    sheet.getRow(5).height = 28
    const start = data.days.indexOf(subset[0])
    data.rows.forEach(item => { const cells = item.cells.slice(start, start + subset.length); const row = sheet.addRow([item.name, ...cells]); row.height = Math.max(48, ...cells.map(cell => cell.split("\n").length * 16 + 12)) })
    sheet.eachRow((row, index) => { if (index < 5) return; row.eachCell(cell => {
      const header = index === 5
      cell.font = { name: "Microsoft JhengHei", size: 10, bold: header, color: { argb: `FF${header ? "FFFFFF" : cell.value === "休假" ? "965D20" : "202D28"}` } }
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true }
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${header ? "173D32" : index % 2 ? "F0F5F2" : "FFFFFF"}` } }
      cell.border = { bottom: { style: "hair", color: { argb: "FFD9E3DC" } } }
    }) })
    const footer = sheet.addRow([legend]); footer.font = { name: "Microsoft JhengHei", size: 10, color: { argb: "FF637069" } }; footer.height = 24
    sheet.pageSetup.printArea = `A1:${sheet.getColumn(subset.length + 1).letter}${sheet.rowCount}`
  }
  return [excelFile(`${filename(data)}.xlsx`, await book.xlsx.writeBuffer())]
}

export async function createScheduleImages(data: ScheduleExport): Promise<ScheduleExportFile[]> {
  await document.fonts.ready
  const output: ScheduleExportFile[] = []
  const offset = (new Date(`${data.days[0]}T12:00:00`).getDay() + 6) % 7
  const weeks = Math.ceil((data.days.length + offset) / 7)
  const pages = Math.ceil(weeks / 3)
  for (let page = 0; page < pages; page++) {
    const canvas = document.createElement("canvas")
    canvas.width = 1600
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("此瀏覽器無法產生圖片，請改用 Excel 匯出。")
    const left = 30, width = 220
    ctx.font = '16px "Microsoft JhengHei", "PingFang TC", sans-serif'
    const wrap = (value: string) => { const lines: string[] = []; let line = ""; for (const char of value) { if (ctx.measureText(line + char).width > width - 20 && line) { lines.push(line); line = "" }; line += char }; lines.push(line); return lines }
    const grid = Array.from({ length: Math.min(3, weeks - page * 3) }, (_, relativeWeek) => Array.from({ length: 7 }, (_, col) => {
      const index = (page * 3 + relativeWeek) * 7 + col - offset
      const date = data.days[index]
      if (!date) return { date: "", lines: [] as string[] }
      const entries = data.entries.filter(item => item.date === date)
      return { date, lines: entries.length ? entries.flatMap(item => [...wrap(`${item.name}：${item.detail}`), ""]) : ["未排班"] }
    }))
    const heights = grid.map(week => Math.max(120, ...week.map(col => 55 + col.lines.length * 22)))
    canvas.height = 220 + heights.reduce((sum, height) => sum + height, 0)
    ctx.fillStyle = "#050505"; ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = "#FFFFFF"; ctx.font = 'bold 32px "Microsoft JhengHei", sans-serif'; ctx.fillText(`${data.storeName} ${data.days[0].slice(0, 7)} 整月班表`, left, 52)
    ctx.font = '17px "Microsoft JhengHei", sans-serif'; ctx.fillStyle = "#A1A1AA"
    ctx.fillText(`${data.days[0]} ～ ${data.days.at(-1)}   第 ${page + 1} / ${pages} 頁`, left, 84)
    ctx.fillText(`匯出時間（台北）：${data.generatedAt}`, left, 111)
    ctx.fillStyle = "#123322"; ctx.fillRect(left, 133, width * 7, 40)
    ctx.fillStyle = "#FFFFFF"; ctx.font = '18px "Microsoft JhengHei", sans-serif'
    ;["一", "二", "三", "四", "五", "六", "日"].forEach((name, i) => ctx.fillText(`星期${name}`, left + i * width + 14, 160))
    let y = 173
    grid.forEach((week, weekIndex) => { week.forEach((col, i) => {
      const x = left + i * width
      ctx.fillStyle = i >= 5 ? "#101810" : "#0A0A0A"; ctx.fillRect(x, y, width, heights[weekIndex])
      if (col.date) {
        ctx.fillStyle = "#4ADE80"; ctx.font = 'bold 19px "Microsoft JhengHei", sans-serif'; ctx.fillText(String(Number(col.date.slice(-2))), x + 12, y + 27)
        ctx.font = '16px "Microsoft JhengHei", sans-serif'
        col.lines.forEach((line, lineIndex) => { ctx.fillStyle = line.includes("休假") ? "#FBBF24" : "#E4E4E7"; ctx.fillText(line, x + 12, y + 54 + lineIndex * 22) })
      }
      ctx.strokeStyle = "#27272A"; ctx.strokeRect(x, y, width, heights[weekIndex])
    }); y += heights[weekIndex] })
    ctx.fillStyle = "#A1A1AA"; ctx.font = '15px "Microsoft JhengHei", sans-serif'; ctx.fillText(legend, left, y + 30)
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("圖片產生失敗，請改用 Excel 匯出。")), "image/png"))
    output.push({ name: `${filename(data)}${pages > 1 ? `_${page + 1}` : ""}.png`, blob })
    canvas.width = canvas.height = 0
  }
  return output
}
