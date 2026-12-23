import {readLine,receiptLines,review,type ReadLine} from "../lib/receiptMatch"
import ReceiptArea from "./ReceiptArea"
import {useState, useRef, useEffect} from "react"
import {qSearch,qUnits,type QItem,type QHistory} from "../lib/qCatalog"
import type {Product,SystemSettings} from "../types/domain"
import {getProductPurchaseUnits} from "../data/settings"
import {inputClass} from "./ui"

const cp:Record<string,string>={"6508000432":"P004","6508000492":"P002","6508000530":"P008","6508000536":"P009","6021000122":"P010","6508000502":"P003","6508000512":"P001"}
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
function companyRows(table:string[]){
 return table.flatMap(line=>{
   const m=line.match(/(?:^|\s)(\d{8,10})(?!\d)/)
   if(!m)return []
   const id=m[1]
   const matches=Object.keys(cp).filter(x=>x.startsWith(id))
   if(id.length<10&&!matches.length)return []
   const qty=[...new Set([...line.matchAll(/(?:^|\s)(\d{1,4})\s*(?:C|箱)(?=\s|$)/gi)].map(x=>x[1]))]
   const n=qty.length===1?qty[0]:"?"
   if(cp[id])return [id+" "+n+"箱"]
   return ["待補 "+id+" "+n+"箱"+(matches.length?" 候選 "+matches.join("/"):"")]
 })
}
type Draft={quantity:string; productId?:string; purchaseUnitId?:string; qCode?:string; qPrice?:string; qUnit?:string}
const button="rounded-lg border border-zinc-600 px-3 py-2 text-sm text-white hover:border-emerald-400 disabled:opacity-40"
export default function ReceiptReader({company,products,items,rules,recent,apply}:{
 company:boolean;products:Product[];items:QItem[];rules:SystemSettings;recent:QHistory[];apply:(rows:Draft[])=>void
}){
 const [raw,setRaw]=useState("")
 const [status,setStatus]=useState("")
 const [working,setWorking]=useState(false)
 const [photo,setPhoto]=useState("")
 useEffect(()=>()=>{if(photo)URL.revokeObjectURL(photo)},[photo])
 const [pts,mark]=useState<{x:number;y:number}[]>([])
 const needed=company?4:2
 function rect(i:number){
   const a=pts[i],b=pts[i+1]??a
   return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(b.x-a.x),h:Math.abs(b.y-a.y)}
 }
 const [mode,setMode]=useState("")
 const [approved,approve]=useState(false)
 const file=useRef<HTMLInputElement>(null)
 const camera=useRef<HTMLInputElement>(null)
 const [sheet,setSheet]=useState<ReadLine[]|null>(null)
 const [bill,setBill]=useState("")
 function change(v:string){setSheet(null);setBill("");setRaw(v);approve(false)}
 const [manual,setManual]=useState(false)
 const [seen,show]=useState("")
 const live=useRef<Worker|null>(null)
 useEffect(()=>()=>{live.current?.terminate()},[])
 async function autoRead(src=photo,fresh=false){
   if(!fresh&&(raw||sheet)&&!confirm("重新辨識會取代目前的文字，繼續？"))return
   setWorking(true);change("");show("");setStatus("正在載入 PaddleOCR，首次下載較久…")
   let timer=0
   try{
     const image=new Image();image.src=src;await image.decode()
     const scale=Math.min(1,1800/Math.max(image.width,image.height))
     const c=document.createElement("canvas");c.width=Math.round(image.width*scale);c.height=Math.round(image.height*scale)
     const ctx=c.getContext("2d")!;ctx.drawImage(image,0,0,c.width,c.height)
     const data=ctx.getImageData(0,0,c.width,c.height)
     c.width=c.height=1;image.removeAttribute("src")
     const worker=new Worker("/ocr/paddle-v3.js",{type:"module"})
     live.current=worker
     const boxes=await new Promise<Box[]>((resolve,reject)=>{
       timer=window.setTimeout(()=>reject(new Error("辨識逾時")),150000)
       worker.onerror=e=>reject(new Error("辨識程式載入失敗 "+(e.message||"（請確認裝置記憶體與網路）")))
       worker.onmessage=e=>{
         if(e.data.stage)setStatus(e.data.stage)
         else if(e.data.ready)setStatus("正在本機讀取品號與數量…")
         else if(Array.isArray(e.data.items))resolve(e.data.items)
         else reject(new Error("辨識失敗："+String(e.data.error||"未知錯誤").slice(0,100)))
       }
       worker.postMessage(data,[data.data.buffer])
     })
     const table=groupBoxes(boxes)
     show(table.join("\n"))
     if(!company){
       const data=receiptLines(table)
       setSheet(data.rows);setBill(data.total);approve(false)
       setStatus("已擷取 "+data.rows.length+" 行，請比對原單，確認漏列與待補項目。")
       return
     }
     const list=companyRows(table)
     change(list.join("\n"))
     setStatus(list.length?"找到 "+list.length+" 行候選。請比對原圖，補齊漏列及待補欄位，配貨量須確認實收。":"未找到可辨識明細，請改用框選或文字貼上。")
   }catch(e){setStatus((e instanceof Error?e.message:"辨識失敗")+"，請改用下方框選或文字貼上。");setManual(true)}
   finally{clearTimeout(timer);live.current?.terminate();live.current=null;setWorking(false)}
 }
 async function scan(source:string){
   if((raw||sheet)&&!confirm("重新辨識會取代目前文字，繼續？"))return
   change("")
   setWorking(true);setStatus("載入本機辨識工具…")
   let worker:import("tesseract.js").Worker|undefined
   try{
     const img=new Image();img.src=source;await img.decode()
     function crop(i:number){
       const r=rect(i),w=r.w*img.width,h=r.h*img.height
       const scale=Math.min(company?3:2,2600/Math.max(w,h))
       const c=document.createElement("canvas"),ctx=c.getContext("2d")!
       c.width=Math.round(w*scale)+48;c.height=Math.round(h*scale)+48
       ctx.fillStyle="white";ctx.fillRect(0,0,c.width,c.height)
       ctx.drawImage(img,r.x*img.width,r.y*img.height,w,h,24,24,c.width-48,c.height-48)
       const image=ctx.getImageData(24,24,c.width-48,c.height-48),d=image.data
       const hist=new Uint32Array(256)
       for(let k=0;k<d.length;k+=4){d[k]=d[k]*.299+d[k+1]*.587+d[k+2]*.114;hist[d[k]]++}
       let lo=0,hi=255,l=0,histop=0
       while(lo<254&&(l+=hist[lo])<d.length*.005)lo++
       while(hi>lo&&(histop+=hist[hi])<d.length*.025)hi--
       for(let k=0;k<d.length;k+=4)d[k]=d[k+1]=d[k+2]=(d[k]-lo)*255/Math.max(1,hi-lo)
       ctx.putImageData(image,24,24);return c
     }
     const {createWorker,PSM}=await import("tesseract.js")
     const root=location.origin+"/ocr"
     worker=await createWorker(company?"eng":["chi_tra","eng"],1,{
       workerPath:root+"/worker.min.js",corePath:root,langPath:root,
       logger:m=>{if(m.status==="recognizing text")setStatus("辨識中 "+Math.round(m.progress*100)+"%")}
     })
     await worker.setParameters({tessedit_pageseg_mode:PSM.SINGLE_BLOCK,preserve_interword_spaces:"1",...(company?{tessedit_char_whitelist:"0123456789"}:{})})
     const result=await worker.recognize(crop(0))
     const rows=result.data.text.split(/\n/).map(x=>x.trim()).filter(Boolean)
     if(company){
       const ids=rows.map(x=>x.replace(/\s/g,""))
       const nums=(await worker.recognize(crop(2))).data.text.split(/\n/).map(x=>x.trim()).filter(Boolean)
       const aligned=ids.length===nums.length&&nums.every(x=>/^[1-9]\d{0,3}$/.test(x))
       change(ids.map((id,i)=>(/^\d{10}$/.test(id)?id:"待補品號")+" "+(aligned?nums[i]:"?")+"箱").join("\n"))
       setStatus("品號 "+ids.length+" 行、箱數 "+nums.length+" 行。"+(aligned&&ids.length?"請逐行核對品號、箱數及漏列。":"未自動配對，請重選範圍或手動補齊。"))
     }else{
       const data=receiptLines(rows)
       setSheet(data.rows);setBill(data.total);approve(false);setStatus("已擷取 "+data.rows.length+" 行，請逐項核對。")
     }
   }catch{setStatus("無法辨識，請改用 JPG、PNG 或貼上文字。")}
   finally{setWorking(false);void worker?.terminate()}
 }
 function choose(f?:File){
   if(!f)return
   if(f.size>16*1024*1024){setStatus("請選擇 16 MB 以下照片");return}
   if((raw||sheet)&&!confirm("用新照片取代目前辨識文字？"))return
   const src=URL.createObjectURL(f)
   setPhoto(src);show("");setManual(false);mark([]);change("");setStatus("");void autoRead(src,true)
 }
 const units=new Set([...qUnits,"板",...rules.unitDefinitions.filter(u=>u.active).map(u=>u.name)])
 function parse(line:string):{label:string;draft?:Draft}{
   const s=line.normalize("NFKC").replace(/[$＄]/g,"").replace(/(\d),(?=\d{3}(?:\D|$))/g,"$1").trim()
   if(s.startsWith("待補"))return {label:"請對照原圖，改填完整品號和數量，移除待補字樣"}
   if(company){
     const id=s.match(/\b\d{10}|\bP\d{3}\b/i)?.[0].toUpperCase()
     const tail=id?s.slice(s.indexOf(id)+id.length):s
     const n=tail.match(/(?:^|\s)(\d+)\s*(?:C|箱)(?=\s|$)/i)?.[1]??tail.match(/(?:^|\s)(?:C|箱)\s*(\d+)(?=\s|$)/i)?.[1]
     const p=products.find(x=>x.code===(id?(cp[id]??id):""))
     if(!p||!n||!Number(n)||line.includes("待補"))return {label:"請填公司品號與箱數，例如 P004 4箱"}
     const box=getProductPurchaseUnits(p,rules).find(x=>x.label==="箱")
     if(!box)return {label:"此品項未設定箱入數"}
     return {label:p.code+" "+p.name+" × "+n+" 箱 → "+Number(n)*box.factorToCostUnit+p.unit,draft:{productId:p.id,purchaseUnitId:box.unitId,quantity:n}}
   }
   const r=readLine(s)
   const {item,issue,sum}=review({...r,confirmed:!r.printed},items,recent,units)
   if(!item||issue)return {label:issue+" "+qSearch(items,r.name,recent).slice(0,3).map(x=>x.code+" "+x.name).join(" / ")}
   return {label:item.code+" "+item.name+" · "+r.quantity+r.unit+" × "+r.price+" = "+sum,draft:{qCode:item.code,qUnit:r.unit,qPrice:r.price,quantity:r.quantity}}
 }
 const lines=raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
 const reviews=(sheet||[]).map(r=>review(r,items,recent,units))
 const sheetSum=reviews.reduce((n,x)=>n+Math.round(x.sum*100),0)/100
 const badBill=bill!==""&&Number(bill)!==sheetSum
 const parsed=sheet?sheet.map((r,i)=>({label:reviews[i].issue,draft:reviews[i].issue?undefined:{qCode:reviews[i].item?.code,qUnit:r.unit,qPrice:r.price,quantity:r.quantity}})):lines.length<=100?lines.map(parse):[]
 const valid=!badBill&&parsed.length>0&&parsed.every(x=>x.draft)
 return <div className="rounded-xl border border-zinc-700 p-3 space-y-3">
 <div className="flex gap-2 flex-wrap">
 {["拍照辨識","相簿選圖","文字貼上"].map((x,i)=><button type="button" className={button} key={x} disabled={working} onClick={()=>{if(i===2&&sheet){if(!confirm("切換至文字輸入並清除核對明細？"))return;change("")}setMode(x);if(i<2)(i?file:camera).current?.click()}}>{x}</button>)}
 {mode&&<button type="button" disabled={working} className={button} onClick={()=>setMode("")}>收合</button>}</div>
 {[camera,file].map((ref,i)=><input className="hidden" key={i} ref={ref} type="file" accept="image/*" capture={i?undefined:"environment"} onChange={e=>{choose(e.target.files?.[0]);e.target.value=""}}/>)}
 {mode&&<>
 <p className="text-xs text-zinc-400">每次一張，請先裁掉多餘背景。照片僅在本機處理，首次需下載字庫。手寫建議貼上文字。</p>
 <p role="status" className="text-sm text-amber-300">{status}</p>
 {photo&&<>
 <div className="flex flex-wrap gap-2"><button type="button" disabled={working} className={button+" bg-emerald-900"} onClick={()=>{setManual(false);void autoRead()}}>PaddleOCR 重新辨識</button>
 <button type="button" disabled={working} className={button} onClick={()=>setManual(!manual)}>{manual?"收起框選":"備用框選辨識"}</button></div>
 <p className="text-xs text-zinc-400">首次載入約 46 MB，建議使用 Wi-Fi。照片留在裝置上。手寫單請逐項核對。</p>
 {seen&&<details><summary>查看辨識原文</summary><pre className="whitespace-pre-wrap break-all text-sm">{seen}</pre></details>}
 {!manual&&<img className="w-full" src={photo} alt="原單核對"/>}
 </>}
 {photo&&manual&&<>
 <p className="text-sm text-emerald-300">{pts.length===needed?"請確認框選範圍，再按開始辨識。":"點選"+(company?(pts.length<2?"產品編號欄（只框十碼）":"箱數欄（只框數字，不含 C）"):"印刷明細區")+"的"+(pts.length%2?"右下角":"左上角")}，排除格線、標題與合計。</p>
 <ReceiptArea photo={photo} pts={pts} needed={needed} disabled={working} update={v=>{mark(v);approve(false)}}/>
 <div className="flex gap-2"><button type="button" className={button} disabled={working||!pts.length} onClick={()=>mark(pts.slice(0,-1))}>上一步</button>
 <button type="button" className={button} disabled={working} onClick={()=>mark([])}>重選</button>
 <button type="button" className={button} disabled={working||pts.length!==needed||pts.some((_,i)=>i%2===0&&(rect(i).w<.006||rect(i).h<.006))} onClick={()=>void scan(photo)}>開始辨識</button></div></>}

 {sheet!==null&&!company?<div className="space-y-3">
 <p className="text-sm">逐行對照原單。K、kg 統一顯示公斤，台斤和包裝單位保留原單計價。</p>
 {sheet.map((r,i)=>{
 const {item,choices,sum,issue}=reviews[i]
 const patch=(x:Partial<ReadLine>)=>{setSheet(sheet.map((a,j)=>i===j?{...a,confirmed:false,...x}:a));approve(false)}
 return <section key={i} className="rounded-lg border border-zinc-700 p-3 space-y-2">
 <div className="flex justify-between text-xs text-zinc-400"><span className="break-all">{i+1} · {r.source}</span><button type="button" className="shrink-0 px-2" onClick={()=>{setSheet(sheet.filter((_,j)=>j!==i));approve(false)}}>移除此行</button></div>
 <label className="block text-sm">Q 碼或品名<input className={inputClass} value={r.name} onChange={e=>patch({name:e.target.value})}/></label>
 {item?<strong className="block text-emerald-300">{item.code} · {item.name} · {item.kind}</strong>:choices.slice(0,6).map(x=><button key={x.code} type="button" className={button} onClick={()=>patch({name:x.code})}>{x.code} {x.name}</button>)}
 <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
 {(["quantity","unit","price","amount"] as const).map((k,j)=><label key={k} className="text-sm">{["數量","單位","單價","原單小計"][j]}{k==="unit"?<select className={inputClass} value={r.unit} onChange={e=>patch({unit:e.target.value})}><option value="">選單位</option>{[...units].map(u=><option key={u}>{u}</option>)}</select>:<input className={inputClass} inputMode="decimal" value={r[k]} onChange={e=>patch({[k]:e.target.value})}/>}</label>)}
 </div>
 <p className="text-sm">計算小計 {sum.toFixed(2)} 元 <span className="text-amber-300">{issue}</span></p>
 {item&&(!r.amount||r.unit!==item.default_unit||r.printed)&&<label className="block text-sm"><input type="checkbox" checked={r.confirmed} onChange={e=>patch({confirmed:e.target.checked})}/> 已對照原單確認品號、品名、單位及小計</label>}
 </section>})}
 <button type="button" className={button} onClick={()=>{setSheet([...sheet,readLine("")]);approve(false)}}>補一行</button>
 <p>明細合計 {sheetSum.toFixed(2)} 元</p>
 <label className="block">原單總額（如有）<input className={inputClass} inputMode="decimal" value={bill} onChange={e=>{setBill(e.target.value);approve(false)}}/></label>
 {badBill&&<p className="text-amber-300">明細與原單總額不符，請檢查漏列、重複或金額。</p>}
 <button type="button" className={button} onClick={()=>{if(confirm("清除核對中的明細並切換文字輸入？"))change("")}}>改用文字貼上</button>
 </div>:<>
 <label className="text-sm block">每行一項，欄位用空格或 Tab 分開。{company?"公司品號 箱數（請核對實收）":"品名或 Q 碼 數量 單位 單價 小計可省略"}</label>
 <textarea aria-label="單據文字" className={inputClass+" min-h-36 text-base"} disabled={working} value={raw} onChange={e=>change(e.target.value)} placeholder={company?"6508000432 4箱\nP002 8箱":"Q20015 55 公斤 45 2475\n木耳 0.5 公斤 100"}/>
 {lines.length>100&&<p>每次最多 100 行</p>}
 {parsed.map((x,i)=><p key={i} className={x.draft?"text-sm text-emerald-300":"text-sm text-amber-300"}>{i+1}. {x.label}</p>)}
 </>}
 {valid&&<label className="block text-sm"><input type="checkbox" checked={approved} onChange={e=>approve(e.target.checked)}/> 已核對 {parsed.length} 項、實收數量、單位及金額，確認無漏列或重複</label>}
 <button type="button" className={button} disabled={!valid||!approved||working} onClick={()=>{apply(parsed.map(x=>x.draft!));change("");setPhoto("");setStatus("");setMode("")}}>帶入明細，尚不入帳</button>
 </>}
 </div>
}
