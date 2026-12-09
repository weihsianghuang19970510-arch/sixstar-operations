import { useRef, useState } from "react"
import { Check, Download, FileUp, X } from "lucide-react"
import { PrimaryButton, SecondaryButton } from "./ui"
import { errorMessage } from "../lib/errors"
import type { ScheduleImportPlan } from "../lib/scheduleImport"
import type { ScheduleImportResult } from "../data/schedules"

type Props = {
  storeName: string
  month: string
  disabled: boolean
  canOverwrite: boolean
  /** Reads the file and compares it with fresh data for the selected store. */
  preview: (file: File) => Promise<ScheduleImportPlan>
  apply: (plan: ScheduleImportPlan, overwrite: boolean) => Promise<ScheduleImportResult>
  downloadTemplate: () => Promise<{ name: string; blob: Blob }>
}

const weekdays = ["日", "一", "二", "三", "四", "五", "六"]
const dayLabel = (date: string) =>
  `${Number(date.slice(5, 7))}/${Number(date.slice(8))}（${weekdays[new Date(`${date}T12:00:00`).getDay()]}）`

export default function ScheduleImportPanel({
  storeName,
  month,
  disabled,
  canOverwrite,
  preview,
  apply,
  downloadTemplate,
}: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState("")
  const [fileName, setFileName] = useState("")
  const [plan, setPlan] = useState<ScheduleImportPlan | null>(null)
  const [overwrite, setOverwrite] = useState(false)
  const reset = () => {
    setPlan(null)
    setFileName("")
    setOverwrite(false)
  }
  const choose = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    setStatus("")
    reset()
    try {
      setPlan(await preview(file))
      setFileName(file.name)
    } catch (cause) {
      setStatus(errorMessage(cause, "班表檔案讀取失敗"))
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ""
    }
  }
  const template = async () => {
    setBusy(true)
    setStatus("")
    try {
      const file = await downloadTemplate()
      const url = URL.createObjectURL(file.blob)
      const link = document.createElement("a")
      link.href = url
      link.download = file.name
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (cause) {
      setStatus(errorMessage(cause, "範本產生失敗"))
    } finally {
      setBusy(false)
    }
  }
  const overwriting = plan?.days.filter((day) => day.overwrites) ?? []
  const writable = plan?.days.filter((day) => overwrite || !day.overwrites) ?? []
  const confirm = async () => {
    if (!plan || !writable.length) return
    const message =
      overwrite && overwriting.length
        ? `將寫入 ${writable.length} 天，其中 ${overwriting.length} 天會覆蓋既有排班。確定？`
        : `將寫入 ${writable.length} 天班表。確定？`
    if (!window.confirm(message)) return
    setBusy(true)
    setStatus("")
    try {
      const result = await apply(plan, overwrite)
      const skipped = plan.days.length - writable.length
      setStatus(
        [
          `已寫入 ${result.written.length} 天。`,
          skipped ? `略過 ${skipped} 天已有排班的日期。` : "",
          result.failed.length
            ? `未成功 ${result.failed.length} 天（該日已還原）：\n${result.failed.join("\n")}`
            : "",
        ]
          .filter(Boolean)
          .join("\n"),
      )
      reset()
    } catch (cause) {
      setStatus(errorMessage(cause, "班表寫入失敗"))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="p-4">
      <div className="schedule-actions">
        <SecondaryButton disabled={disabled || busy} onClick={() => void template()}>
          <Download size={16} />
          下載範本
        </SecondaryButton>
        <PrimaryButton disabled={disabled || busy} onClick={() => input.current?.click()}>
          <FileUp size={16} />
          上傳班表
        </PrimaryButton>
        <input
          ref={input}
          type="file"
          className="hidden"
          accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          onChange={(event) => void choose(event.target.files?.[0])}
        />
      </div>
      <p className="mt-2 text-xs leading-5 text-zinc-400">
        上傳到「{storeName}」。格式與「匯出 Excel」相同：姓名直排、日期橫排，格子寫
        08:00-12:00；個人格寫「休」是休假，整欄都寫「休」或任一格寫「不營業」代表當天不營業；「供餐時間」列可留空。也可直接上傳匯出的檔案修改後再傳回。上傳後會先預覽，按「確認寫入」才會儲存；檔案中空白的日期不會變更。
      </p>
      <div role="status" className="mt-2 whitespace-pre-wrap text-sm text-zinc-200">
        {busy ? "處理中…" : status}
      </div>
      {plan && (
        <div className="mt-4 rounded-lg border border-zinc-700 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-medium text-white">
              預覽：{fileName} · {plan.month} · {storeName}
            </div>
            {plan.month !== month && (
              <span className="text-xs text-amber-400">
                檔案月份是 {plan.month}，與畫面目前月份 {month} 不同，將寫入 {plan.month}。
              </span>
            )}
          </div>
          {plan.errors.length > 0 && (
            <div className="mt-3 rounded-md border border-red-500/40 p-3 text-sm text-red-300">
              <div className="font-medium">格式問題（這些格子不會寫入）：</div>
              <ul className="mt-1 list-disc pl-5">
                {plan.errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            </div>
          )}
          {plan.unmatchedNames.length > 0 && (
            <div className="mt-3 rounded-md border border-amber-500/40 p-3 text-sm text-amber-300">
              <div className="font-medium">
                員工管理找不到這些姓名，整列不會寫入（不會自動新增員工）：
              </div>
              <div className="mt-1">{plan.unmatchedNames.join("、")}</div>
            </div>
          )}
          {plan.supportNames.length > 0 && (
            <p className="mt-3 text-xs text-zinc-400">
              非本店常駐人員，將以支援排入：{plan.supportNames.join("、")}
            </p>
          )}
          {plan.days.length === 0 ? (
            <p className="mt-3 text-sm text-zinc-400">檔案中沒有可寫入的日期。</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="text-xs text-zinc-400">
                  <tr>
                    <th className="py-2 pr-3">日期</th>
                    <th className="py-2 pr-3">狀態</th>
                    <th className="py-2 pr-3">供餐時間</th>
                    <th className="py-2">既有資料</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.days.map((day) => (
                    <tr
                      key={day.date}
                      className={`border-t border-zinc-800 ${day.closed ? "bg-red-950/40" : ""} ${day.overwrites && !overwrite ? "opacity-50" : ""}`}
                    >
                      <td className="py-2 pr-3 text-white">{dayLabel(day.date)}</td>
                      <td className="py-2 pr-3">
                        {day.closed ? (
                          <span className="font-medium text-red-400">不營業</span>
                        ) : (
                          <span className="text-green-400">
                            {day.workingCount} 人上班
                            {day.leaveCount ? (
                              <span className="text-red-400"> · {day.leaveCount} 人休假</span>
                            ) : null}
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-zinc-300">{day.mealTime || "—"}</td>
                      <td className="py-2 text-xs">
                        {day.overwrites ? (
                          <span className="text-amber-400">
                            {day.existingRecordIds.length
                              ? `已有 ${day.existingRecordIds.length} 筆排班`
                              : day.existingSetting?.isClosed
                                ? "原為不營業"
                                : "已有設定"}
                            {overwrite ? "，將覆蓋" : "，將略過"}
                          </span>
                        ) : (
                          <span className="text-zinc-500">新增</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="mt-3 text-sm text-zinc-300">
            共 {plan.days.length} 天：上班日 {plan.days.filter((day) => !day.closed).length}{" "}
            天、不營業 {plan.days.filter((day) => day.closed).length} 天。
          </div>
          {overwriting.length > 0 && (
            <fieldset className="mt-3 space-y-2 text-sm text-zinc-200">
              <legend className="mb-1 text-amber-400">
                有 {overwriting.length} 天已經有排班或不同的營業設定，要怎麼處理？
              </legend>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  checked={!overwrite}
                  onChange={() => setOverwrite(false)}
                  disabled={busy}
                />
                略過這些日期，保留原本的排班
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  checked={overwrite}
                  onChange={() => setOverwrite(true)}
                  disabled={busy || !canOverwrite}
                />
                以檔案覆蓋這些日期的排班
                {!canOverwrite && (
                  <span className="text-xs text-zinc-500">（沒有修改排班權限）</span>
                )}
              </label>
            </fieldset>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <PrimaryButton disabled={busy || !writable.length} onClick={() => void confirm()}>
              <Check size={16} />
              確認寫入 {writable.length} 天
            </PrimaryButton>
            <SecondaryButton disabled={busy} onClick={reset}>
              <X size={16} />
              取消
            </SecondaryButton>
          </div>
        </div>
      )}
    </div>
  )
}
