export const EXCEL_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

/** A workbook with an .xlsx suffix must contain an Open XML ZIP archive. */
export function excelFile(
  name: string,
  data: ArrayBuffer | Uint8Array,
): { name: string; blob: Blob } {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
  if (
    bytes.length < 4 ||
    bytes[0] !== 0x50 ||
    bytes[1] !== 0x4b ||
    bytes[2] !== 0x03 ||
    bytes[3] !== 0x04
  ) {
    throw new Error("Excel 檔案產生失敗，請重新匯出。")
  }
  const stem = name.replace(/\.(xlsx|xls)$/i, "")
  return { name: `${stem}.xlsx`, blob: new Blob([new Uint8Array(bytes)], { type: EXCEL_MIME }) }
}

export function downloadExcel(name: string, data: ArrayBuffer | Uint8Array): void {
  const file = excelFile(name, data)
  const url = URL.createObjectURL(file.blob)
  const link = document.createElement("a")
  link.href = url
  link.download = file.name
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
