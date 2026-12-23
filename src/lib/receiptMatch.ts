import {normalizeQ,qSearch,qAmount,type QItem,type QHistory} from "./qCatalog"
export type ReadLine={source:string;name:string;quantity:string;unit:string;price:string;amount:string;confirmed:boolean;printed:string}
const aliases:Record<string,string>={"高力":"高麗菜","高丽菜":"高麗菜","红萝卜":"紅蘿蔔","红k":"紅蘿蔔","紅k":"紅蘿蔔","大板豆腐":"豆腐(大)","玉米粒":"玉米粒","毛豆仁":"毛豆仁","四季豆":"敏豆(四季豆)"}
const unitNames:Record<string,string>={k:"公斤",kg:"公斤",千克:"公斤",g:"公克",克:"公克",臺斤:"台斤",l:"公升",ml:"毫升"}
function unitOf(u:string){return unitNames[u.toLowerCase()]||u}
export function readLine(source:string):ReadLine{
 const s=source.normalize("NFKC").replace(/[$＄]/g,"").replace(/(\d),(?=\d{3}(?:\D|$))/g,"$1").trim()
 const row={printed:"",source,name:s,quantity:"",unit:"",price:"",amount:"",confirmed:false}
 const code=s.match(/^Q\s*(\d{5})(?!\d)/i)
 const rest=code?s.slice(code[0].length).trim():s
 const m=rest.match(/^(.*?)(\d+(?:\.\d+)?)\s*([a-zA-Z]+|公斤|公克|千克|克|台斤|臺斤|斤|毫升|公升|箱|包|板|袋|盒|瓶|顆|片|支|罐|桶|份|個|件|組|捲|條|盤|把|雙|張|杯)\s*(\d+(?:\.\d+)?)?(?:\s+(\d+(?:\.\d+)?))?$/i)
 const rev=rest.match(/^(.*?)\s+([a-zA-Z]+|公斤|台斤|包|箱|袋|板|盒|瓶|個)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)(?:\s+(\d+(?:\.\d+)?))?$/i)
 const parts=m||rev
 if(parts){
   if(code)row.printed=parts[1].trim()
   row.name=code?"Q"+code[1]:parts[1].trim()
   row.quantity=parts[m?2:3]
   row.unit=unitOf(parts[m?3:2])
   row.price=parts[4]||""
   row.amount=parts[5]||""
 }else if(code){row.name="Q"+code[1];row.printed=rest}
 return row
}
export function words(value=""){return value.split(/[,，、;；|\n]+/).map(x=>x.trim()).filter(Boolean)}
export function labelKey(s:string){return s.normalize("NFKC").toLowerCase().replace(/[\s\-·]+/g,"")}
export function review(r:ReadLine,items:QItem[],recent:QHistory[],units:Set<string>,supplierId=""){
 const key=normalizeQ(r.name)
 const hint=aliases[key]||r.name
 const vendor=(x:QItem)=>words(x.supplier_names?.[supplierId]).map(labelKey)
 const label=labelKey(r.name)
 const active=items.filter(x=>x.is_active!==false)
 const codes=active.filter(x=>x.code.toLowerCase()===key||x.code.slice(1)===key)
 const linked=active.filter(x=>label&&vendor(x).includes(label))
 const exact=codes.length?codes:linked.length?linked:active.filter(x=>key&&(normalizeQ(x.name)===key||words(x.aliases).some(a=>normalizeQ(a)===key)))
 const partial=active.filter(x=>[...vendor(x),...words(x.aliases).map(labelKey),labelKey(x.name)].some(w=>w.length>=2&&label.includes(w)))
 const choices=[...new Set([...exact,...partial,...(hint?qSearch(active,hint,recent):[])])]
 const item=exact.length===1?exact[0]:undefined
 const sum=qAmount(r.quantity,r.price)
 const mismatch=r.amount!==""&&(!/^\d+(?:\.\d{1,2})?$/.test(r.amount)||Number(r.amount)!==sum)
 const conflict=r.printed&&item&&!vendor(item).includes(labelKey(r.printed))&&normalizeQ(r.printed)!==normalizeQ(item.name)&&!item.aliases.split(/[,，、;；|\n]/).some(x=>normalizeQ(x)===normalizeQ(r.printed))
 const issue=conflict?"單據品名「"+r.printed+"」與 "+item?.code+" 不同，請查對":!item?"請確認 Q 碼":!units.has(r.unit)?"請選擇原單單位":!sum?"請補正數量和單價":mismatch?"小計與單據不符":!r.confirmed&&r.unit!==item.default_unit?"請確認單位與原單相同":!r.confirmed&&!r.amount?"請確認單據未列小計":""
 return {item,choices,sum,issue}
}
export function receiptLines(table:string[]){
 const heading=table.findIndex(s=>/品\s*名|單\s*價|单\s*价/.test(s))
 const rows=table.slice(heading+1)
 const end=rows.findIndex(s=>/合\s*[計计]|總計|总计/.test(s))
 const total=end<0?"":rows[end].replace(/,/g,"").match(/(\d+(?:\.\d+)?)\s*$/)?.[1]||""
 return {total,rows:rows.slice(0,end<0?undefined:end).filter(s=>/\d/.test(s)&&!/日期|電話|單號|台照|No\.|傳真|地址/i.test(s)&&! /^\d{1,2}$/.test(s.trim())).map(readLine)}
}
