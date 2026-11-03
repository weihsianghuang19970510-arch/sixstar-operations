import { useEffect, useMemo, useState } from "react"
import { ClipboardCheck, Loader2, Save, Search } from "lucide-react"
import { Field, PageHead, Panel, PrimaryButton, inputClass } from "../components/ui"
import { useModulePermissions } from "../context/PermissionContext"
import { getStores } from "../data/settings"
import { getInventoryCountsForDate, getInventorySnapshot, saveInventoryCounts, type InventorySnapshot } from "../data/inventory"
import { errorMessage } from "../lib/errors"
import { todayLocalISO, type Store } from "../types/domain"

export default function InventoryPage() {
  const permissions = useModulePermissions("purchases")
  const [stores, setStores] = useState<Store[]>([])
  const [storeId, setStoreId] = useState("")
  const [date, setDate] = useState(todayLocalISO())
  const [rows, setRows] = useState<InventorySnapshot[]>([])
  const [counts, setCounts] = useState<Record<string, string>>({})
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [query, setQuery] = useState("")
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState("")

  useEffect(() => { void getStores().then((list) => { setStores(list); if (list.length === 1) setStoreId(list[0].id) }).catch((error) => setMessage(errorMessage(error, "載入門市失敗"))) }, [])
  useEffect(() => {
    if (!storeId || !date) { setRows([]); return }
    let cancelled = false
    setLoading(true)
    setMessage("")
    void Promise.all([getInventorySnapshot(storeId, date), getInventoryCountsForDate(storeId, date)]).then(([next, existing]) => {
      if (cancelled) return
      setRows(next)
      setCounts(Object.fromEntries(existing.map((row) => [row.productId, row.quantity])))
      setNotes(Object.fromEntries(existing.map((row) => [row.productId, row.note])))
    }).catch((error) => { if (!cancelled) setMessage(errorMessage(error, "載入庫存失敗")) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [storeId, date])

  const visible = useMemo(() => rows.filter((row) => `${row.code} ${row.name}`.toLowerCase().includes(query.trim().toLowerCase())), [rows, query])
  const filled = Object.values(counts).filter((value) => value !== "").length
  const save = async () => {
    const entries = Object.entries(counts).filter(([, quantity]) => quantity !== "").map(([productId, quantity]) => ({ productId, quantity, note: notes[productId] ?? "" }))
    setSaving(true)
    setMessage("")
    try {
      const count = await saveInventoryCounts(storeId, date, entries)
      setRows(await getInventorySnapshot(storeId, date))
      setMessage(`已儲存 ${count} 筆盤點`)
    } catch (error) { setMessage(errorMessage(error, "盤點儲存失敗")) }
    finally { setSaving(false) }
  }

  return <div>
    <PageHead eyebrow="INVENTORY" title="庫存盤點" text="先填日終實際盤點數，再追蹤隔日以後的進貨、報廢與營業品項數量。未盤點的品項不顯示推算庫存。" />
    <Panel className="mt-6" title="門市庫存" subtitle="數量以品項成本基礎單位呈現；僅已換算成基礎單位的進貨可計入。若原料與售出品項不同，需另設配方換算，這裡不會假設兩者相同。">
      <div className="grid gap-4 border-b border-zinc-800 p-5 sm:grid-cols-3">
        <Field label="門市"><select className={inputClass} value={storeId} onChange={(event) => setStoreId(event.target.value)}><option value="">請選擇門市</option>{stores.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}</select></Field>
        <Field label="截至日期／盤點日期"><input className={inputClass} type="date" value={date} onChange={(event) => setDate(event.target.value)} /></Field>
        <Field label="搜尋品項"><div className="relative"><Search size={16} className="absolute left-3 top-3.5 text-zinc-500"/><input className={`${inputClass} pl-10`} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="代碼或名稱" /></div></Field>
      </div>
      {message && <div className={`border-b border-zinc-800 px-5 py-3 text-sm ${message.startsWith("已儲存") ? "text-green-400" : "text-red-400"}`}>{message}</div>}
      {!storeId ? <div className="p-8 text-center text-sm text-zinc-400">請先選擇門市</div> : loading ? <div className="flex items-center justify-center gap-2 p-8 text-sm text-zinc-400"><Loader2 size={16} className="animate-spin"/>載入品項與庫存…</div> : <>
        <div className="max-h-[65vh] overflow-y-auto p-4"><div className="grid gap-3 lg:grid-cols-2">{visible.map((row) => <div key={row.productId} className="rounded-lg border border-zinc-800 bg-black p-4">
          <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><div className="text-sm font-semibold text-white">{row.code} · {row.name}</div><div className="mt-1 text-xs text-zinc-400">{row.countedAt ? `上次盤點 ${row.countedAt}：${row.countedQuantity?.toLocaleString("zh-TW")} ${row.unit}` : "未建立庫存基準"}</div></div><div className={`text-right text-lg font-semibold tabular-nums ${row.estimatedQuantity != null && row.estimatedQuantity < 0 ? "text-red-400" : "text-white"}`}>{row.estimatedQuantity == null ? "未盤點" : `${row.estimatedQuantity.toLocaleString("zh-TW")} ${row.unit}`}</div></div>
          {row.countedAt && <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-zinc-900 pt-3 text-xs text-zinc-400"><span>盤後進貨 +{row.purchasedSince.toLocaleString("zh-TW")}</span><span>報廢 −{row.wastedSince.toLocaleString("zh-TW")}</span><span>營業品項 −{row.soldSince.toLocaleString("zh-TW")}</span></div>}
          {(permissions.create || permissions.update) && <div className="mt-4 grid gap-2 border-t border-zinc-900 pt-4 sm:grid-cols-[1fr_1.4fr]"><Field label="本日實際盤點"><div className="relative"><input className={`${inputClass} pr-12`} type="number" min="0" step="0.001" placeholder="未填" value={counts[row.productId] ?? ""} onChange={(event) => setCounts((current) => ({ ...current, [row.productId]: event.target.value }))} /><span className="absolute right-3 top-3 text-xs text-zinc-400">{row.unit}</span></div></Field><Field label="備註"><input className={inputClass} value={notes[row.productId] ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [row.productId]: event.target.value }))} placeholder="選填" /></Field></div>}
        </div>)}</div>{visible.length === 0 && <div className="py-10 text-center text-sm text-zinc-400">沒有符合的品項</div>}</div>
        {(permissions.create || permissions.update) && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 p-5"><span className="flex items-center gap-2 text-xs text-zinc-400"><ClipboardCheck size={15}/>已填 {filled} 個品項；盤點視為當日日終數量</span><PrimaryButton disabled={saving || !filled} onClick={() => void save()}>{saving ? <Loader2 size={16} className="animate-spin"/> : <Save size={16}/>}儲存盤點</PrimaryButton></div>}
      </>}
    </Panel>
  </div>
}
