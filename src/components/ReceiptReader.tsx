import {useState, useRef} from "react"
import {qAmount,qSearch,qUnits,normalizeQ,type QItem,type QHistory} from "../lib/qCatalog"
import type {Product,SystemSettings} from "../types/domain"
import {getProductPurchaseUnits} from "../data/settings"
import {inputClass} from "./ui"

const cp:Record<string,string>={"6508000432":"P004","6508000492":"P002","6508000530":"P008","6508000536":"P009","6021000122":"P010","6508000502":"P003","6508000512":"P001"}
type Draft={quantity:string; productId?:string; purchaseUnitId?:string; qCode?:string; qPrice?:string; qUnit?:string}
const button="rounded-lg border border-zinc-600 px-3 py-2 text-sm text-white hover:border-emerald-400 disabled:opacity-40"
export default function ReceiptReader({company,products,items,rules,recent,apply}:{
 company:boolean;products:Product[];items:QItem[];rules:SystemSettings;recent:QHistory[];apply:(rows:Draft[])=>void
}){
 const [raw,setRaw]=useState("")
 const [status,setStatus]=useState("")
 const [working,setWorking]=useState(false)
 const [photo,setPhoto]=useState("")
 const [angle,rotate]=useState(0)
 const [mode,setMode]=useState("")
 const [approved,approve]=useState(false)
 const file=useRef<HTMLInputElement>(null)
 const camera=useRef<HTMLInputElement>(null)
 function change(v:string){setRaw(v);approve(false)}
 async function scan(source:string,turn:number){
   setWorking(true);setStatus("載入本機辨識工具…")
   let worker:import("tesseract.js").Worker|undefined
   try{
     const img=new Image();img.src=source;await img.decode()
     const c=document.createElement("canvas"),ctx=c.getContext("2d")!
     const scale=Math.min(2,2200/Math.max(img.width,img.height))
     const w=Math.round(img.width*scale),h=Math.round(img.height*scale)
     c.width=turn%180?h:w;c.height=turn%180?w:h
     ctx.fillStyle="white";ctx.fillRect(0,0,c.width,c.height)
     ctx.translate(c.width/2,c.height/2);ctx.rotate(turn*Math.PI/180)
     ctx.filter="grayscale(1) contrast(155%)";ctx.drawImage(img,-w/2,-h/2,w,h)
     const {createWorker,PSM}=await import("tesseract.js")
     const root=location.origin+"/ocr"
     worker=await createWorker(company?"eng":["chi_tra","eng"],1,{
       workerPath:root+"/worker.min.js",corePath:root,langPath:root,
       logger:m=>{if(m.status==="recognizing text")setStatus("辨識中 "+Math.round(m.progress*100)+"%")}
     })
     await worker.setParameters({tessedit_pageseg_mode:PSM.SINGLE_BLOCK,preserve_interword_spaces:"1"})
     const result=await worker.recognize(c)
     change(result.data.text.trim());setStatus("請對照照片修正文字，刪除表頭、合計及無關行。")
   }catch{setStatus("無法辨識，請改用 JPG、PNG 或貼上文字。")}
   finally{setWorking(false);void worker?.terminate()}
 }
 function choose(f?:File){
   if(!f)return
   if(f.size>16*1024*1024){setStatus("請選擇 16 MB 以下照片");return}
   if(raw&&!confirm("用新照片取代目前辨識文字？"))return
   const reader=new FileReader()
   reader.onload=()=>{const src=String(reader.result);setPhoto(src);rotate(0);change("");void scan(src,0)}
   reader.onerror=()=>setStatus("無法開啟照片")
   reader.readAsDataURL(f)
 }
 const units=new Set([...qUnits,"板",...rules.unitDefinitions.filter(u=>u.active).map(u=>u.name)])
 function parse(line:string):{label:string;draft?:Draft}{
   const s=line.normalize("NFKC").replace(/[$＄]/g,"").replace(/(\d),(?=\d{3}(?:\D|$))/g,"$1").trim()
   if(company){
     const id=s.match(/\b\d{10}|\bP\d{3}\b/i)?.[0].toUpperCase()
     const tail=id?s.slice(s.indexOf(id)+id.length):s
     const n=tail.match(/(?:^|\s)(\d+)\s*(?:C|箱)(?=\s|$)/i)?.[1]??tail.match(/(?:^|\s)(?:C|箱)\s*(\d+)(?=\s|$)/i)?.[1]
     const p=products.find(x=>x.code===(id?(cp[id]??id):""))
     if(!p||!n||!Number(n))return {label:"請填公司品號與箱數，例如 P004 4箱"}
     const box=getProductPurchaseUnits(p,rules).find(x=>x.label==="箱")
     if(!box)return {label:"此品項未設定箱入數"}
     return {label:p.code+" "+p.name+" × "+n+" 箱 → "+Number(n)*box.factorToCostUnit+p.unit,draft:{productId:p.id,purchaseUnitId:box.unitId,quantity:n}}
   }
   const m=s.match(/^(.+?)\s+(\d+(?:\.\d+)?)\s*([^\d\s]+)\s+(\d+(?:\.\d+)?)(?:\s+(\d+(?:\.\d+)?))?$/)
   if(!m)return {label:"請填品名或 Q 碼、數量、單位、單價"}
   const [,name,quantity,u,qPrice,total]=m
   const qUnit=/^kg?$/i.test(u)?"公斤":u
   const sum=qAmount(quantity,qPrice)
   if(!units.has(qUnit)||!sum)return {label:"請核對單位、數量、單價"}
   const found=qSearch(items,name,recent)
   const exact=found.filter(x=>x.code===name.toUpperCase()||x.code==="Q"+name||normalizeQ(x.name)===normalizeQ(name))
   const pick=exact.length===1?exact[0]:found.length===1?found[0]:undefined
   if(!pick)return {label:"請改填 Q 碼 "+found.slice(0,3).map(x=>x.code+" "+x.name).join(" / ")}
   const label=pick.code+" "+pick.name+" · "+quantity+qUnit+" × "+qPrice+" = "+sum
   if(total!=null&&Number(total)!==sum)return {label:label+"，與單據不同，請核對後修正或移除末欄小計"}
   return {label,draft:{qCode:pick.code,qUnit,qPrice,quantity}}
 }
 const lines=raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
 const parsed=lines.length<=100?lines.map(parse):[]
 const valid=parsed.length>0&&parsed.every(x=>x.draft)
 return <div className="rounded-xl border border-zinc-700 p-3 space-y-3">
 <div className="flex gap-2 flex-wrap">
 {["拍照辨識","相簿選圖","文字貼上"].map((x,i)=><button type="button" className={button} key={x} disabled={working} onClick={()=>{setMode(x);if(i<2)(i?file:camera).current?.click()}}>{x}</button>)}
 {mode&&<button type="button" disabled={working} className={button} onClick={()=>setMode("")}>收合</button>}</div>
 {[camera,file].map((ref,i)=><input className="hidden" key={i} ref={ref} type="file" accept="image/*" capture={i?undefined:"environment"} onChange={e=>{choose(e.target.files?.[0]);e.target.value=""}}/>)}
 {mode&&<>
 <p className="text-xs text-zinc-400">每次一張，請先裁掉多餘背景。照片僅在本機處理，首次需下載字庫。手寫建議貼上文字。</p>
 {photo&&<><img className="max-h-72 object-contain mx-auto" src={photo} alt="原始單據"/><button type="button" className={button} disabled={working} onClick={()=>{if(raw&&!confirm("旋轉重讀會取代文字，繼續？"))return;rotate(angle+90);void scan(photo,angle+90)}}>順時針 90° 重讀</button></>}
 <p role="status" className="text-sm text-amber-300">{status}</p>
 <label className="text-sm block">每行一項，欄位用空格或 Tab 分開。{company?"公司品號 箱數（請核對實收）":"品名或 Q 碼 數量 單位 單價 小計可省略"}</label>
 <textarea aria-label="單據文字" className={inputClass+" min-h-36 text-base"} disabled={working} value={raw} onChange={e=>change(e.target.value)} placeholder={company?"6508000432 4箱\nP002 8箱":"Q20015 55 公斤 45 2475\n木耳 0.5 公斤 100"}/>
 {lines.length>100&&<p>每次最多 100 行</p>}
 {parsed.map((x,i)=><p key={i} className={x.draft?"text-sm text-emerald-300":"text-sm text-amber-300"}>{i+1}. {x.label}</p>)}
 {valid&&<label className="block text-sm"><input type="checkbox" checked={approved} onChange={e=>approve(e.target.checked)}/> 已核對 {parsed.length} 項、實收數量、單位及金額，確認無漏列或重複</label>}
 <button type="button" className={button} disabled={!valid||!approved||working} onClick={()=>{apply(parsed.map(x=>x.draft!));change("");setPhoto("");setStatus("");setMode("")}}>帶入明細，尚不入帳</button>
 </>}
 </div>
}
