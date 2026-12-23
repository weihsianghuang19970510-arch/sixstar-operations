import { useState } from "react"
import type { dashboardBundle } from "../data/analytics"
import { formatMoney, formatPercent, type PurchaseCostBucket } from "../types/domain"
import { inputClass } from "./ui"

type Bundle = Awaited<ReturnType<typeof dashboardBundle>>
type Tab = PurchaseCostBucket | "excluded" | "all" | "pure" | "drinks" | "cups" | "operations"
type CostLine = Bundle["costLines"][number]
const labels: Record<Tab,string> = {
  food: "食材成本", excluded: "非食材成本", pure: "純食材", packaging: "包材", drinks: "飲品",
  cups: "飲品包材", operations: "營運及其他", other: "其他進貨合計", all: "全部進貨",
}
function matches(line: CostLine,tab: Tab) {
  if (tab === "excluded") return !line.included
  if (tab === "all") return true
  if (tab === "food") return line.included
  if (tab === "pure") return line.bucket === "food"
  if (tab === "drinks") return line.kind === "飲品"
  if (tab === "cups") return line.kind === "飲品包材"
  if (tab === "operations") return line.bucket === "other" && !["飲品","飲品包材"].includes(line.kind)
  return line.bucket === tab
}

function ItemDetails({line,bundle}: {line: CostLine; bundle: Bundle}) {
  const groups = new Map<string,{ amount: number; entries: CostLine["entries"] }>()
  for (const row of line.entries) {
    const key = row.qDetail || (row.productCode ? "公司品項" : "原分類紀錄")
    const group = groups.get(key) ?? {amount:0, entries:[] as CostLine["entries"]}
    group.amount += Math.round(row.amount*100)
    group.entries.push(row)
    groups.set(key,group)
  }
  return <div className="mt-3 space-y-3 text-xs">
    {[...groups].sort((a,b)=>b[1].amount-a[1].amount).map(([key,group])=>{
      const items = new Map<string,typeof group>()
      for (const row of group.entries) {
        const caption = [row.productCode, row.productName, row.unit].filter(Boolean).join(" · ") || row.supplierName || "未填品項"
        const item = items.get(caption) ?? {amount:0,entries:[] as CostLine["entries"]}
        item.amount += Math.round(row.amount*100)
        item.entries.push(row)
        items.set(caption,item)
      }
      return <div key={key} className="rounded-md bg-zinc-900/70 p-3">
        <div className="flex justify-between gap-3 font-medium text-amber-200"><span>{key}</span><span>{formatMoney(group.amount/100,2)}</span></div>
        {[...items].sort((a,b)=>b[1].amount-a[1].amount).map(([caption,item])=>{
          const qty=item.entries.reduce((s,r)=>s+(r.quantity??0),0)
          const sample=item.entries[0]
          return <details className="mt-2 border-t border-zinc-800" key={caption}>
            <summary className="cursor-pointer break-words py-2 leading-6 text-white">{caption}　{formatMoney(item.amount/100,2)}
              <span className="ml-2 text-zinc-400">{item.entries.length} 筆
                {qty>0 && " · "+Number(qty.toFixed(4))+sample.unit}
                {qty>0 && sample.qCode && " · 均價 "+formatMoney(item.amount/100/qty,2)}
              </span>
            </summary>
            {item.entries.map((r,i)=><div key={r.id??i} className="flex flex-wrap justify-between gap-1 py-1.5 text-zinc-300">
              <span>{r.purchaseDate}　{bundle.stores.find(s=>s.id===r.storeId)?.name}　{r.supplierName}</span>
              <span>{r.quantity!=null && String(r.quantity)+(r.unit??"")}{r.qUnitPrice!=null && " × "+r.qUnitPrice}　{formatMoney(r.amount,2)}</span>
            </div>)}
          </details>
        })}
      </div>
    })}
  </div>
}

export default function PurchaseBreakdown({
  bundle, initial,
}: { bundle: Bundle; initial: Tab }) {
  const [tab, setTab] = useState<Tab>(initial)
  const [selected, setSelected] = useState("")
  const { summary, settings, costLines, storeCostLines, storesData } = bundle
  const money = (n: number) => formatMoney(n, settings.moneyDecimals)
  const ratio = (n: number, base: number) =>
    base > 0 ? formatPercent(n / base * 100, settings.percentDecimals) : "—"
  const lines = costLines.filter((line) => matches(line,tab))
  const keyOf = (line: Bundle["costLines"][number]) => line.bucket + "/" + line.category
  const choice = lines.find((line) => keyOf(line) === selected)
  const total = lines.reduce((sum, line) => sum + line.amount, 0)
  const compare = storesData.map((store) => {
    const values = storeCostLines.find((row) => row.storeId === store.storeId)?.lines ?? []
    const amount = values.filter((line) => choice ? keyOf(line) === selected : matches(line,tab))
      .reduce((sum, line) => sum + line.amount, 0)
    return { ...store, amount }
  }).sort((a, b) => b.amount - a.amount)
  return (
    <section aria-label="進貨分類分析" className="border-t border-zinc-800 p-4 sm:p-5">
      <div className="flex flex-wrap gap-2">
        {(Object.keys(labels) as Tab[]).map((id) =>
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
            <div className="mb-2 text-xs text-zinc-400">點分類看細項，再點品項看供應商及單價</div>
            {lines.map((line) => {
              const key = keyOf(line)
              return (
                <details key={key} className="border-t border-zinc-800 py-3">
                  <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="text-white">{line.name} ↘
                      <span className="ml-2 text-xs text-zinc-400">
                        {line.kind} · {line.count} 筆
                      </span>
                    </span>
                    <span className="tabular-nums text-white">{money(line.amount)}
                      <span className="ml-3 inline-block min-w-14 text-right text-zinc-400">{ratio(line.amount, summary.revenue)}</span>
                    </span>
                  </summary>
                  <div className="mt-2 h-1 overflow-hidden rounded-full bg-zinc-800" aria-hidden="true">
                    <div className="h-full rounded-full bg-amber-400/80"
                      style={{ width: (lines[0].amount > 0 ? line.amount / lines[0].amount * 100 : 0) + "%" }} />
                  </div>
                  <ItemDetails line={line} bundle={bundle} />
                </details>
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
                      {line.name} · {line.kind}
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
        新單依進貨分類的「納入食材」設定計算。舊單保留原歸屬，損益只扣一次進貨總額。
      </p>
    </section>
  )
}
