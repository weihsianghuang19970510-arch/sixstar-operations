import { supabase } from "../lib/supabase"
import type { QItem, QHistory } from "../lib/qCatalog"
import { readPages } from "./readPages"

export async function getQItems(all = false): Promise<QItem[]> {
  if (!supabase) return []
  let query = supabase.from("q_purchase_items").select("*").order("code")
  if (!all) query = query.eq("is_active", true)
  return readPages<QItem>((from,to) => query.range(from,to))
}
export async function getQHistory(storeId: string, supplierId: string): Promise<QHistory[]> {
  if (!supabase || !storeId || !supplierId) return []
  const { data,error } = await supabase.from("purchases")
    .select("q_code,q_unit_price,unit_name_snapshot,purchase_date")
    .eq("store_id",storeId).eq("supplier_id",supplierId).not("q_code","is",null)
    .is("deleted_at",null).order("purchase_date",{ascending:false}).order("created_at",{ascending:false})
    .order("id").limit(300)
  if (error) throw error
  return data as QHistory[]
}
export async function saveQItem(item: QItem) {
  if (!supabase) throw new Error("請連線後再儲存 Q 碼")
  const { code,updated_at,...values } = item
  const query = updated_at
    ? supabase.from("q_purchase_items").update(values).eq("code",code).eq("updated_at",updated_at)
    : supabase.from("q_purchase_items").insert({ code,...values })
  const { data,error } = await query.select("*").maybeSingle()
  if (error?.code === "23505") throw new Error("Q 碼已存在，請搜尋後再修改")
  if (error) throw error
  if (!data) throw new Error("資料已更新或權限不足，請重新載入後再修改")
  return data as QItem
}
