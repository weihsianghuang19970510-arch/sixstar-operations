import {useModulePermissions} from "../context/PermissionContext"
import {saveQItem} from "../data/qCatalog"
import {words,labelKey} from "../lib/receiptMatch"
import {yellowSheet,quantityHint,rankItems,isReceiptNote,readLine,receiptLines,review,type ReadLine} from "../lib/receiptMatch"
import {useState, useRef, useEffect} from "react"
import {qSearch,qUnits,type QItem,type QHistory} from "../lib/qCatalog"
import type {Product,SystemSettings} from "../types/domain"
import {getProductPurchaseUnits} from "../data/settings"
import {inputClass} from "./ui"

const mobileOCR=/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1)
async function phonePreview(file:File){
 const original=URL.createObjectURL(file)
 const image=new Image(),canvas=document.createElement("canvas")
 try{
   image.src=original
   await image.decode()
   const ratio=Math.min(1,1536/Math.max(image.naturalWidth,image.naturalHeight))
   if(ratio===1)return URL.createObjectURL(file)
   canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio))
   canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio))
   const ctx=canvas.getContext("2d")
   if(!ctx)throw Error("記憶體不足")
   ctx.drawImage(image,0,0,canvas.width,canvas.height)
   image.removeAttribute("src")
   const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/jpeg",.94))
   if(!blob)throw Error("縮圖失敗")
   return URL.createObjectURL(blob)
 }finally{canvas.width=canvas.height=1;image.removeAttribute("src");URL.revokeObjectURL(original)}
}
function Picker({options,pick,kind}:{options:{code:string;name:string;keywords?:string}[];pick:(code:string)=>void;kind:string}){
 const [term,setTerm]=useState("")
 const [open,toggle]=useState(false)
 const list=open?options.filter(x=>labelKey(x.code+x.name+(x.keywords||"")).includes(labelKey(term))):[]
 return <details className="my-1" onToggle={e=>toggle(e.currentTarget.open)}><summary className="cursor-pointer py-2 text-emerald-300">搜尋／更換 {kind} 碼品項</summary>
 <input type="search" className={inputClass+" text-base"} placeholder="輸入品名、別名或編號" value={term} onChange={e=>setTerm(e.target.value)}/>
 <div className="max-h-48 overflow-y-auto">{list.slice(0,40).map(x=><button type="button" className="block w-full text-left border-b border-zinc-700 py-3" key={x.code} onClick={e=>{e.currentTarget.closest("details")?.removeAttribute("open");setTerm("");pick(x.code)}}>{x.code} · {x.name}</button>)}
 {!list.length?"查無品項，請換個關鍵字":list.length>40?"請輸入更多字縮小範圍":""}</div></details>
}
function byName(line:string,products:Product[]){
 const key=labelKey(line)
 const hits=products.filter(p=>[p.name,...words(p.receiptKeywords)].some(w=>w.length>=2&&!/^\d+$/.test(w)&&key.includes(labelKey(w))))
 return hits.length===1?hits[0]:undefined
}
type Box={text:string;score:number;poly:number[][]}
function groupBoxes(boxes:Box[]){
 const parts=boxes.map(b=>{
   const ys=b.poly.map(p=>p[1])
   return {x:b.poly[0][0],y:(Math.min(...ys)+Math.max(...ys))/2,h:Math.max(...ys)-Math.min(...ys),s:b.text.normalize("NFKC").trim()}
 }).sort((a,b)=>a.y-b.y)
 const rows:(typeof parts)[]=[]
 for(const p of parts){
   const r=rows.at(-1)
   if(r&&p.y-r[0].y<Math.max(r[0].h,p.h)*.58)r.push(p)
   else rows.push([p])
 }
 return rows.map(r=>r.sort((a,b)=>a.x-b.x).map(p=>p.s).join(" "))
}
function printedRows(boxes:Box[],cp:Record<string,string>){
 const parts=boxes.map(b=>({s:b.text.normalize("NFKC").replace(/\s/g,""),score:b.score,
   x:b.poly.reduce((n,p)=>n+p[0],0)/4,y:b.poly.reduce((n,p)=>n+p[1],0)/4}))
 const header=parts.find(p=>p.s==="數量"||p.s==="数量")
 if(!header)return null
 const unit=parts.find(p=>/^(單位|单位)$/.test(p.s)&&p.x<header.x)
 const edge=parts.find(p=>/籃數|篮数|轉換值|轉换值/.test(p.s)&&p.x>header.x)
 const title=parts.find(p=>/產品編號|产品编号/.test(p.s))
 if(!unit||!edge||!title)return null
 const order=(a:{y:number},b:{y:number})=>a.y-b.y
 const ids=parts.filter(p=>/^\d{8,10}$/.test(p.s)&&p.y>title.y&&p.x<unit.x&&Math.abs(p.x-title.x)<(unit.x-title.x)*.28).sort(order)
 if(!ids.length)return null
 const span=header.x-unit.x
 const marks=parts.filter(p=>p.s==="C"&&p.y>unit.y&&Math.abs(p.x-unit.x)<span*.65).sort(order)
 const nums=parts.filter(p=>/^[1-9]\d{0,3}$/.test(p.s)&&p.y>header.y&&p.x>header.x-span*.28&&p.x<header.x+(edge.x-header.x)*.65).sort(order)
 const gap=ids.length>1?(ids.at(-1)!.y-ids[0].y)/(ids.length-1):span*.4
 const aligned=gap>0&&marks.length===ids.length&&nums.length===ids.length&&ids.every((p,i)=>
   Math.abs(marks[i].y-nums[i].y)<gap*.46&&Math.abs(p.y-marks[i].y)<gap*1.4&&
   (!i||Math.abs(p.y-ids[i-1].y-(nums[i].y-nums[i-1].y))<gap*.43))
 return ids.map((p,i)=>{
   const n=aligned&&nums[i].score>=.65?nums[i].s:"?"
   if(cp[p.s]&&p.score>=.7)return p.s+" "+n+"箱"
   const options=Object.keys(cp).filter(k=>k.startsWith(p.s.slice(0,9)))
   return "待補 "+p.s+" "+n+"箱"+(options.length?" 候選 "+options.join("/"):"")
 })
}
function companyRows(table:string[],cp:Record<string,string>){
 return table.flatMap(line=>{
   if(isReceiptNote(line))return []
   const m=line.match(/(?:^|\s)(\d{8,10})(?!\d)/)
   if(!m)return /[\u3400-\u9fff]{2}/.test(line)&&/(?:^|\s)(?:\d+\s*(?:C|箱)|C\s*\d+)(?=\s|$)/i.test(line)?[line]:[]
   const id=m[1]
   const matches=Object.keys(cp).filter(x=>x.startsWith(id))
   if(!cp[id]&&(!/[\u3400-\u9fff]{2}/.test(line)||!/(?:\d+\s*[C箱]|C\s*\d+)/i.test(line)))return []
   if(id.length<10&&!matches.length)return []
   const qty=[...new Set([...line.matchAll(/(?:^|\s)(\d{1,4})\s*(?:C|箱)(?=\s|$)/gi)].map(x=>x[1]))]
   const n=qty.length===1?qty[0]:!qty.length?line.match(/(?:^|\s)C\s*(\d{1,4})(?=\s|$)/i)?.[1]||"?":"?"
   if(cp[id])return [id+" "+n+"箱"]
   return ["待補 "+id+" "+n+"箱"+(matches.length?" 候選 "+matches.join("/"):"")]
 })
}
type Draft={quantity:string; productId?:string; purchaseUnitId?:string; qCode?:string; qPrice?:string; qUnit?:string}
const button="rounded-lg border border-zinc-600 px-3 py-2 text-sm text-white hover:border-emerald-400 disabled:opacity-40"
export default function ReceiptReader({supplierId,supplierName,onLinked,company,products,items,rules,recent,apply}:{
 supplierId:string;supplierName:string;onLinked:(x:QItem)=>void;company:boolean;products:Product[];items:QItem[];rules:SystemSettings;recent:QHistory[];apply:(rows:Draft[])=>void
}){
 const canLink=useModulePermissions("settings").update
 const cp:Record<string,string>={}
 for(const p of products)for(const w of words(p.receiptKeywords))if(/^\d{10}$/.test(w))cp[w]=w in cp&&cp[w]!==p.code?"":p.code
 const qOptions=(top:QItem[])=>[...new Set([...top,...items])].filter(x=>x.is_active!==false).map(x=>({code:x.code,name:x.name,keywords:x.aliases+" "+(x.supplier_names?.[supplierId]||"")}))
 async function link(item:QItem,name:string){
   if(items.some(x=>x.code!==item.code&&words(x.supplier_names?.[supplierId]).some(w=>labelKey(w)===labelKey(name))))return alert("此供應商的別名已連到其他商品，請先到 Q 碼設定修正")
   if(!confirm(supplierName+" 的「"+name+"」以後對應 "+item.code+" "+item.name+"？"))return
   try{onLinked(await saveQItem({...item,supplier_names:{...item.supplier_names,[supplierId]:[...words(item.supplier_names?.[supplierId]),name].join("、")}}));approve(false);setStatus("已記住供應商品名")}
   catch{alert("別名儲存失敗，請重新整理並確認設定權限")}
 }
 const [raw,setRaw]=useState("")
 const [diagnostic,setDiagnostic]=useState("")
 const [status,setStatus]=useState("")
 const [working,setWorking]=useState(false)
 const [yellow,setYellow]=useState(false)
 const memoryKey=(s:string)=>"receipt:v1:"+supplierId+":"+labelKey(s)
 function remembered(s:string){try{return localStorage.getItem(memoryKey(s))||""}catch{return ""}}
 function remember(){
   for(const row of sheet??[]){
     const name=row.scanName??readLine(row.source).name
     if(!row.chosen||!name||name.length>40||/^Q?\d+$/i.test(name))continue
     try{localStorage.setItem(memoryKey(name),row.name)}catch{return}
   }
 }
 const [crop,setCrop]=useState<number[]|null>(null)
 const anchor=useRef<number[]|null>(null)
 function point(el:HTMLElement,x:number,y:number){
   const b=el.getBoundingClientRect()
   return [Math.min(1,Math.max(0,(x-b.left)/b.width)),Math.min(1,Math.max(0,(y-b.top)/b.height))]
 }
 const [low,setLow]=useState(false)
 const mounted=useRef(true)
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;stop.current?.()}},[])
 const [photo,setPhoto]=useState("")
 useEffect(()=>()=>{if(photo)URL.revokeObjectURL(photo)},[photo])
 const [mode,setMode]=useState("")
 const [approved,approve]=useState(false)
 const file=useRef<HTMLInputElement>(null)
 const camera=useRef<HTMLInputElement>(null)
 const [sheet,setSheet]=useState<ReadLine[]|null>(null)
 const [bill,setBill]=useState("")
 function change(v:string){setSheet(null);setBill("");setRaw(v);approve(false)}
 const stop=useRef<(()=>void)|null>(null)
 const [seen,show]=useState("")
 const live=useRef<Worker|null>(null)
 useEffect(()=>()=>{live.current?.terminate()},[])
 async function autoRead(src=photo,fresh=false,tiny=mobileOCR,basic=false,compact=low):Promise<void>{
   if(!mounted.current)return
   if(!fresh&&(raw||sheet)&&!confirm("重新辨識會取代目前的文字，繼續？"))return
   if(!basic)setDiagnostic("")
   setWorking(true);change("");show("");setStatus(tiny?"正在載入輕量模式…":"正在載入 PP-OCRv6…")
   let timer=0
   const image=new Image(),c=document.createElement("canvas")
   try{
     image.src=src;await image.decode()
     if(!mounted.current)return
     const [left,top,width,height]=crop??[0,0,1,1]
     const w=image.width*width,h=image.height*height
     const scale=Math.min(1,(compact?640:tiny?960:mobileOCR?1280:1800)/Math.max(w,h))
     c.width=Math.round(w*scale);c.height=Math.round(h*scale)
     const ctx=c.getContext("2d");if(!ctx)throw Error("記憶體不足");ctx.drawImage(image,left*image.width,top*image.height,w,h,0,0,c.width,c.height)
     const data=ctx.getImageData(0,0,c.width,c.height)
     c.width=c.height=1;image.removeAttribute("src")
     const worker=new Worker((mobileOCR||basic?"/ocr/reader6-ios5.js":"/ocr/reader6-desktop4.js")+(basic?"?tiny&basic&low":compact?"?tiny&low":tiny?"?tiny":""),{type:"module"})
     live.current=worker
     const boxes=await new Promise<Box[]>((resolve,reject)=>{
       stop.current=()=>reject(new Error("已停止"))
       timer=window.setTimeout(()=>reject(new Error("辨識逾時")),110000)
       worker.onerror=e=>reject(new Error("辨識程式載入失敗 "+(e.message||"（請確認裝置記憶體與網路）")))
       worker.onmessage=e=>{
         if(e.data.stage)setStatus((basic?"相容模式 · ":"")+e.data.stage)
         else if(e.data.ready)setStatus("正在本機讀取品號與數量…")
         else if(Array.isArray(e.data.items))resolve(e.data.items)
         else reject(new Error("辨識失敗："+String(e.data.error||"未知錯誤")))
       }
       worker.postMessage(data,[data.data.buffer])
     })
     worker.terminate();live.current=null;clearTimeout(timer)
     const table=groupBoxes(boxes)
     show(table.join("\n"))
     if(!company){
       const special=yellowSheet(boxes,yellow)
       const data=special??receiptLines(table,units)
       setSheet(data.rows);setBill(data.total);approve(false)
       setStatus((special?"黃單分欄 · ":"")+"找到 "+data.rows.length+" 筆明細，另有 "+data.skipped.length+" 行數字未帶入。請展開辨識原文核對漏列。")
       return
     }
     const list=printedRows(boxes,cp)??companyRows(table,cp)
     change(list.join("\n"))
     setStatus(list.length?"找到 "+list.length+" 行候選。請比對原圖，補齊漏列及待補欄位，配貨量須確認實收。":"未找到可辨識明細，請用輕量模式或文字貼上。")
    }catch(e){
     const reason=e instanceof Error?e.message:"辨識失敗"
     if(!mounted.current)return
     if(/out of memory|memory access|allocation failed|cannot enlarge|記憶體不足|can.t create a session|no available backend/i.test(reason)){
       setLow(true);setDiagnostic(reason)
       setStatus(compact?"仍無法載入。可用 iPhone 照片的原況文字複製明細，再選「文字貼上」。":"已停止重試。請只框選商品明細，再按「省記憶體辨識」。")
       return
     }
     if(!basic&&reason!=="已停止"&&live.current){
       clearTimeout(timer);live.current.terminate();live.current=null
       setDiagnostic("第一次辨識："+reason)
       await new Promise(resolve=>window.setTimeout(resolve,700));await autoRead(src,true,true,true,true);return
     }
     if(reason!=="已停止")setDiagnostic(old=>[old,(basic?"相容模式：":"")+reason].filter(Boolean).join("\n"))
     setStatus(reason==="已停止"?reason:"無法完成辨識，請展開錯誤詳情。已保留照片，可改用文字貼上。")
   }
   finally{c.width=c.height=1;image.removeAttribute("src");stop.current=null;clearTimeout(timer);live.current?.terminate();live.current=null;setWorking(false)}
 }
 async function choose(f?:File){
   if(!f)return
   if(f.size>16*1024*1024){setStatus("請選擇 16 MB 以下照片");return}
   if((raw||sheet)&&!confirm("用新照片取代目前辨識文字？"))return
   if(working)return
   setWorking(true);setStatus("正在準備照片…")
   let src:string
   try{src=mobileOCR?await phonePreview(f):URL.createObjectURL(f)}
   catch{setStatus("無法準備照片，請先裁切商品區域再選圖。");return}
   finally{setWorking(false)}
   if(!mounted.current){URL.revokeObjectURL(src);return}
   setDiagnostic("");setCrop(null);setPhoto(src);show("");change("");setStatus("拖曳框選一張單的商品明細，或直接按整張辨識。")
 }
 const units=new Set([...qUnits,"板",...rules.unitDefinitions.filter(u=>u.active).map(u=>u.name)])
 function parse(line:string):{label:string;draft?:Draft}{
   const s=line.normalize("NFKC").replace(/[$＄]/g,"").replace(/(\d),(?=\d{3}(?:\D|$))/g,"$1").trim()
   if(s.startsWith("待補"))return {label:"請對照原圖，改填完整品號和數量，移除待補字樣"}
   if(company){
     const id=s.match(/\b\d{10}|\bP\d{3}\b/i)?.[0].toUpperCase()
     const tail=id?s.slice(s.indexOf(id)+id.length):s
     const n=tail.match(/(?:^|\s)(\d+)\s*(?:C|箱)(?=\s|$)/i)?.[1]??tail.match(/(?:^|\s)(?:C|箱)\s*(\d+)(?=\s|$)/i)?.[1]
     const p=id?products.find(x=>x.code===(cp[id]??id)):byName(s,products)
     if(!p||!n||!Number(n)||line.includes("待補"))return {label:"請填公司品號與箱數，例如 P004 4箱"}
     const box=getProductPurchaseUnits(p,rules).find(x=>x.label==="箱")
     if(!box)return {label:"此品項未設定箱入數"}
     return {label:p.code+" "+p.name+" × "+n+" 箱 → "+Number(n)*box.factorToCostUnit+p.unit,draft:{productId:p.id,purchaseUnitId:box.unitId,quantity:n}}
   }
   const r=readLine(s)
   const {item,issue,sum}=review({...r,confirmed:!r.printed},items,recent,units,supplierId)
   if(!item||issue)return {label:issue+" "+qSearch(items,r.name,recent).slice(0,3).map(x=>x.code+" "+x.name).join(" / ")}
   return {label:item.code+" "+item.name+" · "+r.quantity+r.unit+" × "+r.price+" = "+sum,draft:{qCode:item.code,qUnit:r.unit,qPrice:r.price,quantity:r.quantity}}
 }
 const lines=raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
 const reviews=(sheet||[]).map(r=>review(r,items,recent,units,supplierId))
 const sheetSum=reviews.reduce((n,x)=>n+Math.round(x.sum*100),0)/100
 const paperSum=Math.round(reviews.reduce((n,x,i)=>n+(x.roundable&&sheet?.[i].rounded?Number(sheet[i].amount):x.sum),0)*100)/100
 const gap=Math.round((Number(bill)-paperSum)*100)/100
 const badBill=bill!==""&&Number(bill)!==paperSum
 const parsed=sheet?sheet.map((r,i)=>({label:reviews[i].issue,draft:reviews[i].issue?undefined:{qCode:reviews[i].item?.code,qUnit:r.unit,qPrice:r.price,quantity:r.quantity}})):lines.length<=100?lines.map(parse):[]
 const valid=!badBill&&parsed.length>0&&parsed.every(x=>x.draft)
 return <div className="rounded-xl border border-zinc-700 p-3 space-y-3">
 <div className="flex gap-2 flex-wrap">
 {["拍照辨識","相簿選圖","文字貼上"].map((x,i)=><button type="button" className={button} key={x} disabled={working} onClick={()=>{if(i===2&&sheet){if(!confirm("切換至文字輸入並清除核對明細？"))return;change("")}setMode(x);if(i<2)(i?file:camera).current?.click()}}>{x}</button>)}
 {mode&&<button type="button" disabled={working} className={button} onClick={()=>setMode("")}>收合</button>}</div>
 {[camera,file].map((ref,i)=><input className="hidden" key={i} ref={ref} type="file" accept="image/*" capture={i?undefined:"environment"} onChange={e=>{choose(e.target.files?.[0]);e.target.value=""}}/>)}
 {mode&&<>
 <p className="text-xs text-zinc-400">一次框一張單，只留品名、數量、單價與金額。卜蜂單請連欄位標題和品號一起框。</p>
 <p role="status" className="text-sm text-amber-300">{status}</p>
 {diagnostic&&!working&&<details className="min-w-0 text-sm"><summary>辨識錯誤詳情</summary><pre className="whitespace-pre-wrap break-all text-xs select-text">{diagnostic}</pre></details>}
 {photo&&<>
 {!company&&<label className="block text-sm"><input type="checkbox" disabled={working} checked={yellow} onChange={e=>setYellow(e.target.checked)}/> 手寫黃單分欄（完整黃單自動判斷，框選後可勾選）</label>}
 <div className="flex gap-2 flex-wrap">
 {working?<button type="button" className={button} onClick={()=>stop.current?.()}>停止辨識</button>:<>
 <button type="button" className={button+" bg-emerald-900"} onClick={()=>void autoRead()}>{low?"省記憶體辨識":crop?"辨識框選區域":"整張辨識"}</button>
 {crop&&<button type="button" className={button} onClick={()=>setCrop(null)}>清除框選</button>}
 <button type="button" className={button} onClick={()=>setLow(!low)}>{low?"恢復一般模式":"切換省記憶體模式"}</button>
 {!low&&<button type="button" className={button} onClick={()=>void autoRead(photo,false,!mobileOCR)}>{mobileOCR?"高精度模式":"輕量模式"}</button>}</>}
 </div>
 <p className="text-xs text-zinc-400">PP-OCRv6　手機預設輕量模式。照片留在裝置上，記憶體不足時請框選明細並使用省記憶體模式。</p>
 {seen&&<details><summary>查看辨識原文</summary><pre className="whitespace-pre-wrap break-all text-sm">{seen}</pre></details>}
 <div className="relative overflow-hidden select-none" style={{touchAction:working?"auto":"none"}}
 onPointerDown={e=>{if(working||!e.isPrimary)return;e.currentTarget.setPointerCapture(e.pointerId);anchor.current=point(e.currentTarget,e.clientX,e.clientY)}}
 onPointerMove={e=>{if(!anchor.current||!e.isPrimary)return
 const [a,b]=anchor.current,[x,y]=point(e.currentTarget,e.clientX,e.clientY)
 if(Math.abs(x-a)>.05&&Math.abs(y-b)>.025)setCrop([Math.min(a,x),Math.min(b,y),Math.abs(x-a),Math.abs(y-b)])}}
 onLostPointerCapture={()=>{anchor.current=null}}>
 <img draggable={false} className="w-full rounded-lg pointer-events-none" src={photo} alt="原單核對"/>
 {crop&&<div className="absolute border-2 border-emerald-400 pointer-events-none" style={{left:crop[0]*100+"%",top:crop[1]*100+"%",width:crop[2]*100+"%",height:crop[3]*100+"%",boxShadow:"0 0 0 2000px #0008"}}/>}
 </div>
 </>}
 {sheet!==null&&!company?<div className="space-y-3">
 <p className="text-sm">逐行對照原單。K、kg 統一顯示公斤，台斤和包裝單位保留原單計價。</p>
 {sheet.map((r,i)=>{
 const {item,choices,sum,issue,roundable}=reviews[i]
 const hint=quantityHint(r)
 const original=readLine(r.source)
 const alias=(r.scanName??original.name).trim()
 const ranked=item?[]:rankItems(alias,items,recent,supplierId,remembered(alias),r.unit,r.price)
 const candidates=[...new Set([...ranked,...choices])]
 const patch=(x:Partial<ReadLine>)=>{setSheet(sheet.map((a,j)=>i===j?{...a,confirmed:false,...(("quantity" in x||"amount" in x||"price" in x)?{rounded:false}:{}),...x}:a));approve(false)}
 const pickQ=(code:string)=>patch({name:code,printed:"",chosen:true})
 return <section key={i} className="rounded-lg border border-zinc-700 p-3 space-y-2">
 <div className="flex justify-between text-xs text-zinc-400"><span className="break-all">{i+1} · {r.source}</span><button type="button" className="shrink-0 px-2" onClick={()=>{setSheet(sheet.filter((_,j)=>j!==i));approve(false)}}>移除此行</button></div>
 <div className={item?"text-emerald-300":"text-amber-300"}>{item?item.code+" · "+item.name+" · "+item.kind:r.name+" 請選品項"}</div>
 {!item&&<div className="flex flex-wrap gap-1">{candidates.slice(0,3).map(x=><button type="button" className={button} key={x.code} onClick={()=>pickQ(x.code)}>{remembered(alias)===x.code?"上次選擇 · ":""}{x.code} {x.name}</button>)}</div>}
 <Picker kind="Q" options={qOptions(candidates)} pick={pickQ}/>
 {canLink&&item&&r.name===item.code&&r.quantity&&alias&&!/^Q?\d{5}$/i.test(alias)&&words(alias).length===1&&labelKey(alias)!==labelKey(item.name)&&!words(item.supplier_names?.[supplierId]).some(w=>labelKey(w)===labelKey(alias))&&<button type="button" className={button} onClick={()=>link(item,alias)}>記住此供應商的品名「{alias}」</button>}
 <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
 {(["quantity","unit","price","amount"] as const).map((k,j)=><label key={k} className="text-sm">{["數量","單位","單價","原單小計"][j]}{k==="unit"?<select className={inputClass} value={r.unit} onChange={e=>patch({unit:e.target.value})}><option value="">選單位</option>{[...units].map(u=><option key={u}>{u}</option>)}</select>:<input className={inputClass} inputMode="decimal" value={r[k]} onChange={e=>patch({[k]:e.target.value})}/>}</label>)}
 </div>
 {roundable&&<label className="block text-amber-300"><input type="checkbox" checked={!!r.rounded} onChange={e=>patch({rounded:e.target.checked})}/> 已核對單據取整為 {r.amount} 元，系統仍按 {sum} 元入帳</label>}
 {hint&&!roundable&&<button className={button} type="button" onClick={()=>patch({quantity:hint,uncertain:true})}>若金額和單價正確，改用反推數量 {hint} {r.unit}</button>}
 {r.amount&&sum>0&&Number(r.amount)!==sum&&!roundable&&<p role="alert" className="bg-red-950 rounded p-2 text-red-200">單據讀到 {r.amount} 元，{r.quantity} × {r.price} 算出 {sum} 元。請核對數量、單價和小計。</p>}
 <p className="text-sm">計算小計 {sum.toFixed(2)} 元 <span className="text-amber-300">{issue}</span></p>
 {item&&(r.uncertain||!r.amount||r.unit!==item.default_unit||r.printed)&&<label className="block text-sm"><input type="checkbox" checked={r.confirmed} onChange={e=>patch({confirmed:e.target.checked})}/> 已對照原單確認品號、品名、單位及小計</label>}
 </section>})}
 <button type="button" className={button} onClick={()=>{setSheet([...sheet,readLine("")]);approve(false)}}>補一行</button>
 <p>入帳合計 {sheetSum.toFixed(2)} 元</p>
 {paperSum!==sheetSum&&<p className="text-amber-300">單據取整後 {paperSum.toFixed(2)} 元，入帳差額 {(sheetSum-paperSum).toFixed(2)} 元</p>}
 <p className="text-xs text-zinc-400">確認帶入後，這台裝置會記住同一供應商手動選過的品項，供下次推薦。</p>
 <label className="block">原單總額（如有）<input className={inputClass} inputMode="decimal" value={bill} onChange={e=>{setBill(e.target.value);approve(false)}}/></label>
 {badBill&&<p className="text-amber-300">明細比原單{gap>0?"少":"多"} {Math.abs(gap)} 元，請檢查漏列、重複或金額。</p>}
 <button type="button" className={button} onClick={()=>{if(confirm("清除核對中的明細並切換文字輸入？"))change("")}}>改用文字貼上</button>
 </div>:<>
 <label className="text-sm block">每行一項，欄位用空格或 Tab 分開。{company?"公司品號 箱數（請核對實收）":"品名或 Q 碼 數量 單位 單價 小計可省略"}</label>
 <textarea aria-label="單據文字" className={inputClass+" min-h-36 text-base"} disabled={working} value={raw} onChange={e=>change(e.target.value)} placeholder={company?"6508000432 4箱\nP002 8箱":"Q20015 55 公斤 45 2475\n木耳 0.5 公斤 100"}/>
 {lines.length>100&&<p>每次最多 100 行</p>}
 {parsed.map((x,i)=><div key={i}><p key={i} className={x.draft?"text-sm text-emerald-300":"text-sm text-amber-300"}>{i+1}. {x.label}</p>
 {company?<Picker kind="P" options={products.map(p=>({...p,keywords:p.receiptKeywords}))} pick={code=>{
 const n=lines[i].match(/(?:^|\s)(\d+)\s*(?:C|箱)(?=\s|$)/i)?.[1]??lines[i].match(/(?:^|\s)(?:C|箱)\s*(\d+)(?=\s|$)/i)?.[1]
 change(lines.map((v,j)=>i===j?code+" "+(n||"?")+"箱":v).join("\n"))
 }}/>:<Picker kind="Q" options={qOptions(review(readLine(lines[i]),items,recent,units,supplierId).choices)} pick={code=>{
 const r=readLine(lines[i])
 if(!r.quantity)return alert("請先補齊數量和單位")
 change(lines.map((v,j)=>i===j?[code,r.quantity,r.unit,r.price,r.amount].join(" ").trim():v).join("\n"))
 }}/>}</div>)}
 </>}
 {valid&&<label className="block text-sm"><input type="checkbox" checked={approved} onChange={e=>approve(e.target.checked)}/> 已核對 {parsed.length} 項、實收數量、單位及金額，確認無漏列或重複</label>}
 <button type="button" className={button} disabled={!valid||!approved||working} onClick={()=>{apply(parsed.map(x=>x.draft!));remember();change("");setPhoto("");setCrop(null);setStatus("");setMode("")}}>帶入明細，尚不入帳</button>
 </>}
 </div>
}
