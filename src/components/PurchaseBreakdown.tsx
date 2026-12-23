import { useState } from "react"
import type { dashboardBundle } from "../data/analytics"
import { bucketNames } from "../lib/purchaseCosts"
import { formatMoney, formatPercent, type PurchaseCostBucket } from "../types/domain"
import { inputClass } from "./ui"

type Bundle = Awaited<ReturnType<typeof dashboardBundle>>
type Tab = PurchaseCostBucket | "all"

export default function PurchaseBreakdown({
  bundle, initial,
}: { bundle: Bundle; initial: Tab }) {
  const [tab, setTab] = useState<Tab>(initial)
  const [selected, setSelected] = useState("")
  const { summary, settings, costLines, storeCostLines, storesData } = bundle
  const money = (n: number) => formatMoney(n, settings.moneyDecimals)
  const ratio = (n: number, base: number) =>
    base > 0 ? formatPercent(n / base * 100, settings.percentDecimals) : "—"
  const lines = costLines.filter((line) => tab === "all" || line.bucket === tab)
  const keyOf = (line: Bundle["costLines"][number]) => line.bucket + "/" + line.category
  const choice = lines.find((line) => keyOf(line) === selected)
  const total = lines.reduce((sum, line) => sum + line.amount, 0)
  const labels = { ...bucketNames, all: "全部進貨" }
  const compare = storesData.map((store) => {
    const values = storeCostLines.find((row) => row.storeId === store.storeId)?.lines ?? []
    const amount = values.filter((line) => choice ? keyOf(line) === selected : tab === "all" || line.bucket === tab)
      .reduce((sum, line) => sum + line.amount, 0)
    return { ...store, amount }
  }).sort((a, b) => b.amount - a.amount)
  return (
    <section aria-label="進貨分類分析" className="border-t border-zinc-800 p-4 sm:p-5">
      <div className="flex flex-wrap gap-2">
        {(["food", "packaging", "other", "all"] as const).map((id) =>
          <button key={id} type="button" aria-pressed={tab === id}
            onClick={() => { setTab(id); setSelected("") }}
            className={`rounded-md border px-3 py-2.5 text-sm ${tab === id
              ? "border-amber-400/50 bg-amber-400/10 text-amber-300"
              : "border-zinc-800 text-zinc-300 hover:border-zinc-500"}`}>
            {labels[id]}
          </button>)}
      </div>
      <div className="my-4 flex flex-wrap items-baseline justify-between gap-2 text-sm text-zinc-300">
        <span>{labels[tab]}合計　<span className="text-lg font-semibold text-white">{money(total)}</span></span>
        <span>占營收 {ratio(total, summary.revenue)}</span>
      </div>
      {!lines.length ? <div className="py-4 text-sm text-zinc-400">所選期間沒有此類進貨。</div> : (
        <div className={`grid gap-6 ${compare.length > 1 ? "xl:grid-cols-2" : ""}`}>
          <div className="min-w-0">
            <div className="mb-2 text-xs text-zinc-400">分類明細 · 進貨金額與營收占比</div>
            {lines.map((line) => {
              const key = keyOf(line)
              return (
                <div key={key} className="border-t border-zinc-800 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="text-white">{line.name}
                      <span className="ml-2 text-xs text-zinc-400">
                        {tab === "all" ? bucketNames[line.bucket] + " · " : ""}{line.count} 筆
                      </span>
                    </span>
                    <span className="tabular-nums text-white">{money(line.amount)}
                      <span className="ml-3 inline-block min-w-14 text-right text-zinc-400">{ratio(line.amount, summary.revenue)}</span>
                    </span>
                  </div>
                  <div className="mt-2 h-1 overflow-hidden rounded-full bg-zinc-800" aria-hidden="true">
                    <div className="h-full rounded-full bg-amber-400/80"
                      style={{ width: (lines[0].amount > 0 ? line.amount / lines[0].amount * 100 : 0) + "%" }} />
                  </div>
                </div>
              )
            })}
          </div>
          {compare.length > 1 && (
            <div className="min-w-0">
              <label className="mb-3 block text-xs text-zinc-400">
                門市比較 · 占各店營收
                <select className={`${inputClass} mt-2`} value={choice ? selected : ""}
                  onChange={(e) => setSelected(e.target.value)}>
                  <option value="">{labels[tab]}合計</option>
                  {lines.map((line) => (
                    <option key={keyOf(line)} value={keyOf(line)}>
                      {line.name}{tab === "all" ? " · " + bucketNames[line.bucket] : ""}
                    </option>
                  ))}
                </select>
              </label>
              {compare.map((row) => (
                <div key={row.storeId} className="flex flex-wrap items-center justify-between gap-1 border-t border-zinc-800 py-2.5 text-sm text-zinc-300">
                  <span>{row.storeName}</span>
                  <span className="tabular-nums">{money(row.amount)}
                    <span className="ml-3 inline-block min-w-14 text-right">{ratio(row.amount, row.revenue)}</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <p className="mt-3 text-xs leading-5 text-zinc-400">
        按進貨日及入帳時的分類規則統計。食材金額尚未扣除庫存結餘，沒有營收時占比顯示「—」。
      </p>
    </section>
  )
}
