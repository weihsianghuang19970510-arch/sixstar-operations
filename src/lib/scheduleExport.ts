import type { ScheduleRecord } from "../types/domain"
import type { ScheduleDaySetting } from "../data/scheduleDaySettings"
import { monthDates } from "./scheduleCalendar"
import { excelFile } from "./excelDownload"

type Person = {
  id: string
  name: string
  position: string
  primaryStoreId: string
  supportStoreIds: string[]
}
export type ScheduleExport = {
  storeName: string
  days: string[]
  generatedAt: string
  rows: { id: string; name: string; cells: string[] }[]
  entries: { date: string; name: string; detail: string }[]
  closedDates: string[]
  mealTimes: Record<string, string>
}
export type ScheduleExportFile = { name: string; blob: Blob }
const weekdays = ["日", "一", "二", "三", "四", "五", "六"]
export function scheduleWeeks(days: string[]): Array<Array<string | null>> {
  if (!days.length) return []
  const firstDay = (new Date(`${days[0]}T12:00:00`).getDay() + 6) % 7
  const cells: Array<string | null> = [...Array(firstDay).fill(null), ...days]
  while (cells.length % 7) cells.push(null)
  return Array.from({ length: cells.length / 7 }, (_, index) =>
    cells.slice(index * 7, index * 7 + 7),
  )
}

export function prepareScheduleExport(
  storeId: string,
  storeName: string,
  date: string,
  people: Person[],
  records: ScheduleRecord[],
  daySettings: ScheduleDaySetting[] = [],
): ScheduleExport {
  const days = monthDates(date)
  const selected = records.filter(
    (row) => row.storeId === storeId && days.includes(row.scheduleDate),
  )
  const ids = [
    ...new Set([
      ...people
        .filter((p) => p.primaryStoreId === storeId || p.supportStoreIds.includes(storeId))
        .map((p) => p.id),
      ...selected.map((r) => r.employeeId),
    ]),
  ]
  const nameOf = (id: string) => {
    const p = people.find((item) => item.id === id)
    return p ? `${p.name}${p.position === "manager" ? "（店長）" : ""}` : "未在目前名單的人員"
  }
  const detail = (row: ScheduleRecord) =>
    row.isLeave
      ? "休"
      : `${row.startTime}-${row.endTime}${row.endTime < row.startTime ? "（隔日）" : ""}`
  return {
    storeName,
    days,
    generatedAt: new Date().toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false }),
    rows: ids.map((id) => ({
      id,
      name: nameOf(id),
      cells: days.map((day) => {
        const matches = selected.filter((row) => row.employeeId === id && row.scheduleDate === day)
        return matches.length ? matches.map(detail).join("\n") : ""
      }),
    })),
    entries: selected.map((row) => ({
      date: row.scheduleDate,
      name: nameOf(row.employeeId),
      detail: detail(row).replaceAll("\n", " "),
    })),
    closedDates: daySettings
      .filter((row) => row.storeId === storeId && row.isClosed && days.includes(row.workDate))
      .map((row) => row.workDate),
    mealTimes: Object.fromEntries(
      daySettings
        .filter((row) => row.storeId === storeId && days.includes(row.workDate))
        .map((row) => [row.workDate, row.mealTime]),
    ),
  }
}

function filename(data: ScheduleExport) {
  return Array.from(`六星班表_${data.storeName}_${data.days[0].slice(0, 7)}`)
    .map((char) => (char.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(char) ? "_" : char))
    .join("")
}

export async function createScheduleExcel(data: ScheduleExport): Promise<ScheduleExportFile[]> {
  const ExcelJS = (await import("exceljs")).default
  const book = new ExcelJS.Workbook()
  book.creator = "六星營運管理"
  book.created = new Date()
  // A3 landscape keeps a full calendar month on one printable worksheet.
  const sheet = book.addWorksheet("整月班表", {
    views: [{ state: "frozen", xSplit: 1, ySplit: 6, showGridLines: false }],
    pageSetup: {
      orientation: "landscape",
      paperSize: 8 as 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
    },
  })
  sheet.columns = [{ width: 23 }, ...Array.from({ length: 7 }, () => ({ width: 19 }))]
  sheet.mergeCells("A2:H2")
  sheet.getCell("A2").value = `${data.storeName} ${data.days[0].slice(0, 7)} 整月班表`
  sheet.getCell("A2").font = {
    name: "Microsoft JhengHei",
    size: 18,
    bold: true,
    color: { argb: "FF18181B" },
  }
  sheet.getRow(2).height = 34
  let rowNumber = 6
  const closed = new Set(data.closedDates)
  for (const week of scheduleWeeks(data.days)) {
    const headerRow = sheet.getRow(rowNumber++)
    headerRow.values = [
      "人員",
      ...week.map((day) =>
        day
          ? `${Number(day.slice(-2))} 日（${weekdays[new Date(`${day}T12:00:00`).getDay()]}）`
          : "",
      ),
    ]
    headerRow.height = 27
    for (let col = 1; col <= 8; col++) {
      const cell = headerRow.getCell(col)
      cell.font = { name: "Microsoft JhengHei", size: 10, bold: true, color: { argb: "FFFFFFFF" } }
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true }
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: closed.has(week[col - 2] ?? "") ? "FF991B1B" : "FF18181B" },
      }
    }
    const firstPersonRow = rowNumber
    data.rows.forEach((item, index) => {
      const cells = week.map((day) => (day ? item.cells[data.days.indexOf(day)] : ""))
      const row = sheet.getRow(rowNumber++)
      row.values = [item.name, ...cells]
      row.height = 29
      for (let col = 1; col <= 8; col++) {
        const cell = row.getCell(col)
        cell.font = {
          name: "Microsoft JhengHei",
          size: 10,
          bold: col === 1 || cell.value === "休",
          color: { argb: cell.value === "休" ? "FFB91C1C" : col === 1 ? "FF18181B" : "FF08745B" },
        }
        cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true }
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: {
            argb:
              col > 1 && closed.has(week[col - 2] ?? "")
                ? "FFFDECEC"
                : Math.floor(index / 2) % 2
                  ? "FFF4F4F5"
                  : "FFFFFFFF",
          },
        }
        cell.border = {
          bottom: {
            style: index % 4 === 3 ? "thin" : "hair",
            color: { argb: index % 4 === 3 ? "FFB4B4B8" : "FFE4E4E7" },
          },
          right: { style: "hair", color: { argb: "FFE4E4E7" } },
        }
      }
    })
    week.forEach((day, index) => {
      if (
        !day ||
        !closed.has(day) ||
        !data.rows.length ||
        data.rows.some((person) => person.cells[data.days.indexOf(day)])
      )
        return
      const column = index + 2
      if (data.rows.length > 1) sheet.mergeCells(firstPersonRow, column, rowNumber - 1, column)
      const cell = sheet.getRow(firstPersonRow).getCell(column)
      cell.value = "休"
      cell.font = { name: "Microsoft JhengHei", size: 13, bold: true, color: { argb: "FFB91C1C" } }
      cell.alignment = { horizontal: "center", vertical: "middle" }
    })
    const mealRow = sheet.getRow(rowNumber++)
    mealRow.values = [
      "供餐時間",
      ...week.map((day) => (day && !closed.has(day) ? data.mealTimes[day] || "" : "")),
    ]
    mealRow.height = 27
    for (let col = 1; col <= 8; col++) {
      const cell = mealRow.getCell(col)
      cell.font = { name: "Microsoft JhengHei", size: 10, bold: true, color: { argb: "FF18181B" } }
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: col > 1 && closed.has(week[col - 2] ?? "") ? "FFF7DADA" : "FFE4E4E7" },
      }
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true }
    }
    // Weekday meal times are one shared entry; weekend values remain independent.
    const weekdayMeals = week
      .slice(0, 5)
      .filter((day): day is string => Boolean(day) && !closed.has(day!))
      .map((day) => data.mealTimes[day] || "")
    if (weekdayMeals.length && weekdayMeals.every((value) => value === weekdayMeals[0])) {
      const first = week.findIndex((day) => Boolean(day) && !closed.has(day!))
      const last = Math.min(
        4,
        week.findLastIndex((day) => Boolean(day) && !closed.has(day!)),
      )
      if (
        first >= 0 &&
        last > first &&
        week.slice(first, last + 1).every((day) => day && !closed.has(day))
      )
        sheet.mergeCells(mealRow.number, first + 2, mealRow.number, last + 2)
    }
    rowNumber++
  }
  sheet.pageSetup.printArea = `A1:H${rowNumber - 1}`
  return [excelFile(`${filename(data)}.xlsx`, await book.xlsx.writeBuffer())]
}

export async function createScheduleImages(data: ScheduleExport): Promise<ScheduleExportFile[]> {
  await document.fonts.ready
  const canvas = document.createElement("canvas")
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("此瀏覽器無法產生圖片，請改用 Excel 匯出。")
  const left = 28,
    nameWidth = 190,
    dayWidth = 148,
    headerHeight = 38,
    rowHeight = 34,
    mealHeight = 36,
    gap = 13
  const weeks = scheduleWeeks(data.days)
  const tableWidth = nameWidth + dayWidth * 7
  canvas.width = left * 2 + tableWidth
  canvas.height =
    94 + weeks.length * (headerHeight + data.rows.length * rowHeight + mealHeight + gap) + 20
  ctx.fillStyle = "#FFFFFF"
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = "#18181B"
  ctx.font = 'bold 27px "Microsoft JhengHei", sans-serif'
  ctx.fillText(`${data.storeName} ${data.days[0].slice(0, 7)} 整月班表`, left, 49)
  let y = 76
  for (const week of weeks) {
    ctx.fillStyle = "#18181B"
    ctx.fillRect(left, y, tableWidth, headerHeight)
    ctx.font = 'bold 14px "Microsoft JhengHei", sans-serif'
    ctx.fillStyle = "#FFFFFF"
    ctx.fillText("人員", left + 12, y + 25)
    week.forEach((day, column) => {
      const x = left + nameWidth + column * dayWidth
      if (day && data.closedDates.includes(day)) {
        ctx.fillStyle = "#A72B32"
        ctx.fillRect(x, y, dayWidth, headerHeight)
      }
      if (day) {
        ctx.fillStyle = "#FFFFFF"
        ctx.fillText(
          `${Number(day.slice(-2))} 日（${weekdays[new Date(`${day}T12:00:00`).getDay()]}）`,
          x + 12,
          y + 25,
        )
      }
    })
    y += headerHeight
    data.rows.forEach((person, rowIndex) => {
      const band = Math.floor(rowIndex / 2) % 2 ? "#F5F6F7" : "#FFFFFF"
      ctx.fillStyle = band
      ctx.fillRect(left, y, tableWidth, rowHeight)
      ctx.fillStyle = "#E8EAED"
      ctx.fillRect(left, y, nameWidth, rowHeight)
      ctx.font = 'bold 13px "Microsoft JhengHei", sans-serif'
      ctx.fillStyle = "#18181B"
      ctx.fillText(`${rowIndex + 1}. ${person.name}`, left + 10, y + 22)
      week.forEach((day, column) => {
        const x = left + nameWidth + column * dayWidth
        const value = day ? person.cells[data.days.indexOf(day)] : ""
        if (day && data.closedDates.includes(day)) {
          ctx.fillStyle = "#FDECEC"
          ctx.fillRect(x, y, dayWidth, rowHeight)
        }
        if (value) {
          ctx.font = 'bold 12px "Microsoft JhengHei", sans-serif'
          ctx.fillStyle = value === "休" ? "#B91C1C" : "#08745B"
          ctx.fillText(value.replaceAll("\n", " "), x + 9, y + 22, dayWidth - 14)
        }
        ctx.fillStyle = "#E1E3E6"
        ctx.fillRect(x, y + rowHeight - 1, dayWidth, 1)
      })
      if (rowIndex % 4 === 3) {
        ctx.fillStyle = "#ADB0B5"
        ctx.fillRect(left, y + rowHeight - 1, tableWidth, 1)
      }
      y += rowHeight
    })
    week.forEach((day, column) => {
      if (
        !day ||
        !data.closedDates.includes(day) ||
        !data.rows.length ||
        data.rows.some((person) => person.cells[data.days.indexOf(day)])
      )
        return
      const x = left + nameWidth + column * dayWidth
      const top = y - data.rows.length * rowHeight
      ctx.fillStyle = "#FDECEC"
      ctx.fillRect(x, top, dayWidth, data.rows.length * rowHeight)
      ctx.fillStyle = "#B91C1C"
      ctx.font = 'bold 18px "Microsoft JhengHei", sans-serif'
      ctx.fillText(
        "休",
        x + (dayWidth - ctx.measureText("休").width) / 2,
        top + (data.rows.length * rowHeight) / 2 + 6,
      )
    })
    ctx.fillStyle = "#E4E7EA"
    ctx.fillRect(left, y, tableWidth, mealHeight)
    ctx.font = 'bold 13px "Microsoft JhengHei", sans-serif'
    ctx.fillStyle = "#18181B"
    ctx.fillText("供餐時間", left + 10, y + 23)
    const weekdayDays = week
      .slice(0, 5)
      .filter((day): day is string => Boolean(day) && !data.closedDates.includes(day!))
    const weekdayMeal =
      weekdayDays.length &&
      weekdayDays.every((day) => data.mealTimes[day] === data.mealTimes[weekdayDays[0]])
        ? data.mealTimes[weekdayDays[0]]
        : ""
    if (weekdayMeal)
      ctx.fillText(
        weekdayMeal,
        left + nameWidth + (dayWidth * 5 - ctx.measureText(weekdayMeal).width) / 2,
        y + 23,
      )
    week.forEach((day, column) => {
      if (!day || data.closedDates.includes(day)) return
      const meal = data.mealTimes[day]
      if (meal && (column >= 5 || !weekdayMeal))
        ctx.fillText(meal, left + nameWidth + column * dayWidth + 8, y + 23, dayWidth - 12)
    })
    y += mealHeight + gap
  }
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (value) => (value ? resolve(value) : reject(new Error("圖片產生失敗，請改用 Excel 匯出。"))),
      "image/png",
    ),
  )
  canvas.width = canvas.height = 0
  return [{ name: `${filename(data)}.png`, blob }]
}
