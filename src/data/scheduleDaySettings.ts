import { supabase, supabaseConfigured } from "../lib/supabase"
import { readJSON, subscribeStorage, writeJSON } from "./storage"

export type ScheduleDaySetting = {
  storeId: string
  workDate: string
  isClosed: boolean
  mealTime: string
}
const KEY = "sixstar_schedule_day_settings_v1"
const EVENT = "sixstar-schedule-day-settings-updated"

export async function getScheduleDaySettings(
  storeId: string,
  month: string,
): Promise<ScheduleDaySetting[]> {
  if (!storeId || !/^\d{4}-\d{2}$/.test(month)) return []
  const [year, monthNumber] = month.split("-").map(Number)
  const nextMonth = new Date(year, monthNumber, 1)
  const end = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, "0")}-01`
  if (supabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("schedule_day_settings")
      .select("store_id,work_date,is_closed,meal_time")
      .eq("store_id", storeId)
      .gte("work_date", `${month}-01`)
      .lt("work_date", end)
    if (error) throw error
    return (data ?? []).map((row) => ({
      storeId: String(row.store_id),
      workDate: String(row.work_date),
      isClosed: Boolean(row.is_closed),
      mealTime: String(row.meal_time ?? ""),
    }))
  }
  return readJSON<ScheduleDaySetting[]>(KEY, []).filter(
    (row) => row.storeId === storeId && row.workDate.startsWith(month),
  )
}

export async function saveScheduleDaySetting(
  setting: ScheduleDaySetting,
  exists = false,
): Promise<ScheduleDaySetting> {
  if (!setting.storeId || !/^\d{4}-\d{2}-\d{2}$/.test(setting.workDate))
    throw new Error("請先選擇門市與日期")
  const mealTime = setting.mealTime.trim()
  if (mealTime.length > 120) throw new Error("供餐時間最多 120 個字")
  if (supabaseConfigured && supabase) {
    const payload = {
      is_closed: setting.isClosed,
      meal_time: mealTime,
      updated_at: new Date().toISOString(),
    }
    const query = exists
      ? supabase
          .from("schedule_day_settings")
          .update(payload)
          .eq("store_id", setting.storeId)
          .eq("work_date", setting.workDate)
      : supabase
          .from("schedule_day_settings")
          .insert({ ...payload, store_id: setting.storeId, work_date: setting.workDate })
    const { data, error } = await query.select("store_id,work_date,is_closed,meal_time").single()
    if (error) throw error
    return {
      storeId: String(data.store_id),
      workDate: String(data.work_date),
      isClosed: Boolean(data.is_closed),
      mealTime: String(data.meal_time ?? ""),
    }
  }
  const rows = readJSON<ScheduleDaySetting[]>(KEY, [])
  const next = { ...setting, mealTime }
  const index = rows.findIndex(
    (row) => row.storeId === setting.storeId && row.workDate === setting.workDate,
  )
  if (index >= 0) rows[index] = next
  else rows.push(next)
  writeJSON(KEY, rows, EVENT)
  return next
}

export function subscribeScheduleDaySettings(callback: () => void): () => void {
  if (supabaseConfigured && supabase) {
    const client = supabase
    const channel = client
      .channel(`schedule-day-settings-${Date.now()}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "schedule_day_settings" },
        callback,
      )
      .subscribe()
    return () => {
      void client.removeChannel(channel)
    }
  }
  return subscribeStorage(KEY, EVENT, callback)
}
