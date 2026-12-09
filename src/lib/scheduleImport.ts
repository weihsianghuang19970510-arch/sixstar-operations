import type { ScheduleRecord } from "../types/domain"
import type { ScheduleDaySetting } from "../data/scheduleDaySettings"
import { monthDates } from "./scheduleCalendar"

/**
 * Reads a monthly schedule in the same layout as the「匯出 Excel」workbook:
 * names down column A, dates across each week block's header row, and a final
 * 「供餐時間」row per block. A plain one-header CSV (姓名, 2026-10-01, …) also works.
 */
export type ImportPerson = {
  id: string
  name: string
  primaryStoreId: string
  supportStoreIds: string[]
}
export type ImportEntry =
  | { kind: "shift"; startTime: string; endTime: string }
  | { kind: "leave"; leaveType: string }
export type ParsedScheduleFile = {
  month: string
  monthSource: "file" | "selected"
  storeLabel: string
  dates: string[]
  people: { name: string; cells: Record<string, ImportEntry> }[]
  closedDates: string[]
  mealTimes: Record<string, string>
  errors: string[]
}
export type ImportDayPlan = {
  date: string
  closed: boolean
  mealTime: string
  entries: ({ employeeId: string; name: string } & ImportEntry)[]
  workingCount: number
  leaveCount: number
  existingRecordIds: string[]
  existingSetting: ScheduleDaySetting | null
  /** True when writing this day would replace schedules or change the day's closed state. */
  overwrites: boolean
}
export type ScheduleImportPlan = {
  month: string
  storeLabel: string
  days: ImportDayPlan[]
  closedDates: string[]
  unmatchedNames: string[]
  supportNames: string[]
  errors: string[]
}

const LEAVE_WORDS: Record<string, string> = {
  休: "休",
  休假: "休",
  事: "事",
  事假: "事",
  特: "特",
  特休: "特",
  病: "病",
  病假: "病",
  喪: "喪",
  喪假: "喪",
  公: "公",
  公假: "公",
}
const CLOSED_WORDS = new Set(["不營業", "店休"])
const REST_WORDS = new Set(["休", ...CLOSED_WORDS])
const weekdays = ["日", "一", "二", "三", "四", "五", "六"]

const clean = (value: string) => value.replace(/[\s\u3000]+/g, "").trim()
export function normalizeName(value: string): string {
  return clean(value)
    .replace(/^\d+[.、．]/, "")
    .replace(/[（(]店長[)）]$/, "")
}
const pad = (value: number) => String(value).padStart(2, "0")
export const weekdayLabel = (date: string) => weekdays[new Date(`${date}T12:00:00`).getDay()]

function parseTime(value: string): string | null {
  const match = /^(\d{1,2})(?::|：)?(\d{2})$/.exec(value)
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) return null
  return `${pad(hour)}:${pad(minute)}`
}

/** Returns null for an empty cell, a closed marker string, an entry, or an error message. */
export function parseCell(raw: string): ImportEntry | "closed" | { error: string } | null {
  const value = clean(raw).replace(/[（(]隔日[)）]/g, "")
  if (!value) return null
  if (CLOSED_WORDS.has(value)) return "closed"
  if (LEAVE_WORDS[value]) return { kind: "leave", leaveType: LEAVE_WORDS[value] }
  const lines = raw.split(/\r?\n/).filter((line) => clean(line))
  if (lines.length > 1) return { error: "同一格只能有一個班別" }
  const parts = value.split(/[-~～–—－至]/)
  if (parts.length === 2) {
    const startTime = parseTime(parts[0])
    const endTime = parseTime(parts[1])
    if (startTime && endTime) {
      if (startTime === endTime) return { error: "開始與結束時間不能相同" }
      return { kind: "shift", startTime, endTime }
    }
  }
  return { error: `看不懂「${raw.trim()}」，請寫成 08:00-12:00 或「休」` }
}

function monthFromText(text: string): string | null {
  const match = /(20\d{2})\s*[-/年.]\s*(\d{1,2})(?!\d)/.exec(text)
  if (!match) return null
  const month = Number(match[2])
  return month >= 1 && month <= 12 ? `${match[1]}-${pad(month)}` : null
}

function headerDate(raw: string, month: string): string | null | "invalid" {
  const value = clean(raw)
  if (!value) return null
  const iso = /^(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(value)
  if (iso) return `${iso[1]}-${pad(Number(iso[2]))}-${pad(Number(iso[3]))}`
  const monthDay = /^(\d{1,2})[/月](\d{1,2})/.exec(value)
  if (monthDay)
    return `${month.slice(0, 4)}-${pad(Number(monthDay[1]))}-${pad(Number(monthDay[2]))}`
  const day = /^(\d{1,2})(?:日|號)?(?:[（(][日一二三四五六][)）])?/.exec(value)
  if (day) return `${month}-${pad(Number(day[1]))}`
  return "invalid"
}

const isHeaderLabel = (value: string) => ["人員", "姓名", "員工", "名字"].includes(clean(value))
const isMealLabel = (value: string) => clean(value).startsWith("供餐")

/** Parses a grid of cell text (rows × columns) taken from an .xlsx sheet or CSV file. */
export function parseScheduleGrid(grid: string[][], selectedMonth: string): ParsedScheduleFile {
  const errors: string[] = []
  const headerIndexes = grid
    .map((row, index) => (isHeaderLabel(row[0] ?? "") ? index : -1))
    .filter((index) => index >= 0)
  const titleRows = grid.slice(0, headerIndexes[0] ?? 0).map((row) => row.join(" "))
  const titleText = titleRows.find((row) => monthFromText(row)) ?? ""
  let month = monthFromText(titleText)
  let monthSource: ParsedScheduleFile["monthSource"] = month ? "file" : "selected"
  if (!month) {
    const isoHeader = headerIndexes
      .flatMap((index) => grid[index].slice(1))
      .map((cell) => /^(20\d{2})[-/.](\d{1,2})[-/.]\d{1,2}/.exec(clean(cell)))
      .find(Boolean)
    if (isoHeader) {
      month = `${isoHeader[1]}-${pad(Number(isoHeader[2]))}`
      monthSource = "file"
    }
  }
  month ??= selectedMonth
  const storeLabel = titleText
    ? titleText
        .slice(0, titleText.search(/20\d{2}/))
        .replace(/\s+/g, " ")
        .trim()
    : ""
  if (!headerIndexes.length) {
    return {
      month,
      monthSource,
      storeLabel,
      dates: [],
      people: [],
      closedDates: [],
      mealTimes: {},
      errors: ["找不到標題列：A 欄要有「人員」或「姓名」，同一列往右是日期。請使用範本。"],
    }
  }
  const validDates = new Set(monthDates(`${month}-01`))
  const people = new Map<string, { name: string; cells: Record<string, ImportEntry> }>()
  const rawByDate = new Map<string, { person: string[]; markers: string[] }>()
  const mealTimes: Record<string, string> = {}
  const seen = new Set<string>()
  headerIndexes.forEach((headerIndex, block) => {
    const end = headerIndexes[block + 1] ?? grid.length
    const blockDates = new Set<string>()
    const columns = grid[headerIndex].map((cell, column) => {
      if (column === 0) return null
      const date = headerDate(cell, month!)
      if (date === "invalid") {
        errors.push(`第 ${headerIndex + 1} 列：「${cell.trim()}」不是日期`)
        return null
      }
      if (!date) return null
      if (!validDates.has(date)) {
        errors.push(`第 ${headerIndex + 1} 列：${date} 不在 ${month} 月內`)
        return null
      }
      if (seen.has(date) || blockDates.has(date)) {
        errors.push(`${date} 重複出現，只採用第一次`)
        return null
      }
      blockDates.add(date)
      rawByDate.set(date, { person: [], markers: /不營業|店休/.test(cell) ? ["不營業"] : [] })
      return date
    })
    blockDates.forEach((date) => seen.add(date))
    for (let rowIndex = headerIndex + 1; rowIndex < end; rowIndex++) {
      const row = grid[rowIndex] ?? []
      const label = row[0] ?? ""
      if (!clean(label)) continue
      if (isMealLabel(label)) {
        columns.forEach((date, column) => {
          if (!date || !blockDates.has(date)) return
          const value = (row[column] ?? "").trim()
          if (!value) return
          if (REST_WORDS.has(clean(value))) rawByDate.get(date)!.markers.push(clean(value))
          else if (value.length > 120) errors.push(`${date} 供餐時間超過 120 字`)
          else mealTimes[date] = value
        })
        continue
      }
      const name = normalizeName(label)
      if (!name) continue
      const person = people.get(name) ?? { name, cells: {} }
      people.set(name, person)
      columns.forEach((date, column) => {
        if (!date || !blockDates.has(date)) return
        const raw = row[column] ?? ""
        rawByDate.get(date)!.person.push(clean(raw))
        const parsed = parseCell(raw)
        if (!parsed || parsed === "closed") return
        if ("error" in parsed) errors.push(`${name} ${date}：${parsed.error}`)
        else person.cells[date] = parsed
      })
    }
  })
  const closedDates: string[] = []
  for (const [date, raw] of rawByDate) {
    const filled = raw.person.filter(Boolean)
    const markedClosed =
      raw.markers.some((marker) => CLOSED_WORDS.has(marker)) ||
      raw.person.some((cell) => CLOSED_WORDS.has(cell))
    const allRest = raw.person.length > 0 && raw.person.every((cell) => REST_WORDS.has(cell))
    const onlyRest = filled.every((cell) => REST_WORDS.has(cell))
    if (onlyRest && (markedClosed || allRest || raw.markers.includes("休"))) closedDates.push(date)
    else if (markedClosed && !onlyRest) errors.push(`${date} 標示不營業，但同一欄有人排班；請擇一`)
  }
  closedDates.sort()
  for (const date of closedDates) {
    delete mealTimes[date]
    for (const person of people.values()) delete person.cells[date]
  }
  return {
    month,
    monthSource,
    storeLabel,
    dates: [...seen].sort(),
    people: [...people.values()],
    closedDates,
    mealTimes,
    errors,
  }
}

/** Splits CSV text into a grid, honouring quoted fields with commas and line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ""
  let quoted = false
  const source = text.replace(/^\uFEFF/, "")
  const delimiter = !source.split(/\r?\n/, 1)[0].includes(",") && source.includes("\t") ? "\t" : ","
  for (let index = 0; index < source.length; index++) {
    const char = source[index]
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        field += '"'
        index++
      } else if (char === '"') quoted = false
      else field += char
    } else if (char === '"' && !field) quoted = true
    else if (char === delimiter) {
      row.push(field)
      field = ""
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[index + 1] === "\n") index++
      row.push(field)
      rows.push(row)
      row = []
      field = ""
    } else field += char
  }
  if (field || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

/** CSV files saved by Excel in Taiwan are often Big5; UTF-8 is tried first. */
export function decodeCsv(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder("big5").decode(bytes)
  }
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return ""
  if (value instanceof Date)
    return `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}`
  if (typeof value === "object") {
    const record = value as Record<string, unknown>
    if (Array.isArray(record.richText))
      return record.richText.map((part: { text?: string }) => part.text ?? "").join("")
    if ("result" in record) return cellText(record.result)
    if ("text" in record) return String(record.text ?? "")
    return ""
  }
  return String(value)
}

/** Reads the first worksheet that has a「人員/姓名」header; merged cells repeat their value. */
export async function readScheduleWorkbook(data: ArrayBuffer): Promise<string[][]> {
  const ExcelJS = (await import("exceljs")).default
  const book = new ExcelJS.Workbook()
  await book.xlsx.load(data)
  const sheets = book.worksheets.map((sheet) => {
    const grid: string[][] = []
    for (let row = 1; row <= sheet.rowCount; row++) {
      const cells: string[] = []
      for (let column = 1; column <= sheet.columnCount; column++)
        cells.push(cellText(sheet.getRow(row).getCell(column).value))
      grid.push(cells)
    }
    return grid
  })
  return sheets.find((grid) => grid.some((row) => isHeaderLabel(row[0] ?? ""))) ?? sheets[0] ?? []
}

export async function readScheduleFile(
  file: File,
  selectedMonth: string,
): Promise<ParsedScheduleFile> {
  const name = file.name.toLowerCase()
  if (file.size > 5 * 1024 * 1024) throw new Error("檔案超過 5 MB，請確認是班表檔案")
  const data = await file.arrayBuffer()
  if (name.endsWith(".xlsx"))
    return parseScheduleGrid(await readScheduleWorkbook(data), selectedMonth)
  if (name.endsWith(".csv") || name.endsWith(".txt"))
    return parseScheduleGrid(parseCsv(decodeCsv(new Uint8Array(data))), selectedMonth)
  throw new Error("只接受 .xlsx 或 .csv；舊版 .xls 請在 Excel 另存為 .xlsx")
}

function personMatcher(people: ImportPerson[], storeId: string) {
  const byName = new Map<string, ImportPerson[]>()
  for (const person of people) {
    const key = normalizeName(person.name)
    byName.set(key, [...(byName.get(key) ?? []), person])
  }
  return (name: string): ImportPerson | "ambiguous" | null => {
    const matches = byName.get(normalizeName(name)) ?? []
    if (matches.length <= 1) return matches[0] ?? null
    const local = matches.filter(
      (person) => person.primaryStoreId === storeId || person.supportStoreIds.includes(storeId),
    )
    return local.length === 1 ? local[0] : "ambiguous"
  }
}

/** Matches names to employees and compares the file with what is already saved. */
export function buildScheduleImportPlan(
  parsed: ParsedScheduleFile,
  storeId: string,
  people: ImportPerson[],
  records: ScheduleRecord[],
  daySettings: ScheduleDaySetting[],
): ScheduleImportPlan {
  const errors = [...parsed.errors]
  const unmatchedNames: string[] = []
  const supportNames: string[] = []
  const match = personMatcher(people, storeId)
  const matched: { person: ImportPerson; cells: Record<string, ImportEntry> }[] = []
  for (const row of parsed.people) {
    const person = match(row.name)
    if (person === "ambiguous") {
      unmatchedNames.push(`${row.name}（員工管理有同名的人，無法判斷是誰）`)
      continue
    }
    if (!person) {
      unmatchedNames.push(row.name)
      continue
    }
    if (matched.some((item) => item.person.id === person.id)) {
      errors.push(`${row.name} 在檔案中出現兩列，只採用第一列`)
      continue
    }
    if (person.primaryStoreId !== storeId && !person.supportStoreIds.includes(storeId))
      supportNames.push(row.name)
    matched.push({ person, cells: row.cells })
  }
  const closed = new Set(parsed.closedDates)
  const days: ImportDayPlan[] = []
  for (const date of parsed.dates) {
    const entries: ImportDayPlan["entries"] = []
    if (!closed.has(date)) {
      for (const { person, cells } of matched) {
        const entry = cells[date]
        if (!entry) continue
        const elsewhere = records.find(
          (row) =>
            row.employeeId === person.id && row.scheduleDate === date && row.storeId !== storeId,
        )
        if (elsewhere) {
          errors.push(`${person.name} ${date} 已在其他門市有排班，這格不會寫入`)
          continue
        }
        entries.push({ employeeId: person.id, name: person.name, ...entry })
      }
    }
    const mealTime = closed.has(date) ? "" : (parsed.mealTimes[date] ?? "")
    if (!closed.has(date) && !entries.length && !mealTime) continue
    const existingRecordIds = records
      .filter((row) => row.storeId === storeId && row.scheduleDate === date)
      .map((row) => row.id)
    const existingSetting =
      daySettings.find((row) => row.storeId === storeId && row.workDate === date) ?? null
    days.push({
      date,
      closed: closed.has(date),
      mealTime,
      entries,
      workingCount: entries.filter((entry) => entry.kind === "shift").length,
      leaveCount: entries.filter((entry) => entry.kind === "leave").length,
      existingRecordIds,
      existingSetting,
      overwrites:
        existingRecordIds.length > 0 ||
        (existingSetting !== null && existingSetting.isClosed !== closed.has(date)),
    })
  }
  return {
    month: parsed.month,
    storeLabel: parsed.storeLabel,
    days,
    closedDates: parsed.closedDates,
    unmatchedNames,
    supportNames,
    errors,
  }
}
