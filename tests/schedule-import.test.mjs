import assert from "node:assert/strict"
import fs from "node:fs/promises"
import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"
import ts from "typescript"

const asModule = (code) => `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
const compile = async (path) =>
  ts.transpileModule(await fs.readFile(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText
const calendar = asModule(await compile("../src/lib/scheduleCalendar.ts"))
const excelDownload = asModule(await compile("../src/lib/excelDownload.ts"))
const excel = pathToFileURL(createRequire(import.meta.url).resolve("exceljs")).href
const link = (code) =>
  code
    .replace('"./scheduleCalendar"', JSON.stringify(calendar))
    .replace('"./excelDownload"', JSON.stringify(excelDownload))
    .replace('"exceljs"', JSON.stringify(excel))
const exporter = await import(asModule(link(await compile("../src/lib/scheduleExport.ts"))))
const importer = await import(asModule(link(await compile("../src/lib/scheduleImport.ts"))))

const people = [
  { id: "a", name: "測試店長", position: "manager", primaryStoreId: "one", supportStoreIds: [] },
  { id: "b", name: "測試員工", position: "staff", primaryStoreId: "one", supportStoreIds: [] },
  { id: "c", name: "支援人員", position: "staff", primaryStoreId: "two", supportStoreIds: [] },
]
const record = (employeeId, scheduleDate, extra = {}) => ({
  id: `${employeeId}-${scheduleDate}`,
  employeeId,
  storeId: "one",
  scheduleDate,
  shiftName: "自訂",
  startTime: "08:00",
  endTime: "12:00",
  isLeave: false,
  note: "",
  ...extra,
})
const records = [
  record("a", "2026-10-01"),
  record("b", "2026-10-01", { startTime: "22:00", endTime: "06:00" }),
  record("b", "2026-10-02", { isLeave: true, leaveType: "休", startTime: "", endTime: "" }),
]
const daySettings = [
  { storeId: "one", workDate: "2026-10-05", isClosed: true, mealTime: "" },
  { storeId: "one", workDate: "2026-10-01", isClosed: false, mealTime: "11:00-13:30" },
  { storeId: "one", workDate: "2026-10-02", isClosed: false, mealTime: "11:00-13:30" },
]

// Round trip: the exported workbook must read back as the same month.
const data = exporter.prepareScheduleExport(
  "one",
  "測試店",
  "2026-10-01",
  people,
  records,
  daySettings,
)
const [file] = await exporter.createScheduleExcel(data)
const grid = await importer.readScheduleWorkbook(await file.blob.arrayBuffer())
const parsed = importer.parseScheduleGrid(grid, "2026-01")
assert.deepEqual(parsed.errors, [])
assert.equal(parsed.month, "2026-10")
assert.equal(parsed.monthSource, "file")
assert.equal(parsed.storeLabel, "測試店")
assert.equal(parsed.dates.length, 31)
assert.deepEqual(parsed.closedDates, ["2026-10-05"])
assert.equal(parsed.mealTimes["2026-10-01"], "11:00-13:30")
assert.deepEqual(
  parsed.people.map((p) => p.name),
  ["測試店長", "測試員工"],
)
assert.deepEqual(parsed.people[1].cells["2026-10-01"], {
  kind: "shift",
  startTime: "22:00",
  endTime: "06:00",
})
assert.deepEqual(parsed.people[1].cells["2026-10-02"], { kind: "leave", leaveType: "休" })

const plan = importer.buildScheduleImportPlan(parsed, "one", people, records, daySettings)
assert.deepEqual(plan.unmatchedNames, [])
const day1 = plan.days.find((day) => day.date === "2026-10-01")
assert.equal(day1.workingCount, 2)
assert.equal(day1.overwrites, true)
assert.equal(day1.existingRecordIds.length, 2)
const day5 = plan.days.find((day) => day.date === "2026-10-05")
assert.equal(day5.closed, true)
assert.equal(day5.overwrites, false)
// Days with nothing in the file are left alone.
assert.equal(
  plan.days.some((day) => day.date === "2026-10-10"),
  false,
)

// CSV: simple header, names that do not match, a closed column and bad cells.
const csv = [
  "姓名,2026-11-01,2026-11-02,2026-11-03,2026-11-04",
  '測試店長,8:00-12:00,休,不營業,"08:00-12:00\n13:00-17:00"',
  '"測試員工（店長）",13:00~17:00,08:00-17:00,,早班',
  "不存在的人,08:00-12:00,,,",
  "支援人員,,10:00-14:00,,",
  "供餐時間,11:00-13:00,,,",
].join("\r\n")
const csvParsed = importer.parseScheduleGrid(
  importer.parseCsv(importer.decodeCsv(new TextEncoder().encode(`﻿${csv}`))),
  "2026-01",
)
assert.equal(csvParsed.month, "2026-11")
assert.deepEqual(csvParsed.closedDates, ["2026-11-03"])
assert.equal(csvParsed.errors.length, 2)
assert.match(csvParsed.errors.join("\n"), /同一格只能有一個班別/)
assert.match(csvParsed.errors.join("\n"), /早班/)
const csvPlan = importer.buildScheduleImportPlan(
  csvParsed,
  "one",
  people,
  [{ ...record("c", "2026-11-02"), storeId: "two" }],
  [],
)
assert.deepEqual(csvPlan.unmatchedNames, ["不存在的人"])
assert.deepEqual(csvPlan.supportNames, ["支援人員"])
assert.match(csvPlan.errors.join("\n"), /支援人員 2026-11-02 已在其他門市/)
const nov1 = csvPlan.days.find((day) => day.date === "2026-11-01")
assert.equal(nov1.workingCount, 2)
assert.equal(nov1.mealTime, "11:00-13:00")
assert.deepEqual(nov1.entries[0], {
  employeeId: "a",
  name: "測試店長",
  kind: "shift",
  startTime: "08:00",
  endTime: "12:00",
})
const nov2 = csvPlan.days.find((day) => day.date === "2026-11-02")
assert.equal(nov2.workingCount, 1)
assert.equal(nov2.leaveCount, 1)
assert.equal(csvPlan.days.find((day) => day.date === "2026-11-03").closed, true)
// A new closed day is not an overwrite; reopening a saved closed day is.
assert.equal(csvPlan.days.find((day) => day.date === "2026-11-03").overwrites, false)
const reopen = importer.buildScheduleImportPlan(
  csvParsed,
  "one",
  people,
  [],
  [{ storeId: "one", workDate: "2026-11-01", isClosed: true, mealTime: "" }],
)
assert.equal(reopen.days.find((day) => day.date === "2026-11-01").overwrites, true)

// A column marked 不營業 that still has a shift is an error, not a closed day.
const mixed = importer.parseScheduleGrid(
  [
    ["姓名", "2026-11-05"],
    ["測試店長", "不營業"],
    ["測試員工", "08:00-12:00"],
  ],
  "2026-11",
)
assert.deepEqual(mixed.closedDates, [])
assert.match(mixed.errors[0], /標示不營業/)
// A whole column of personal「休」 means the store is closed that day.
assert.deepEqual(
  importer.parseScheduleGrid(
    [
      ["人員", "6 日（五）"],
      ["測試店長", "休"],
      ["測試員工", "休"],
    ],
    "2026-11",
  ).closedDates,
  ["2026-11-06"],
)
// Big5 CSV saved by Excel still decodes.
assert.equal(importer.decodeCsv(new Uint8Array([0xa5, 0xf0])), "休")
console.log("schedule import tests passed")
