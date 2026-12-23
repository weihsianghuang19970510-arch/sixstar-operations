import {useRef,useState,type PointerEvent} from "react"
type Point={x:number;y:number}
export default function ReceiptArea({photo,pts,needed,update,disabled}:{photo:string;pts:Point[];needed:number;update:(next:Point[])=>void;disabled:boolean}){
 const [zoom,setZoom]=useState(1)
 const [pan,setPan]=useState(false)
 const drag=useRef<{id:number;index:number;start:Point;before:Point[];handle:boolean}|null>(null)
 function point(e:PointerEvent<HTMLDivElement>){
   const r=e.currentTarget.getBoundingClientRect()
   const clamp=(v:number)=>Math.min(1,Math.max(0,v))
   return {x:clamp((e.clientX-r.left)/r.width),y:clamp((e.clientY-r.top)/r.height)}
 }
 function move(e:PointerEvent<HTMLDivElement>){
   const d=drag.current
   if(!d||d.id!==e.pointerId)return
   const p=point(e),next=d.before.slice()
   if(d.handle||d.index%2)next[d.index]=p
   else{
     next.push(d.start)
     if(Math.abs(d.start.x-p.x)>.005&&Math.abs(d.start.y-p.y)>.005)next.push(p)
   }
   update(next)
 }
 return <>
 <div className="flex flex-wrap gap-2">{[1,2,3,4].map(z=><button type="button" key={z} aria-pressed={zoom===z} className="rounded border px-3 py-2 aria-pressed:bg-emerald-800" onClick={()=>setZoom(z)}>{z}×</button>)}
 <button type="button" className="rounded border px-3 py-2" onClick={()=>setPan(!pan)}>{pan?"回到框選":"移動畫面"}</button></div>
 <p className="text-xs text-zinc-300">{pan?"滑動查看，按回到框選繼續。":"拖曳畫框或點兩角，拖動圓點微調。紅框為"+(needed===4?"品號，藍框為箱數。":"明細。")}</p>
 <div style={{overflow:"auto",maxHeight:"65vh",width:"100%"}}>
 <div style={{width:zoom*100+"%",position:"relative",touchAction:pan?"auto":"none",userSelect:"none",cursor:pan?"grab":"crosshair"}}
 onPointerDown={e=>{
   if(disabled||pan||drag.current||!e.isPrimary)return
   const key=(e.target as HTMLElement).dataset.corner
   if(key===undefined&&pts.length>=needed)return
   e.currentTarget.setPointerCapture(e.pointerId)
   drag.current={id:e.pointerId,index:key===undefined?pts.length:Number(key),start:point(e),before:pts,handle:key!==undefined}
   if(key===undefined)move(e)
 }} onPointerMove={move} onPointerUp={e=>{if(drag.current?.id===e.pointerId){move(e);drag.current=null}}}
 onLostPointerCapture={e=>{if(drag.current?.id===e.pointerId)drag.current=null}}>
 <img draggable={false} style={{display:"block",width:"100%",height:"auto",pointerEvents:"none"}} src={photo} alt="單據框選範圍"/>
 {pts.map((p,i)=>{
 const color=i<2?"#e11d48":"#2563eb",a=pts[i-1]
 return <div key={i}>
 {i%2===1&&<div style={{position:"absolute",pointerEvents:"none",boxShadow:"0 0 0 2px "+color,background:color+"20",left:100*Math.min(a.x,p.x)+"%",top:100*Math.min(a.y,p.y)+"%",width:100*Math.abs(a.x-p.x)+"%",height:100*Math.abs(a.y-p.y)+"%"}}/>}
 <span data-corner={i} style={{position:"absolute",left:p.x*100+"%",top:p.y*100+"%",transform:"translate(-50%,-50%)",width:26,height:26,borderRadius:20,background:color,border:"6px solid transparent",backgroundClip:"padding-box",cursor:"move",zIndex:1}}/>
 </div>})}
 </div></div>
 </>
}