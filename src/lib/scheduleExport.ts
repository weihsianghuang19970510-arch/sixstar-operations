import type { ScheduleRecord } from "../types/domain"
import { weekDates } from "./scheduleCalendar"

type Person = { id: string; name: string; position: string; primaryStoreId: string; supportStoreIds: string[] }
export type ScheduleExport = { storeName: string; days: string[]; generatedAt: string; rows: { name: string; cells: string[] }[] }
export type ScheduleExportFile = { name: string; blob: Blob }

export function prepareScheduleExport(storeId: string, storeName: string, date: string, people: Person[], records: ScheduleRecord[]): ScheduleExport {
  const days = weekDates(date)
  const selected = records.filter(row => row.storeId === storeId && days.includes(row.scheduleDate))
  if (!selected.length) throw new Error("此門市本週尚無已儲存的班次，請先完成排班。")
  const ids = new Set([...people.filter(person => person.primaryStoreId === storeId || person.supportStoreIds.includes(storeId)).map(person => person.id), ...selected.map(row => row.employeeId)])
  return { storeName, days, generatedAt: new Date().toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false }), rows: [...ids].map(id => {
    const person = people.find(item => item.id === id)
    return { name: person ? `${person.name}${person.position === "manager" ? "（店長）" : ""}` : "未在目前名單的人員", cells: days.map(day => {
      const matches = selected.filter(row => row.employeeId === id && row.scheduleDate === day)
      return matches.length ? matches.map(row => row.isLeave ? "休假" : `${row.shiftName}\n${row.startTime}–${row.endTime}${row.endTime < row.startTime ? "\n（隔日）" : ""}`).join("\n") : "—"
    }) }
  }) }
}

function filename(data: ScheduleExport) {
  return Array.from(`六星班表_${data.storeName}_${data.days[0]}_${data.days[6]}`).map(char => char.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(char) ? "_" : char).join("")
}
const weekdays = ["一", "二", "三", "四", "五", "六", "日"]
const legend = "— 未排班；休假不顯示假別原因。僅含已儲存班次，不含薪資與備註。"

export async function createScheduleExcel(data: ScheduleExport): Promise<ScheduleExportFile[]> {
  const ExcelJS = (await import("exceljs")).default
  const book = new ExcelJS.Workbook()
  book.creator = "六星營運管理"
  const sheet = book.addWorksheet("每週班表", { views: [{ state: "frozen", xSplit: 1, ySplit: 5, showGridLines: false }], pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:5" } })
  sheet.columns = [{ width: 22 }, ...data.days.map(() => ({ width: 24 }))]
  sheet.getCell("A2").value = `${data.storeName} 每週班表`
  sheet.getCell("A2").font = { name: "Microsoft JhengHei", size: 17, bold: true, color: { argb: "FF173D32" } }
  sheet.getRow(2).height = 28
  sheet.getCell("A3").value = `${data.days[0]} ～ ${data.days[6]}`
  sheet.getCell("A4").value = `匯出時間（台北）：${data.generatedAt}`
  sheet.getRow(5).values = ["人員", ...data.days.map((day, i) => `${day.slice(5)} 星期${weekdays[i]}`)]
  sheet.getRow(5).height = 26
  data.rows.forEach(item => { const row = sheet.addRow([item.name, ...item.cells]); row.height = Math.max(52, ...item.cells.map(cell => cell.split("\n").length * 17 + 12)) })
  sheet.eachRow((row, index) => {
    if (index < 5) return
    row.eachCell(cell => {
      cell.font = { name: "Microsoft JhengHei", size: 11, color: { argb: index === 5 ? "FFFFFFFF" : "FF202D28" }, bold: index === 5 }
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true }
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: index === 5 ? "FF173D32" : index % 2 ? "FFF0F5F2" : "FFFFFFFF" } }
      cell.border = { bottom: { style: "hair", color: { argb: "FFD9E3DC" } } }
      if (cell.value === "休假") cell.font = { ...cell.font, color: { argb: "FF9B621D" } }
    })
  })
  const footer = sheet.addRow([legend]); footer.font = { name: "Microsoft JhengHei", size: 10, color: { argb: "FF637069" } }; footer.height = 24
  sheet.pageSetup.printArea = `A1:H${sheet.rowCount}`
  const buffer = await book.xlsx.writeBuffer()
  return [{ name: `${filename(data)}.xlsx`, blob: new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }) }]
}

export async function createScheduleImages(data: ScheduleExport): Promise<ScheduleExportFile[]> {
  await document.fonts.ready
  const result: ScheduleExportFile[] = []
  const pages = Math.ceil(data.rows.length / 8)
  for (let page = 0; page < pages; page++) {
    const rows = data.rows.slice(page * 8, page * 8 + 8)
    const canvas = document.createElement("canvas")
    canvas.width = 1600
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("此瀏覽器無法產生圖片，請改用 Excel 匯出。")
    const font = '18px "Microsoft JhengHei", "PingFang TC", sans-serif'
    ctx.font = font
    const wrap = (text: string, width = 168) => text.split("\n").flatMap(part => {
      const lines: string[] = []; let line = ""
      for (const char of part) { if (ctx.measureText(line + char).width > width && line) { lines.push(line); line = "" }; line += char }
      lines.push(line); return lines
    })
    const wrapped = rows.map(row => [row.name, ...row.cells].map(text => wrap(text)))
    const heights = wrapped.map(row => Math.max(84, ...row.map(cell => cell.length * 26 + 24)))
    canvas.height = 230 + heights.reduce((sum, height) => sum + height, 0)
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = "#173d32"; ctx.font = 'bold 30px "Microsoft JhengHei", sans-serif'; ctx.fillText(`${data.storeName} 每週班表`, 32, 50)
    ctx.fillStyle = "#59665f"; ctx.font = font; ctx.fillText(`${data.days[0]} ～ ${data.days[6]}    第 ${page + 1} / ${pages} 頁`, 32, 84)
    ctx.font = '15px "Microsoft JhengHei", sans-serif'; ctx.fillText(`匯出時間（台北）：${data.generatedAt}`, 32, 110)
    const x = 32, width = 192; let y = 132
    ctx.fillStyle = "#173d32"; ctx.fillRect(x, y, width * 8, 48)
    ctx.fillStyle = "#ffffff"; ctx.font = font; ctx.textAlign = "center"
    ;["人員", ...data.days.map((day, i) => `${day.slice(5)}（${weekdays[i]}）`)].forEach((label, col) => ctx.fillText(label, x + col * width + width / 2, y + 31))
    y += 48
    wrapped.forEach((row, index) => {
      ctx.fillStyle = index % 2 ? "#f0f5f2" : "#ffffff"; ctx.fillRect(x, y, width * 8, heights[index])
      row.forEach((lines, col) => { ctx.fillStyle = lines[0] === "休假" ? "#9b621d" : "#202d28"; lines.forEach((line, lineIndex) => ctx.fillText(line, x + col * width + width / 2, y + 28 + lineIndex * 26)) })
      y += heights[index]; ctx.strokeStyle = "#d9e3dc"; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + width * 8, y); ctx.stroke()
    })
    ctx.textAlign = "left"; ctx.fillStyle = "#637069"; ctx.font = '16px "Microsoft JhengHei", sans-serif'; ctx.fillText(legend, 32, y + 32)
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("圖片產生失敗，請改用 Excel 匯出。")), "image/png"))
    result.push({ name: `${filename(data)}${pages > 1 ? `_${page + 1}` : ""}.png`, blob })
    canvas.width = canvas.height = 0
  }
  return result
}
