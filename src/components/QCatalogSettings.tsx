import { useEffect, useMemo, useState } from "react"
import { getQItems, saveQItem } from "../data/qCatalog"
import { exportQWorkbook } from "../lib/qItemWorkbook"
import { errorMessage } from "../lib/errors"
import { metricUnit, normalizeQ, qKinds, qSearch, qUnits, type QConversion, type QItem } from "../lib/qCatalog"
import type { Supplier, QKind } from "../types/domain"
import { Field, Panel, PrimaryButton, SecondaryButton, inputClass } from "./ui"

const empty: QItem = {
  code:"", name:"",aliases:"",kind:"食材",category:"",detail:"",default_unit:"",is_active:true,conversions:[],
}
const included = (kind:QKind) => kind==="食材" || kind==="餐點包材"
function prepare(item:QItem):QItem {
  const code=item.code.trim().toUpperCase().replace(/^(\d{5})$/,"Q$1")
  if(!/^Q\d{5}$/.test(code)) throw new Error("請輸入 Q 加五位數字")
  if(!item.name.trim() || !item.category.trim() || !item.detail.trim() || !qKinds.includes(item.kind))
    throw new Error("請填寫品名、成本歸屬、報表分類及細項")
  const seen=new Set<string>()
  const conversions=item.conversions.map(r=>{
    const unit=r.unit.trim(), baseUnit=r.baseUnit.trim(), factor=Number(r.factor)
    const key=r.supplierId+"/"+unit
    if(!unit || !baseUnit || unit===baseUnit || unit.length>20 || baseUnit.length>20 ||
      !(factor>0 && factor<100000000) || Number(factor.toFixed(6))!==factor)
      throw new Error("請確認換算單位、目標單位及倍數。倍數須大於 0，最多六位小數")
    if(metricUnit(unit)) throw new Error("重量與容量已自動換算，請使用箱、包等包裝單位")
    if(seen.has(key)) throw new Error("同一供應商與單位僅需設定一次")
    seen.add(key)
    return {...r,unit,baseUnit,factor}
  })
  return {...item,code,conversions,name:item.name.trim(),aliases:item.aliases.trim(),category:item.category.trim(),
    detail:item.detail.trim(), default_unit:item.default_unit.trim()}
}

export default function QCatalogSettings({suppliers,editable,units,canExport}:{
  suppliers:Supplier[];editable:boolean;units:string[];canExport:boolean
}) {
  const [items,setItems]=useState<QItem[]>([])
  const [vendor,setVendor]=useState("")
  const [query,setQuery]=useState("")
  const [scope,setScope]=useState("")
  const [category,setCategory]=useState("")
  const [limit,setLimit]=useState(15)
  const [draft,setDraft]=useState<QItem|null>(null)
  const [busy,setBusy]=useState(false)
  const [reload,setReload]=useState(0)
  const [error,setError]=useState("")
  const [notice,setNotice]=useState("")
  const [loaded,setLoaded]=useState(false)
  useEffect(()=>{
    let mounted=true
    void getQItems(true).then(list=>{
      if(mounted){setItems(list);setError("");setLoaded(true)}
    }).catch(e=>{if(mounted)setError(errorMessage(e,"無法讀取 Q 碼清單"))})
    return ()=>{mounted=false}
  },[reload])
  const active=items.filter(r=>r.is_active)
  const hit=useMemo(()=>{
    const list=items.filter(i=>(!scope || (scope==="off" ? !i.is_active : scope==="active" ? i.is_active :
      scope==="included"? i.is_active&&included(i.kind) : i.kind===scope && i.is_active))
      && (!category || i.category===category))
    const term=normalizeQ(query)
    const matches=qSearch(list,query)
    if(!term)return matches
    const known=new Set(matches.map(i=>i.code))
    return [...matches,...list.filter(i=>!known.has(i.code) && normalizeQ(i.category+i.detail).includes(term))]
  },[items,query,scope,category])
  const categories=[...new Set(active.map(r=>r.category))].sort((a,b)=>a.localeCompare(b,"zh-TW"))
  const unitList=[...new Set([...units,...qUnits,...items.map(r=>r.default_unit).filter(Boolean)])]
  const change=(fields:Partial<QItem>)=>{setDraft(cur=>cur?{...cur,...fields}:cur);setError("")}
  const changeUnit=(i:number,fields:Partial<QConversion>)=>{
    if(draft)change({conversions:draft.conversions.map((row,j)=>i===j?{...row,...fields}:row)})
  }
  const edit=(row:QItem|null)=>{
    setDraft(row)
    setNotice("")
    setError("")
    requestAnimationFrame(()=>document.getElementById("q-list-editor")?.scrollIntoView({block:"start"}))
  }
  const save=async()=>{
    if(!draft||busy||!editable)return
    setBusy(true)
    setError("")
    try{
      const saved=await saveQItem(prepare(draft))
      setItems(prev=>[...prev.filter(item=>item.code!==saved.code),saved])
      setDraft(null)
      setQuery(saved.code);setScope("");setCategory("")
      setNotice(saved.code+" 已儲存。已入帳的進貨維持當時設定。")
    }catch(e){setError(errorMessage(e,"儲存失敗"))}
    finally{setBusy(false)}
  }
  return <Panel className="min-w-0 xl:col-span-2" title="Q 碼品項管理"
    subtitle="餐點包材與食材一起計入便當成本。飲品、飲品包材及營運用品另列。卜蜂產品請到品項設定維護。">
    <div className="space-y-4 p-4 sm:p-5">
      {loaded && <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-zinc-300">
        <span>可用 {active.length} 碼</span>
        <span className="text-emerald-300">納入便當成本 {active.filter(r=>included(r.kind)).length} 碼</span>
        <span>停用 {items.filter(r=>!r.is_active&&r.name).length} 碼</span>
        <span>空白保留 {items.filter(r=>!r.name).length} 碼</span>
        {canExport && !draft && <SecondaryButton className="ml-auto" disabled={busy || !items.length} onClick={async()=>{
          setBusy(true)
          setError("")
          try { await exportQWorkbook(items,suppliers) }
          catch(e){setError(errorMessage(e,"無法匯出品項"))}
          finally{setBusy(false)}
        }}>{busy ? "匯出中…" : "匯出全部 Q 碼 Excel"}</SecondaryButton>}
      </div>}
      {notice && <p role="status" className="text-sm text-emerald-300">{notice}</p>}
      <div id="q-list-editor" className="scroll-mt-28">
        {draft ? <fieldset className="min-w-0 space-y-4" disabled={busy}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Q 碼"><input className={inputClass} placeholder="Q00000" value={draft.code} disabled={!!draft.updated_at}
              onChange={e=>change({code:e.target.value.normalize("NFKC").toUpperCase()})}/></Field>
            <Field label="驗收品名"><input className={inputClass} value={draft.name} onChange={e=>change({name:e.target.value})}/></Field>
            <Field label="別名與關鍵字"><input className={inputClass} value={draft.aliases} onChange={e=>change({aliases:e.target.value})}/></Field>
            <Field label="供應商專用別名／品號">
              <select className={inputClass} value={vendor} onChange={e=>setVendor(e.target.value)}>
                <option value="">選擇供應商</option>
                {suppliers.filter(s=>!s.categories.includes("company")).map(s=><option key={s.id} value={s.id}>{s.name}{draft.supplier_names?.[s.id]?"（已設定）":""}</option>)}
              </select>
              {vendor&&<input className={inputClass} placeholder="填單據品名，多筆用、分隔" value={draft.supplier_names?.[vendor]??""} onChange={e=>change({supplier_names:{...draft.supplier_names,[vendor]:e.target.value}})}/>}
            </Field>
            <Field label="常用單位"><input className={inputClass} list="q-units" maxLength={20} value={draft.default_unit}
              placeholder="由店長選擇" onChange={e=>change({default_unit:e.target.value})}/></Field>
            <Field label="成本歸屬">
              <select className={inputClass} value={draft.kind} onChange={e=>change({kind:e.target.value as QKind})}>
                {!qKinds.includes(draft.kind) && <option value={draft.kind}>請選擇歸屬</option>}
                {qKinds.map(k=><option key={k} value={k}>{k} · {included(k)?"納入":"另列"}</option>)}
              </select>
            </Field>
            <Field label="報表分類"><input className={inputClass} list="q-categories" value={draft.category}
              onChange={e=>change({category:e.target.value})}/></Field>
            <Field label="分類細項"><input className={inputClass} list="q-details" value={draft.detail}
              onChange={e=>change({detail:e.target.value})}/></Field>
            <label className="flex min-h-11 items-center gap-2 self-end text-sm text-zinc-200">
              <input type="checkbox" checked={draft.is_active} onChange={e=>change({is_active:e.target.checked})}/>允許新增進貨
            </label>
          </div>
          <datalist id="q-units">{unitList.map(u=><option value={u} key={u}/>)}</datalist>
          <datalist id="q-categories">{categories.map(c=><option value={c} key={c}/>)}</datalist>
          <datalist id="q-details">{[...new Set(active.filter(i=>i.category===draft.category).map(i=>i.detail))].map(s=><option value={s} key={s}/>)}</datalist>
          <div className="space-y-2 rounded-md border border-zinc-800 p-3">
            <div className="text-sm font-medium text-white">包裝換算</div>
            <p className="text-xs leading-5 text-zinc-400">指定供應商的規格優先。每箱 12 公斤就填「箱、12、公斤」。台斤和公克自動換成公斤，毫升自動換成公升。未設定規格仍可按原單位計價。</p>
            {draft.conversions.map((u,i)=><div key={i} className="grid grid-cols-2 items-end gap-2 lg:grid-cols-5">
              <Field label="供應商">
                <select className={inputClass} value={u.supplierId} onChange={e=>changeUnit(i,{supplierId:e.target.value})}>
                  <option value="">全部供應商</option>
                  {u.supplierId && !suppliers.some(s=>s.id===u.supplierId) && <option value={u.supplierId}>原供應商（已移除）</option>}
                  {suppliers.filter(s=>!s.categories.includes("company")&&!s.id.startsWith("supplier_")).map(s=>
                    <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>
              <Field label="每 1 單位"><input className={inputClass} value={u.unit} list="q-units" onChange={e=>changeUnit(i,{unit:e.target.value})}/></Field>
              <Field label="換算數量"><input className={inputClass} type="number" step="0.000001" inputMode="decimal"
                value={u.factor||""} onChange={e=>changeUnit(i,{factor:Number(e.target.value)})}/></Field>
              <Field label="換算單位"><input className={inputClass} list="q-units" value={u.baseUnit} onChange={e=>changeUnit(i,{baseUnit:e.target.value})}/></Field>
              <SecondaryButton onClick={()=>change({conversions:draft.conversions.filter((_,j)=>i!==j)})}>移除換算</SecondaryButton>
            </div>)}
            <SecondaryButton onClick={()=>change({conversions:[...draft.conversions,{supplierId:"",unit:"箱",baseUnit:"公斤",factor:0}]})}>＋ 新增換算</SecondaryButton>
          </div>
          {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <SecondaryButton onClick={()=>edit(null)}>取消</SecondaryButton>
            <PrimaryButton onClick={()=>void save()}>{busy?"儲存中…":"儲存此 Q 碼"}</PrimaryButton>
          </div>
        </fieldset> : <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <input className={inputClass} type="search" placeholder="代碼、品名、別名或細項" aria-label="搜尋 Q 碼" value={query}
              onChange={e=>{setQuery(e.target.value);setLimit(15)}}/>
            <select className={inputClass} aria-label="成本歸屬" value={scope} onChange={e=>{setScope(e.target.value);setLimit(15)}}>
              <option value="">全部狀態</option>
              <option value="active">全部可用</option>
              <option value="included">納入便當成本</option>
              {qKinds.map(k=><option key={k} value={k}>{k}</option>)}
              <option value="off">停用與空白碼</option>
            </select>
            <select className={inputClass} value={category} aria-label="報表分類" onChange={e=>{setCategory(e.target.value);setLimit(15)}}>
              <option value="">所有報表分類</option>
              {categories.map(c=><option key={c}>{c}</option>)}
            </select>
            {editable&&<PrimaryButton disabled={!loaded} onClick={()=>edit({...empty})}>＋ 新增 Q 碼</PrimaryButton>}
          </div>
          {error ? <p role="alert" className="text-sm text-red-300">{error} <SecondaryButton onClick={()=>setReload(n=>n+1)}>重新整理</SecondaryButton></p> :
          <div className="text-xs text-zinc-400">{loaded?"符合 "+hit.length+" 碼":"正在載入品項…"}</div>}
          <div className="divide-y divide-zinc-800">
            {hit.slice(0,limit).map(r=><div key={r.code} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-3 text-sm md:grid-cols-[1fr_1fr_8rem_auto]">
              <div className="min-w-0 break-words"><span className="mr-2 font-mono text-amber-300">{r.code}</span>{r.name||"空白保留"}</div>
              <div className="col-start-1 row-start-2 text-xs text-zinc-400 md:col-auto md:row-auto">{[r.category,r.detail,r.default_unit].filter(Boolean).join(" / ")}</div>
              <div className={r.is_active&&included(r.kind)?"text-emerald-300":"text-zinc-300"}>{r.is_active?r.kind:r.name?"停用":"未建檔"}</div>
              {editable&&<SecondaryButton aria-label={"編輯 "+r.code} onClick={()=>edit({...r})}>{r.name?"修改":"建檔"}</SecondaryButton>}
            </div>)}
          </div>
          {hit.length>limit && <SecondaryButton onClick={()=>setLimit(n=>n+30)}>再顯示 30 筆</SecondaryButton>}
        </div>}
      </div>
    </div>
  </Panel>
}
