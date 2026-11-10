import { useEffect, useState } from "react"
import { Download, Image, Sheet } from "lucide-react"
import { SecondaryButton } from "./ui"
import type { ScheduleExport } from "../lib/scheduleExport"
import { errorMessage } from "../lib/errors"

export default function ScheduleExportPanel({
  load,
  disabled,
}: {
  load: () => Promise<ScheduleExport>
  disabled: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [files, setFiles] = useState<{ name: string; url: string; image: boolean }[]>([])
  useEffect(
    () => () => {
      files.forEach((file) => URL.revokeObjectURL(file.url))
    },
    [files],
  )
  const generate = async (format: "image" | "excel") => {
    if (disabled || busy) return
    setBusy(true)
    setError("")
    setFiles([])
    try {
      const data = await load()
      const exporter = await import("../lib/scheduleExport")
      const output = await (format === "image"
        ? exporter.createScheduleImages(data)
        : exporter.createScheduleExcel(data))
      setFiles(
        output.map((file) => ({
          name: file.name,
          url: URL.createObjectURL(file.blob),
          image: format === "image",
        })),
      )
    } catch (cause) {
      setError(errorMessage(cause, "匯出失敗，請重試。"))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="border-t border-zinc-800 p-4">
      <div className="schedule-actions">
        <SecondaryButton disabled={disabled || busy} onClick={() => void generate("image")}>
          <Image size={16} />
          匯出圖片
        </SecondaryButton>
        <SecondaryButton disabled={disabled || busy} onClick={() => void generate("excel")}>
          <Sheet size={16} />
          匯出 Excel
        </SecondaryButton>
      </div>
      <p className="mt-2 text-xs text-zinc-400">
        Excel
        與圖片都把整月分成上下兩區，姓名直排、日期橫排；最後一列是供餐時間。不營業日紅底、休假紅字，兩者都由門市自行設定。請先儲存修改再匯出。
      </p>
      <div role="status" className="mt-2 text-sm">
        {busy
          ? "正在整理班表…"
          : error || (files.length ? "班表已產生，請點下方下載。圖片也可長按儲存。" : "")}
      </div>
      {files.map((file) => (
        <div className="mt-3 min-w-0" key={file.url}>
          <a
            className="inline-flex max-w-full items-center gap-2 break-all rounded-lg border border-green-700 px-4 py-3 text-sm text-green-400"
            href={file.url}
            download={file.name}
          >
            <Download size={16} className="shrink-0" />
            {file.name}
          </a>
          {file.image && (
            <img className="mt-3 h-auto w-full rounded-lg" src={file.url} alt={file.name} />
          )}
        </div>
      ))}
    </div>
  )
}
