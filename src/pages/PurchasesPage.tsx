import ReceiptReader from "../components/ReceiptReader"
import QPurchaseFields from "../components/QPurchaseFields"
import { getQItems, getQHistory } from "../data/qCatalog"
import { qAmount, qBucket, normalizeQ, type QItem, type QHistory } from "../lib/qCatalog"
import { countsAsFood, purchaseLabel } from "../lib/purchaseCosts"
import { useEffect, useMemo, useRef, useState } from "react"
import { Edit3, PackagePlus, Plus, Save, Search, Trash2, X } from "lucide-react"
import {
  EmptyState,
  Field,
  PageHead,
  Panel,
  PrimaryButton,
  SecondaryButton,
  Tabs,
  inputClass,
} from "../components/ui"
import { bucketNames, costBreakdown, draftBucket, postedBucket, supplierMatches } from "../lib/purchaseCosts"
import { useSystemNoticeState } from "../lib/systemNotice"
import { errorMessage } from "../lib/errors"
import {
  createPurchases,
  deletePurchase,
  getPurchases,
  getSuppliers,
  updatePurchase,
  type PurchaseForm,
} from "../data/purchases"
import {
  defaultProductPurchaseUnitId,
  getProductPurchaseUnits,
  getProducts,
  getSettings,
  getStores,
} from "../data/settings"
import { useModulePermissions } from "../context/PermissionContext"
import {
  PURCHASE_CATEGORY_LABELS,
  formatMoney,
  currentMonthLocal,
  todayLocalISO,
  type Product,
  daysInMonth,
  type PurchaseRecord,
  type Store,
  type Supplier,
  type SystemSettings,
} from "../types/domain"

const blank = (): PurchaseForm => ({
  purchaseDate: todayLocalISO(),
  storeId: "",
  category: "",
  supplierId: "",
  amount: "",
  productId: "",
  quantity: "",
  purchaseUnitId: "box",
  note: "",
})
const qty = (n: number) => (Number.isInteger(n) ? String(n) : Number(n.toFixed(6)).toString())

type Entry = PurchaseForm & { linked?: boolean }

function CostTotals({ totals }: { totals: ReturnType<typeof costBreakdown> }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-live="polite">
      {([
        ["進貨合計", totals.purchaseTotal],
        ["便當成本（含餐點包材）", totals.foodCost],
        ["純食材", totals.pureFoodCost],
        ["餐點包材", totals.mealPackaging],
        ["飲品", totals.drinkCost],
        ["飲品包材", totals.drinkPackaging],
        ["營運及其他", totals.operatingPurchases],
        ...(totals.packagingCost>totals.mealPackaging
          ? [["舊單包材", Number((totals.packagingCost-totals.mealPackaging).toFixed(2))] as const] : []),
      ] as const).map(([label, value]) => (
        <div key={label} className="min-w-0 rounded-md border border-zinc-800 bg-black p-3">
          <div className="text-xs text-zinc-400">{label}</div>
          <div className={`mt-1 break-words text-base font-semibold tabular-nums ${label.startsWith("便當成本") ? "text-amber-300" : "text-white"}`}>
            {formatMoney(value, Number.isInteger(value) ? 0 : 2)}
          </div>
        </div>
      ))}
    </div>
  )
}

export default function PurchasesPage() {
  const permissions = useModulePermissions("purchases")
  const [tab, setTab] = useState(permissions.create ? "add" : "records")
  const [entries, setEntries] = useState<Entry[]>([blank()])
  const [original, setOriginal] = useState<PurchaseRecord | undefined>()
  const [records, setRecords] = useState<PurchaseRecord[]>([])
  const [stores, setStores] = useState<Store[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [settings, setSettings] = useState<SystemSettings | null>(null)
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [search, setSearch] = useState("")
  const [month, setMonth] = useState(currentMonthLocal())
  const [storeFilter, setStoreFilter] = useState("")
  const [categoryFilter, setCategoryFilter] = useState("")
  const [bucketFilter, setBucketFilter] = useState("")
  const [limit, setLimit] = useState(60)
  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState("")
  const [recordError, setRecordError] = useState("")
  const [saveError, setSaveError] = useState("")
  const [expected, setExpected] = useState("")
  const [, setMessage] = useSystemNoticeState()
  const saving = useRef(false)
  const [items,setItems] = useState<QItem[]>([])
  const [qError,setQError] = useState("")
  const [history,setHistory] = useState<{key:string; rows:QHistory[]}>({key:"",rows:[]})
  const storeKey=entries[0].storeId
  const vendorKey=entries[0].category==="q_catalog" ? entries[0].supplierId : ""
  const recent = history.key===storeKey+"/"+vendorKey ? history.rows : []
  useEffect(()=>{
    let keep=true
    if (tab==="add") void getQItems().then(data=>{
      if(keep){setItems(data);setQError(data.length?"":"尚無啟用的 Q 碼品項")}
    }).catch(e=>{if(keep)setQError(errorMessage(e,"無法讀取 Q 碼"))})
    return ()=>{keep=false}
  },[revision,tab])
  useEffect(()=>{
    let keep=true
    if (storeKey && vendorKey && tab==="add") {
      void getQHistory(storeKey,vendorKey).then(list=>{
        if (keep) setHistory({key:storeKey+"/"+vendorKey,rows:list})
      }).catch(()=>{ if(keep) setHistory({key:"",rows:[]}) })
    }
    return ()=>{keep=false}
  },[storeKey,vendorKey,revision,tab])

  useEffect(() => {
    let mounted = true
    setLoadError("")
    void Promise.all([getStores(), getProducts(), getSettings(), getSuppliers()])
      .then(([s, p, rules, vendors]) => {
        if (!mounted) return
        setStores(s)
        setProducts(p)
        setSettings(rules)
        setSuppliers(vendors)
      })
      .catch((e) => { if (mounted) setLoadError(errorMessage(e, "無法載入進貨設定")) })
    return () => { mounted = false }
  }, [revision])

  useEffect(() => {
    if (tab !== "records") return
    let mounted = true
    setLoading(true)
    setRecordError("")
    const [y, m] = month.split("-").map(Number)
    const period = month ? { start: month + "-01", end: month + "-" + daysInMonth(y, m - 1) } : undefined
    void getPurchases(period)
      .then((list) => { if (mounted) setRecords(list) })
      .catch((e) => { if (mounted) setRecordError(errorMessage(e, "無法載入進貨紀錄")) })
      .finally(() => { if (mounted) setLoading(false) })
    return () => { mounted = false }
  }, [tab, month, revision])
  useEffect(() => { setLimit(60) }, [search, month, bucketFilter, categoryFilter, storeFilter])

  const storeName = (id: string) => stores.find((s) => s.id === id)?.name ?? id
  const categoryLabel = (id: string) =>
    settings?.purchaseCategoryDefinitions.find((c) => c.id === id)?.name ?? PURCHASE_CATEGORY_LABELS[id] ?? id
  const categories = settings?.purchaseCategoryDefinitions.map((c) => c.id) ?? []
  const qCategories = [...new Set(records.map(r=>r.qCategory).filter((v):v is string=>!!v))].sort((a,b)=>a.localeCompare(b,"zh-TW"))
  const labelFor = (r:PurchaseRecord) => r.qCategory || categoryLabel(r.category)
  const filtered = useMemo(() => {
    const q = normalizeQ(search)
    return records.filter((r) =>
      (!month || r.purchaseDate.startsWith(month)) &&
      (!storeFilter || r.storeId === storeFilter) &&
      (!categoryFilter || (r.qCode ? "q/"+r.qCategory : r.category) === categoryFilter) &&
      (!bucketFilter || (settings && (bucketFilter==="included" ? countsAsFood(r,settings) :
        bucketFilter==="operations" ? postedBucket(r,settings)==="other" && !["飲品","飲品包材"].includes(r.qKind??"") :
        postedBucket(r,settings)===bucketFilter || r.qKind===bucketFilter))) &&
      (!q || [r.supplierName,r.receiptId,r.productCode,r.productName,r.qDetail,r.qKind,r.note,storeName(r.storeId),labelFor(r)]
        .some((value) => value && normalizeQ(value).includes(q))),
    )
  }, [records, search, stores, settings, month, storeFilter, categoryFilter, bucketFilter])

  if (loadError) return (
    <Panel title="無法載入進貨設定">
      <div className="space-y-3 p-5"><div role="alert">{loadError}</div>
        <SecondaryButton onClick={() => setRevision((n) => n + 1)}>重新載入</SecondaryButton>
      </div>
    </Panel>
  )
  if (!settings) return <div className="p-6 text-zinc-400">正在載入進貨設定…</div>
  const rules = settings
  const patch = (i: number, fields: Partial<Entry>) => {
    setSaveError("")
    setEntries((prev) => prev.map((row, j) => j === i ? { ...row, ...fields } : row))
  }
  const first = entries[0]
  const legacy = !!original && !original.qCode && original.category!=="company"
  const rows = entries.map(entry=>entry.linked
    ? {...entry,category:first.category,supplierId:first.supplierId,storeId:first.storeId,purchaseDate:first.purchaseDate}
    : entry)
  const firstVendor = suppliers.find(s=>s.id===first.supplierId)
  const vendors = suppliers.filter(s=>legacy ? supplierMatches(s,first.category)
    : !original || s.categories.includes("company")===(original.category==="company"))
  const changeVendor = (id:string) => {
    if (legacy || original) { patch(0,{supplierId:id});return }
    if (entries.some(r=>r.productId||r.qCode||r.qQuery||r.note||r.quantity) &&
      !window.confirm("更換供應商會清除已輸入的明細，確定要更換？"))return
    const vendor=suppliers.find(s=>s.id===id)
    setEntries([{ ...blank(),purchaseDate:first.purchaseDate,storeId:first.storeId,supplierId:id,
      category: !vendor ? "" : vendor.categories.includes("company") ? "company" : "q_catalog" }])
    setSaveError("")
    setExpected("")
  }
  const addLine = () => {
    if (original || !firstVendor || !first.storeId || !first.category) return
    setEntries(prev=>[...prev,{...blank(),linked:true,category:first.category}])
    setSaveError("")
    requestAnimationFrame(()=>document.getElementById("purchase-q-"+rows.length)?.focus())
  }
  const lines = rows.map((row) => {
    const product = products.find((p) => p.id === row.productId)
    const units = product ? getProductPurchaseUnits(product, rules) : []
    const unit = units.find((u) => u.unitId === row.purchaseUnitId)
    const historical = original && original.category === "company" && row.category === "company" &&
      original.productId === row.productId && original.purchaseUnitId === row.purchaseUnitId
    const factor = (historical ? original?.conversionFactor : undefined) ?? unit?.factorToCostUnit ?? 0
    const price = (historical ? original?.unitCost : undefined) ?? product?.referenceCost ?? 0
    const convertedQuantity = (Number(row.quantity) || 0) * factor
    const isQ=row.category==="q_catalog"
    const item = isQ ? items.find(q=>q.code===row.qCode) : undefined
    const keep=original?.qCode && original.qCode===row.qCode
    const qKind=keep ? original?.qKind : item?.kind
    const qCategory=keep ? original?.qCategory : item?.category
    const amount=isQ ? qAmount(row.quantity,row.qPrice) : row.category==="company"
      ? Math.round(convertedQuantity*price*100)/100 : Number(row.amount)||0
    return {category:row.category,costBucket:isQ ? qBucket(qKind) : draftBucket(row.category,rules,original),
      qKind,qCategory,item,amount:row.category?Math.max(0,amount):0,product,units,unit,convertedQuantity}
  })
  const totals=costBreakdown(lines.map(({category,costBucket,amount,qKind,qCategory})=>({category,costBucket,amount,qKind,qCategory})),rules)
  const diff = Math.round(Number(expected) * 100) - Math.round(totals.purchaseTotal * 100)
  const mismatched = !!expected && (Number(expected) <= 0 || diff !== 0)
  const sameVendor = (r: Entry) => !!original && original.category === r.category &&
    (original.supplierId ?? "") === r.supplierId
  const formError = (row: Entry, i: number) => {
    if (!row.purchaseDate || !row.storeId) return "請選擇日期及門市"
    if (!row.category || (!sameVendor(row) && !firstVendor)) return "請選擇供應商"
    if (row.category==="q_catalog") {
      if (!row.qCode || !(lines[i].item || original?.qCode===row.qCode)) return "請從提示清單選擇有效的 Q 碼"
      if (!row.quantity || Number(row.quantity)<=0) return "請填寫大於零的數量"
      if (!row.qUnit?.trim()) return "請選擇單位"
      if (!row.qPrice || Number(row.qPrice)<=0) return "請填寫大於零的單價"
      if (!lines[i].amount) return "請檢查小計，數量最多四位小數，單價最多六位小數"
      return ""
    }
    if (!sameVendor(row) && !suppliers.some(s=>s.id===row.supplierId&&supplierMatches(s,row.category))) return "請確認供應商"
    if (row.category === "company") {
      if (!lines[i].product || !lines[i].unit) return "請選擇公司品項和單位"
      if (!(Number(row.quantity) > 0)) return "數量必須大於 0"
      if (!(lines[i].amount > 0)) return "請檢查單位換算和參考成本"
    } else if (!(Number(row.amount) > 0) || !/^\d+(\.\d{1,2})?$/.test(row.amount))
      return "請輸入大於零的金額，最多兩位小數"
    return ""
  }
  const clearForm = () => {
    setOriginal(undefined)
    setEntries([blank()])
    setExpected("")
    setSaveError("")
  }
  const save = async () => {
    if (saving.current || mismatched) return
    saving.current = true
    setBusy(true)
    setSaveError("")
    try {
      if (original ? !permissions.update : !permissions.create) throw new Error("沒有儲存進貨的權限")
      for (const [i, row] of rows.entries()) {
        const message = formError(row, i)
        if (message) throw new Error(`第 ${i + 1} 筆　${message}`)
      }
      const saved = original ? [await updatePurchase(original.id, first)] : await createPurchases(rows)
      clearForm()
      setMonth(first.purchaseDate.slice(0, 7))
      setSearch("")
      setCategoryFilter("")
      setStoreFilter("")
      setBucketFilter("")
      setLoading(true)
      setTab("records")
      setRevision((n) => n + 1)
      const changed = saved.some((r, i) => r.costBucket && (r.costBucket !== lines[i].costBucket || r.qKind !== lines[i].qKind))
      setMessage(changed ? "已儲存，分類設定剛更新，請核對成本歸屬" : `已儲存 ${saved.length} 筆進貨`)
    } catch (e) {
      setSaveError(errorMessage(e, "進貨儲存失敗"))
    } finally {
      saving.current = false
      setBusy(false)
    }
  }
  const edit = (r: PurchaseRecord) => {
    if (!permissions.update) return
    if (entries.some((row) => row.category || row.amount || row.note) &&
      !window.confirm("放棄未儲存的輸入並修改這筆進貨？")) return
    const product = products.find((p) => p.id === r.productId)
    const units = product ? getProductPurchaseUnits(product, rules) : []
    setOriginal(r)
    setEntries([{
      purchaseDate: r.purchaseDate, storeId: r.storeId, category: r.category,
      supplierId: r.supplierId ?? suppliers.find((s) => s.name === r.supplierName)?.id ?? "",
      productId: r.productId ?? "", amount: r.category === "company" ? "" : String(r.amount),
      quantity: r.quantity == null ? "" : String(r.quantity),
      qCode:r.qCode, qUnit:r.unit, qPrice:r.qUnitPrice==null ? "" : String(r.qUnitPrice),
      purchaseUnitId: r.purchaseUnitId ?? units.find((u) => u.label === r.unit)?.unitId ?? "",
      note: r.note,
    }])
    setExpected("")
    setSaveError("")
    setTab("add")
    document.getElementById("purchase-top")?.scrollIntoView({ block: "start" })
  }
  const remove = async (r: PurchaseRecord) => {
    if (!permissions.delete || !window.confirm(`刪除 ${r.purchaseDate} 的${labelFor(r)}進貨 ${formatMoney(r.amount, 2)}？`)) return
    try {
      await deletePurchase(r.id)
      setRevision((n) => n + 1)
      setMessage("進貨紀錄已刪除")
    } catch (error) {
      setMessage(errorMessage(error, "刪除失敗"))
    }
  }

  return (
    <div id="purchase-top" className="scroll-mt-24">
      <PageHead eyebrow="PURCHASES" title="進貨" text="" />
      <Tabs active={tab} onChange={(next) => { if (!busy) setTab(next) }}
        items={[
          ...(permissions.create || original ? [{ id: "add", label: original ? "修改紀錄" : "新增紀錄" }] : []),
          { id: "records", label: "紀錄查詢" },
        ]} />
      {tab === "add" ? (
        <Panel className="mt-5" title={original ? "修改進貨紀錄" : "新增進貨紀錄"}
          subtitle={legacy ? "舊單沿用原歸屬，只有改分類時才套用舊單分類設定。" : original ? "修改數量與單價會保留原單成本歸屬。更換品項才套用新設定。" : "選供應商後依驗收單逐筆輸入。卜蜂沿用公司品號，其餘供應商可搜尋全部啟用的 Q 碼。"}>
          <fieldset disabled={busy} className="min-w-0 space-y-4 p-3 sm:p-5">
            <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <Field label="日期">
                <input className={inputClass+" min-w-0"} type="date" value={first.purchaseDate}
                  onChange={e=>patch(0,{purchaseDate:e.target.value})} />
              </Field>
              <Field label="門市">
                <select className={inputClass} value={first.storeId} onChange={e=>patch(0,{storeId:e.target.value})}>
                  <option value="">請選擇門市</option>
                  {stores.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>
              {legacy && <Field label="原單分類">
                <select className={inputClass} value={first.category} onChange={e=>{
                  const category=e.target.value
                  patch(0,{category,supplierId:firstVendor && supplierMatches(firstVendor,category)?first.supplierId:""})
                }}>
                  {rules.purchaseCategoryDefinitions.filter(c=>c.id!=="company" && (c.active||c.id===original?.category)).map(c=>
                    <option key={c.id} value={c.id}>{c.name} · {bucketNames[draftBucket(c.id,rules,original)]}</option>)}
                </select>
              </Field>}
              <Field label="供應商">
                <select className={inputClass} value={first.supplierId} onChange={e=>changeVendor(e.target.value)}>
                  <option value="">請選擇供應商</option>
                  {sameVendor(first) && original && !vendors.some(v=>v.id===first.supplierId) && first.supplierId &&
                    <option value={first.supplierId}>{original.supplierName}（原紀錄）</option>}
                  {vendors.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>
            </div>
            {first.category==="q_catalog" && qError &&
              <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-amber-300">{qError}
                <SecondaryButton onClick={()=>setRevision(n=>n+1)}>重讀品項</SecondaryButton>
              </div>}
            {!original && firstVendor && first.storeId && <ReceiptReader supplierId={first.supplierId} supplierName={firstVendor.name} onLinked={next=>setItems(prev=>prev.map(x=>x.code===next.code?next:x))} key={first.storeId+first.supplierId+first.purchaseDate}
              company={first.category==="company"} products={products} items={items} rules={rules} recent={recent}
              apply={drafts=>{
                const keep=entries.filter(r=>r.productId||r.qCode||r.qQuery||r.quantity||r.note||r.amount)
                setEntries([...keep,...drafts.map(d=>({...blank(),...d}))].map((r,i)=>({...r,linked:i>0,
                  storeId:first.storeId,supplierId:first.supplierId,purchaseDate:first.purchaseDate,category:first.category})))
                setSaveError("")
              }}/>}
            {first.category && rows.map((row,index)=>{
              const {product,units,unit,convertedQuantity,amount,costBucket,item}=lines[index]
              const update=(fields:Partial<Entry>)=>patch(index,fields)
              return (
                <section key={index} className="rounded-lg border border-zinc-800 p-3 sm:p-4">
                  <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
                    <span className="font-medium text-white">{row.category==="company"?"卜蜂品項":legacy?"原單明細":"驗收品項"}　{index+1}</span>
                    {row.category!=="q_catalog" && <span className="text-xs text-amber-300">{bucketNames[costBucket]}</span>}
                    {rows.length>1 && <button type="button" className="ml-auto min-h-10 px-2 text-red-400"
                      onClick={()=>{
                        setEntries(prev=>prev.filter((_,i)=>i!==index).map((r,i)=>i?r:{
                          ...r,linked:false,supplierId:first.supplierId,storeId:first.storeId,purchaseDate:first.purchaseDate,category:first.category
                        }))
                        setSaveError("")
                      }}>移除</button>}
                  </div>
                  <div className="grid min-w-0 gap-4 md:grid-cols-2">
                    {row.category==="q_catalog" ? (
                      <QPurchaseFields index={index} items={items.map(x=>({...x,aliases:[x.aliases,x.supplier_names?.[first.supplierId]].filter(Boolean).join("、")}))} row={row} item={item} original={original}
                        recent={recent} units={rules.unitDefinitions.filter(u=>u.active).map(u=>u.name)}
                        update={update} onNext={original?undefined:addLine}/>
                    ) : row.category==="company" ? (
                      <>
                        <Field label="公司品項" wide>
                          <select
                            className={inputClass}
                            value={row.productId}
                            onChange={(e) => {
                              const nextProduct = products.find(
                                (item) => item.id === e.target.value,
                              )
                              update({
                                productId: e.target.value,
                                purchaseUnitId:
                                  nextProduct && settings
                                    ? defaultProductPurchaseUnitId(nextProduct, settings)
                                    : "",
                                quantity: "",
                              })
                            }}
                          >
                            <option value="">請選擇品項</option>
                            {products.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.code}｜{item.name}｜{item.packagingSpec || "未填規格"}
                              </option>
                            ))}
                          </select>
                        </Field>
                        <Field label="數量">
                          <input
                            className={inputClass}
                            type="number"
                            min="0"
                            step="0.001"
                            value={row.quantity}
                            onChange={(e) => update({ quantity: e.target.value })}
                            placeholder="0"
                          />
                        </Field>
                        <Field label="單位">
                          <div className="flex min-h-11 flex-wrap items-center gap-2">
                            {units.length ? (
                              units.map((item) => (
                                <button
                                  key={item.unitId}
                                  type="button"
                                  onClick={() => update({ purchaseUnitId: item.unitId })}
                                  className={`h-10 rounded-md border px-4 text-sm ${row.purchaseUnitId === item.unitId ? "filter-active border-white text-white" : "border-zinc-700 text-zinc-300"}`}
                                >
                                  {item.label}
                                </button>
                              ))
                            ) : (
                              <span className="text-sm text-zinc-500">請先選擇品項</span>
                            )}
                          </div>
                        </Field>
                        <div className="md:col-span-2 grid gap-3 sm:grid-cols-2">
                          <div className="rounded-md border border-zinc-800 p-4">
                            <div className="text-[11px] text-zinc-500">換算後</div>
                            <div className="mt-1 text-lg text-white">
                              {product && unit && Number(row.quantity) > 0
                                ? `${qty(convertedQuantity)} ${product.unit}`
                                : "—"}
                            </div>
                          </div>
                          <div className="rounded-md border border-zinc-800 p-4">
                            <div className="text-[11px] text-zinc-500">本筆進貨金額</div>
                            <div className="mt-1 text-lg font-semibold text-white">
                              {formatMoney(amount, 2)}
                            </div>
                          </div>
                        </div>
                      </>
                    ) : (
                      <Field label="本分類金額" wide={!row.linked}>
                        <input
                          className={`${inputClass} text-xl font-semibold`}
                          type="number"
                          min="0" step="0.01" inputMode="decimal"
                          value={row.amount}
                          onChange={(e) => update({ amount: e.target.value })}
                          placeholder="0"
                        />
                      </Field>
                    )}
                    <Field label="備註" wide>
                      <input className={inputClass} value={row.note} placeholder={["Q30099","Q60099"].includes(row.qCode??"")?"請註明實際品名及規格":"選填"}
                        onChange={e=>update({note:e.target.value})} />
                    </Field>
                  </div>
                </section>
              )
            })}
            {!original && first.category && (
              <PrimaryButton disabled={!firstVendor||!first.storeId} onClick={addLine}>
                <Plus size={16}/>同單新增品項
              </PrimaryButton>
            )}
            {first.category && <CostTotals totals={totals} />}
            {!original && first.category && (
              <div className="flex flex-wrap items-end gap-3">
                <Field label="核對總額（選填）">
                  <input type="number" inputMode="decimal" min="0" step="0.01" value={expected}
                    className={inputClass} placeholder="輸入本批單據總額" onChange={(e) => setExpected(e.target.value)} />
                </Field>
                {expected && (
                  <span aria-live="polite" className={`pb-3 text-sm ${mismatched ? "text-red-300" : "text-green-400"}`}>
                    {mismatched ? (diff > 0 ? "尚差 " : "超出 ") + formatMoney(Math.abs(diff) / 100, 2) : "金額相符"}
                  </span>
                )}
              </div>
            )}
            {saveError && <div role="alert" className="text-sm text-red-300">{saveError}</div>}
            <div className="flex flex-wrap justify-end gap-3">
              {original && <SecondaryButton onClick={() => { clearForm(); setTab("records") }}><X size={16} />取消</SecondaryButton>}
              <PrimaryButton disabled={busy || mismatched || !first.category || (first.category==="q_catalog" && !!qError)}
                onClick={() => void save()}>
                <Save size={16} />{busy ? "儲存中…" : original ? "儲存修改" : `儲存 ${rows.length} 筆`}
              </PrimaryButton>
            </div>
          </fieldset>
        </Panel>
      ) : (
        <Panel className="mt-5">
          <div className="grid min-w-0 gap-3 border-b border-zinc-800 p-5 lg:grid-cols-[1fr_170px_170px_150px]">
            <div className="relative">
              <Search
                size={16}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500"
              />
              <input
                className={`${inputClass} pl-11`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜尋 Q 碼、品名、細項或供應商"
              />
            </div>
            <input
              className={inputClass}
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
            <select
              className={inputClass}
              value={storeFilter}
              onChange={(e) => setStoreFilter(e.target.value)}
            >
              <option value="">所有門市</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              className={inputClass}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="">所有分類</option>
              {qCategories.map(c=><option key={c} value={"q/"+c}>Q 碼 · {c}</option>)}
              {categories.map((c) => (
                <option key={c} value={c}>
                  {categoryLabel(c)}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-3 px-4 py-4 sm:px-5">
            <div className="flex flex-wrap items-center gap-2">
              {([["","全部"],["included","便當成本"],["food","純食材"],["packaging","包材"],["飲品","飲品"],["飲品包材","飲品包材"],["operations","營運及其他"]] as const).map(([key, name]) => (
                <button key={key} type="button" aria-pressed={bucketFilter === key}
                  onClick={() => setBucketFilter(key)}
                  className={`min-h-10 rounded-md border px-3 text-sm ${bucketFilter === key ? "border-zinc-300 text-white" : "border-zinc-800 text-zinc-400"}`}>{name}</button>
              ))}
              {!loading && !recordError && <span className="ml-auto text-sm text-zinc-400">篩選結果 {filtered.length} 筆</span>}
            </div>
            {!loading && !recordError && <CostTotals totals={costBreakdown(filtered, rules)} />}
          </div>
          {recordError ? (
            <div role="alert" className="space-x-3 p-5 text-sm text-red-300">{recordError}
              <SecondaryButton onClick={() => setRevision((n) => n + 1)}>再試一次</SecondaryButton>
            </div>
          ) : loading ? <div className="p-6 text-zinc-400">正在讀取進貨紀錄…</div> : (
          <>
          {filtered.length > 0 && (
            <ul className="divide-y divide-zinc-800 border-t border-zinc-800 sm:hidden">
              {filtered.slice(0, limit).map((r) => (
                <li key={r.id} className="space-y-2 px-4 py-3">
                  <div className="flex flex-wrap justify-between gap-1 text-xs text-zinc-400">
                    <span>{r.purchaseDate} · {storeName(r.storeId)}</span>
                    <span>{purchaseLabel(r,rules)}</span>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-white">
                    <span className="break-words text-sm">{labelFor(r)}{r.qDetail && " / "+r.qDetail} · {r.supplierName}</span>
                    <span className="font-medium tabular-nums">{formatMoney(r.amount, 2)}</span>
                  </div>
                  {r.productName && (
                    <p className="break-words text-sm text-zinc-300">
                      {r.qCode} {r.productName}　{r.quantity}{r.unit}{r.qUnitPrice!=null && " × "+r.qUnitPrice+" 元"}
                      {r.convertedQuantity != null && `（換算 ${qty(r.convertedQuantity)}${r.costUnit ?? products.find((p) => p.id === r.productId)?.unit ?? ""}）`}
                    </p>
                  )}
                  {r.note && <p className="whitespace-pre-wrap break-words text-xs leading-5 text-zinc-400">{r.note}</p>}
                  {(permissions.update || permissions.delete) && (
                    <div className="flex justify-end gap-2">
                      {permissions.update && <button type="button" className="min-h-11 px-3 text-sm text-zinc-200" onClick={() => edit(r)}>修改</button>}
                      {permissions.delete && <button type="button" className="min-h-11 px-3 text-sm text-red-400" onClick={() => void remove(r)}>刪除</button>}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <div className={filtered.length ? "hidden overflow-x-auto sm:block" : ""}>
            {filtered.length === 0 ? (
              <EmptyState text="目前沒有進貨紀錄" />
            ) : (
              <table className="w-full min-w-[1180px] table-fixed text-sm">
                <thead className="bg-[#050505] text-left text-xs text-zinc-500">
                  <tr>
                    <th className="w-28 px-4 py-4">日期</th>
                    <th className="w-32 px-4 py-4">門市</th>
                    <th className="w-44 px-4 py-4">分類</th>
                    <th className="w-72 px-4 py-4">品項 / 供應商</th>
                    <th className="px-5 py-4 text-right">進貨數量</th>
                    <th className="px-5 py-4 text-right">換算後</th>
                    <th className="px-5 py-4 text-right">金額</th>
                    <th className="px-5 py-4">備註</th>
                    <th className="px-5 py-4 text-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.slice(0, limit).map((r) => (
                    <tr key={r.id} className="border-t border-zinc-800 hover:bg-white/[0.02]">
                      <td className="whitespace-nowrap px-4 py-4 text-zinc-300">
                        {r.purchaseDate}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-zinc-200">
                        {storeName(r.storeId)}
                      </td>
                      <td className="break-words px-4 py-4">
                        <span className="inline-flex items-center gap-2 text-zinc-300">
                          <PackagePlus size={14} className="text-white" />
                          {labelFor(r)}
                        </span>
                        <div className="mt-1 text-xs text-zinc-400">{purchaseLabel(r,rules)}{r.qDetail && " · "+r.qDetail}</div>
                      </td>
                      <td className="break-words px-4 py-4 text-zinc-200">
                        {r.productName ? (
                          <>
                            <div>
                              {r.productCode}｜{r.productName}
                            </div>
                            <div className="mt-1 text-xs text-zinc-400">{r.supplierName}{r.qUnitPrice!=null && " · 單價 "+r.qUnitPrice+" 元"}</div>
                          </>
                        ) : (
                          r.supplierName
                        )}
                      </td>
                      <td className="px-5 py-4 text-right text-zinc-300">
                        {r.quantity == null ? "—" : `${qty(r.quantity)} ${r.unit ?? ""}`}
                      </td>
                      <td className="px-5 py-4 text-right text-zinc-300">
                        {r.convertedQuantity == null
                          ? "—"
                          : `${qty(r.convertedQuantity)} ${r.costUnit ?? ""}`}
                      </td>
                      <td className="px-5 py-4 text-right font-medium text-white">
                        {formatMoney(r.amount, 2)}
                      </td>
                      <td className="px-5 py-4 text-zinc-500">{r.note || "—"}</td>
                      <td className="px-5 py-4 text-right">
                        {permissions.update && (
                          <button
                            onClick={() => edit(r)}
                            className="mr-1 rounded-lg p-2 text-zinc-500 hover:bg-zinc-800 hover:text-white"
                          >
                            <Edit3 size={15} />
                          </button>
                        )}
                        {permissions.delete && (
                          <button
                            onClick={() => remove(r)}
                            className="rounded-lg p-2 text-zinc-500 hover:bg-red-500/10 hover:text-red-400"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {filtered.length > limit && (
            <div className="flex justify-center p-4">
              <SecondaryButton onClick={() => setLimit((n) => n + 60)}>顯示更多（已顯示 {limit} / {filtered.length} 筆）</SecondaryButton>
            </div>
          )}
          </>
          )}
        </Panel>
      )}
    </div>
  )
}
