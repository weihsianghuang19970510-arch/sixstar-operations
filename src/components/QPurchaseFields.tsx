import { useMemo, useRef, useState } from "react"
import type { PurchaseForm } from "../data/purchases"
import { normalizeQ, qAmount, qConversion, qSearch, qUnits, type QHistory, type QItem } from "../lib/qCatalog"
import { formatMoney, type PurchaseRecord } from "../types/domain"
import { Field, inputClass } from "./ui"

type Props = {
  index: number
  items: QItem[]
  row: PurchaseForm
  item?: QItem
  original?: PurchaseRecord
  recent: QHistory[]
  units: string[]
  update: (patch: Partial<PurchaseForm>) => void
  onNext?: () => void
}
export default function QPurchaseFields({ index,items,row,item,original,recent,units,update,onNext }:Props) {
  const [open,setOpen] = useState(false)
  const [cursor,setCursor] = useState(-1)
  const qtyRef = useRef<HTMLInputElement>(null)
  const fieldId = "purchase-q-" + index
  const query = row.qQuery ?? ""
  const results = useMemo(() => open ? qSearch(items,query,recent).slice(0,12) : [],[open,items,query,recent])
  const prior = original?.qCode && original.qCode===row.qCode ? original : undefined
  const selectedName = prior?.productName ?? item?.name
  const kind = prior?.qKind ?? item?.kind
  const currentUnit = row.qUnit || ""
  const old = recent.find(r=>r.q_code===row.qCode && r.unit_name_snapshot===currentUnit)
  const amount = qAmount(row.quantity,row.qPrice)
  const usePrior = prior && prior.supplierId===row.supplierId && prior.unit===currentUnit
  const conversion = usePrior
    ? (prior?.conversionFactor && prior.costUnit ? {factor:prior.conversionFactor,baseUnit:prior.costUnit} : undefined)
    : qConversion(item,currentUnit,row.supplierId)
  const baseQuantity = conversion ? Number((Number(row.quantity)*conversion.factor).toFixed(6)) : 0
  const allUnits = [...new Set([currentUnit,item?.default_unit,
    ...(item?.conversions??[]).filter(r=>!r.supplierId || r.supplierId===row.supplierId).map(r=>r.unit),
    ...units,...qUnits].filter(Boolean))]
  const pick = (next:QItem, focus=true) => {
    if (next.code!==row.qCode) {
      const previous = recent.find(r=>r.q_code===next.code &&
        (next.default_unit!=="公斤" || r.unit_name_snapshot==="公斤"))
      const same = original?.qCode===next.code
      update({
        qCode:next.code,qQuery:"",
        qUnit:same ? original?.unit : previous?.unit_name_snapshot || next.default_unit,
        qPrice:same ? String(original?.qUnitPrice??"") : previous ? String(previous.q_unit_price) : "",
        quantity:same ? String(original?.quantity??"") : "",
      })
    }
    setOpen(false)
    setCursor(-1)
    if (focus) requestAnimationFrame(()=>qtyRef.current?.focus())
  }
  const close = () => {
    const typed=normalizeQ(query).replace(/^q/,"")
    if (!row.qCode && /^\d{5}$/.test(typed)) {
      const match=items.find(x=>x.code==="Q"+typed)
      if (match) pick(match,false)
    }
    setOpen(false)
  }
  const changeUnit = (unit:string) => {
    const previous=recent.find(r=>r.q_code===row.qCode && r.unit_name_snapshot===unit)
    update({qUnit:unit,qPrice:prior?.unit===unit ? String(prior.qUnitPrice??"") : previous ? String(previous.q_unit_price) : ""})
  }
  return <div className="min-w-0 space-y-3 md:col-span-2">
    <div className="relative" onBlur={e=>{if (!e.currentTarget.contains(e.relatedTarget)) close()}}>
      <label htmlFor={fieldId} className="mb-2 block text-xs font-medium text-zinc-300">Q 碼或品名</label>
      <input id={fieldId} role="combobox" aria-expanded={open} aria-controls={fieldId+"-list"}
        aria-autocomplete="list" aria-activedescendant={open && cursor>=0 ? fieldId+"-"+cursor : undefined}
        className={inputClass+" text-base"} autoComplete="off" placeholder="輸入 Q 碼、數字或關鍵字"
        value={row.qCode ? row.qCode+"　"+(selectedName??"") : query}
        onFocus={e=>{e.currentTarget.select();setCursor(-1);setOpen(!row.qCode)}}
        onChange={e=>{setOpen(true);setCursor(-1);update({qQuery:e.target.value,qCode:"",qUnit:"",qPrice:"",quantity:""})}}
        onKeyDown={e=>{
          if (e.nativeEvent.isComposing) return
          if (e.key==="Escape") {setOpen(false);return}
          if (e.key==="ArrowDown" || e.key==="ArrowUp") {
            e.preventDefault()
            if (row.qCode) return
            setOpen(true)
            const i=Math.max(0,Math.min(results.length-1,cursor+(e.key==="ArrowDown"?1:-1)))
            setCursor(i)
            requestAnimationFrame(()=>document.getElementById(fieldId+"-"+i)?.scrollIntoView({block:"nearest"}))
          }
          if (e.key==="Enter") {
            e.preventDefault()
            if (row.qCode) {qtyRef.current?.focus();return}
            const target=results[cursor]??(results.length===1 || /^q?\d{5}$/.test(normalizeQ(query)) ? results[0] : undefined)
            if (target) pick(target)
            else {setCursor(-1);setOpen(true)}
          }
        }} />
      {open && <div id={fieldId+"-list"} role="listbox" aria-label="搜尋結果" className="mt-1 max-h-64 overflow-y-auto rounded-lg border border-zinc-700 bg-zinc-950">
        {!results.length && <div className="p-4 text-sm text-amber-300">找不到可用的品項，請確認代碼或請管理員建檔。</div>}
        {results.map((hit,i)=><button type="button" role="option" id={fieldId+"-"+i} key={hit.code}
          aria-selected={cursor===i} onMouseDown={e=>e.preventDefault()} onClick={()=>pick(hit)}
          className={"block w-full border-b border-zinc-800 px-3 py-3 text-left text-sm hover:bg-zinc-800 "+(cursor===i?"bg-zinc-800":"")}>
          <span className="mr-3 font-mono text-amber-300">{hit.code}</span>
          <span className="text-white">{hit.name}</span>
          <span className="mt-1 block text-xs text-zinc-400">{hit.kind} · {hit.category} / {hit.detail}
            {hit.aliases && " · "+hit.aliases}
            {recent.some(r=>r.q_code===hit.code) && " · 近期進貨"}
          </span>
        </button>)}
      </div>}
    </div>
    {kind && <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
      <span className={"rounded px-2 py-1 "+(["食材","餐點包材"].includes(kind)?"bg-emerald-400/10 text-emerald-300":"bg-zinc-800 text-zinc-200")}>
        {kind} · {["食材","餐點包材"].includes(kind)?"計入便當成本":"另列"}
      </span>
      {prior?.qCategory??item?.category} / {prior?.qDetail??item?.detail}
      {prior && <span>沿用原單</span>}
    </div>}
    <div className="grid min-w-0 grid-cols-2 gap-3 md:grid-cols-4">
      <Field label="數量">
        <input required ref={qtyRef} type="number" min="0.0001" step="0.0001" inputMode="decimal" className={inputClass}
          disabled={!row.qCode} value={row.quantity} placeholder="0" onChange={e=>update({quantity:e.target.value})}/>
      </Field>
      <Field label="單位">
        <select required className={inputClass} disabled={!row.qCode} value={currentUnit} onChange={e=>changeUnit(e.target.value)}>
          <option value="">請選擇</option>
          {allUnits.map(u=><option key={u} value={u}>{u}</option>)}
        </select>
      </Field>
      <Field label="單價（元）">
        <input required type="number" min="0.000001" step="0.000001" inputMode="decimal" className={inputClass}
          value={row.qPrice??""} disabled={!row.qCode||!currentUnit} placeholder="0.00"
          onKeyDown={e=>{if(e.key==="Enter" && amount>0 && onNext){e.preventDefault();onNext()}}}
          onChange={e=>update({qPrice:e.target.value})}/>
      </Field>
      <div className="min-w-0">
        <span className="mb-2 block text-xs text-zinc-400">小計</span>
        <div className="flex min-h-11 items-center break-all text-lg font-semibold tabular-nums text-white">
          {amount>0 ? formatMoney(amount,2) : "—"}
        </div>
      </div>
    </div>
    {row.qCode && <div className="flex flex-wrap justify-between gap-1 text-xs leading-5 text-zinc-400">
      <span>{conversion ? (baseQuantity>0 ? "換算 "+baseQuantity+" "+conversion.baseUnit+(amount>0?" · 每"+conversion.baseUnit+" "+formatMoney(amount/baseQuantity,2):"") : "每"+currentUnit+"為 "+conversion.factor+" "+conversion.baseUnit)
        : currentUnit ? "按"+currentUnit+"計價，未設定其他單位換算" : "請選擇計價單位"}</span>
      {old && <span className={Number(row.qPrice)>Number(old.q_unit_price)?"text-amber-300":""}>
        上次 {old.purchase_date}　{old.q_unit_price} 元／{currentUnit}
        {Number(row.qPrice)>Number(old.q_unit_price) && " ↑ "+((Number(row.qPrice)/Number(old.q_unit_price)-1)*100).toFixed(1)+"%"}
      </span>}
    </div>}
  </div>
}
