export function moveDate(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00`)
  value.setDate(value.getDate() + days)
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`
}

export function weekDates(date: string): string[] {
  const day = new Date(`${date}T12:00:00`).getDay()
  const monday = moveDate(date, -(day + 6) % 7)
  return Array.from({ length: 7 }, (_, index) => moveDate(monday, index))
}

export function monthDates(date: string): string[] {
  const [year, month] = date.slice(0, 7).split("-").map(Number)
  const count = new Date(year, month, 0).getDate()
  return Array.from(
    { length: count },
    (_, index) => `${year}-${String(month).padStart(2, "0")}-${String(index + 1).padStart(2, "0")}`,
  )
}

export function copyCandidates<
  T extends { scheduleDate: string; employeeId: string; storeId: string },
>(records: T[], start: string, storeId: string, employeeIds: string[]) {
  const previous = weekDates(moveDate(start, -7))
  const eligible = new Set(employeeIds)
  const occupied = new Set(records.map((row) => `${row.employeeId}:${row.scheduleDate}`))
  const source = records.filter(
    (row) =>
      row.storeId === storeId &&
      previous.includes(row.scheduleDate) &&
      eligible.has(row.employeeId),
  )
  return {
    rows: source
      .filter((row) => !occupied.has(`${row.employeeId}:${moveDate(row.scheduleDate, 7)}`))
      .map((row) => ({ ...row, scheduleDate: moveDate(row.scheduleDate, 7) })),
    skipped: source.filter((row) =>
      occupied.has(`${row.employeeId}:${moveDate(row.scheduleDate, 7)}`),
    ).length,
  }
}
