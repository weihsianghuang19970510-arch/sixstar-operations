import type ExcelJS from "exceljs"
import type { QItem } from "./qCatalog"
import type { Supplier } from "../types/domain"
import { downloadExcel } from "./excelDownload"

export function populateQWorkbook(book: ExcelJS.Workbook, items: QItem[], suppliers: Supplier[]) {
  const ordered = [...items].sort((a,b) => a.code.localeCompare(b.code))
  const included = (row:QItem) => row.is_active && (row.kind==="食材" || row.kind==="餐點包材")
  function addSheet(name:string,title:string,headers:string[],widths:number[],rows:(string|number)[][]) {
    const sheet=book.addWorksheet(name,{views:[{state:"frozen",ySplit:3,xSplit:1,showGridLines:false}]})
    sheet.mergeCells(1,1,1,headers.length)
    sheet.getCell("A1").value=title
    sheet.getCell("A1").font={name:"Microsoft JhengHei",size:15,bold:true,color:{argb:"FF18181B"}}
    sheet.getRow(1).height=32
    sheet.mergeCells(2,1,2,headers.length)
    sheet.getCell("A2").value="六星便當　｜　食材與餐點包材納入便當成本，飲品及飲品包材另列。舊單保留入帳時設定。"
    sheet.getCell("A2").font={name:"Microsoft JhengHei",size:10,color:{argb:"FF52525B"}}
    sheet.getRow(2).height=24
    sheet.addRow(headers)
    sheet.addRows(rows)
    sheet.autoFilter={from:{row:3,column:1},to:{row:rows.length+3,column:headers.length}}
    widths.forEach((w,i)=>{sheet.getColumn(i+1).width=w})
    sheet.eachRow((r,n)=>{
      if(n<3)return
      r.height=n===3?26:31
      r.eachCell((cell,i)=>{
        const dim=name==="品項對照" && n>3 && r.getCell(3).value!=="啟用"
        const green=name==="品項對照" && i===4 && cell.value==="是"
        cell.font={name:"Microsoft JhengHei",size:10,bold:n===3||green,
          color:{argb:n===3?"FFFFFFFF":green?"FF047857":dim?"FF71717A":"FF18181B"}}
        cell.fill={type:"pattern",pattern:"solid",fgColor:{argb:n===3?"FF27272A":n%2?"FFF4F4F5":"FFFFFFFF"}}
        cell.alignment={vertical:"middle",wrapText:true}
      })
    })
    return sheet
  }
  const groups=new Map<string,{kind:string;category:string;count:number;inMeal:boolean}>()
  for(const r of ordered.filter(row=>row.is_active)){
    const key=JSON.stringify([r.kind,r.category])
    const g=groups.get(key)??{kind:r.kind,category:r.category,count:0,inMeal:included(r)}
    g.count++
    groups.set(key,g)
  }
  addSheet("品項對照","驗收 Q 碼對照表　｜　可用 "+ordered.filter(r=>r.is_active).length+" 碼，納入便當成本 "+ordered.filter(included).length+" 碼",
    ["Q 碼","品名","狀態","納入便當成本","成本歸屬","報表分類","分類細項","常用單位","別名與關鍵字"],
    [14,40,14,18,16,20,24,14,34],
    ordered.map(r=>[r.code,r.name,r.is_active?"啟用":r.name?"停用":"空白保留",included(r)?"是":"否",r.kind,r.category,r.detail,r.default_unit,r.aliases]))
  addSheet("分類統計","啟用品項按成本歸屬統計",["成本歸屬","報表分類","可用碼數","納入便當成本"],[25,36,20,24],
    [...groups.values()].sort((a,b)=>a.kind.localeCompare(b.kind,"zh-TW")||b.count-a.count).map(r=>[r.kind,r.category,r.count,r.inMeal?"是":"否"]))
  addSheet("包裝換算","包裝單位換算　｜　同品項以供應商專用規格優先",["Q 碼","品名","供應商","每 1 單位","換算數量","換算單位"],
    [14,36,28,16,16,16],ordered.flatMap(r=>r.conversions.map(u=>[r.code,r.name,
      u.supplierId?(suppliers.find(s=>s.id===u.supplierId)?.name??"原供應商"):"全部供應商",u.unit,u.factor,u.baseUnit])))
}
export async function exportQWorkbook(items: QItem[], suppliers: Supplier[]) {
  const { default: Runtime }=await import("exceljs")
  const book=new Runtime.Workbook()
  populateQWorkbook(book,items,suppliers)
  const bytes=await book.xlsx.writeBuffer()
  const check=new Runtime.Workbook()
  await check.xlsx.load(bytes)
  if(check.getWorksheet("品項對照")?.rowCount!==items.length+3) throw new Error("匯出品項筆數不符")
  downloadExcel("六星Q碼_進貨分類與成本對照.xlsx",bytes)
}
