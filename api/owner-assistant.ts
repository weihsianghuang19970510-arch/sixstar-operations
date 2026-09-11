/// <reference types="node" />
import { createClient } from "@supabase/supabase-js"
import type { IncomingMessage, ServerResponse } from "node:http"

type ChatMessage = { role: "user" | "assistant"; content: string }

type VercelRequest = IncomingMessage & { body?: unknown }

const sendJson = (response: ServerResponse, body: unknown, status = 200) => {
  response.statusCode = status
  response.setHeader("content-type", "application/json; charset=utf-8")
  response.end(JSON.stringify(body))
}

async function readBody(request: VercelRequest): Promise<unknown> {
  if (request.body !== undefined) return request.body
  let raw = ""
  for await (const chunk of request) raw += chunk
  return raw ? JSON.parse(raw) : {}
}

function extractText(result: Record<string, unknown>): string {
  if (typeof result.output_text === "string") return result.output_text
  const output = Array.isArray(result.output) ? result.output : []
  return output.flatMap((item) => {
    if (!item || typeof item !== "object") return []
    const content = Array.isArray((item as { content?: unknown[] }).content) ? (item as { content: unknown[] }).content : []
    return content.flatMap((part) => {
      if (!part || typeof part !== "object") return []
      const text = (part as { text?: unknown }).text
      return typeof text === "string" ? [text] : []
    })
  }).join("\n").trim()
}

export default async function handler(request: VercelRequest, response: ServerResponse): Promise<void> {
  if (request.method !== "POST") return sendJson(response, { error: "僅支援 POST" }, 405)

  const groqKey = process.env.GROQ_API_KEY
  const openaiKey = process.env.OPENAI_API_KEY
  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if ((!groqKey && !openaiKey) || !supabaseUrl || !anonKey) return sendJson(response, { error: "伺服器尚未完成 AI 或資料庫設定" }, 503)

  const authorization = String(request.headers.authorization || "")
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : ""
  if (!token) return sendJson(response, { error: "請先登入" }, 401)

  const supabase = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: authData, error: authError } = await supabase.auth.getUser(token)
  if (authError || !authData.user) return sendJson(response, { error: "登入已失效，請重新登入" }, 401)

  const { data: context, error: contextError } = await supabase.rpc("get_my_app_context")
  const role = context && typeof context === "object" ? String((context as Record<string, unknown>).role || "") : ""
  if (contextError || !role) return sendJson(response, { error: "無法確認帳號角色" }, 403)

  const { data: settingRow, error: settingError } = await supabase
    .from("app_settings")
    .select("value")
    .eq("setting_key", "system")
    .maybeSingle()
  if (settingError) return sendJson(response, { error: `讀取 AI 權限失敗：${settingError.message}` }, 500)
  const systemSettings = settingRow?.value && typeof settingRow.value === "object" ? settingRow.value as Record<string, unknown> : {}
  const rolePermissions = systemSettings.rolePermissions && typeof systemSettings.rolePermissions === "object" ? systemSettings.rolePermissions as Record<string, unknown> : {}
  const roleRules = rolePermissions[role] && typeof rolePermissions[role] === "object" ? rolePermissions[role] as Record<string, unknown> : {}
  const aiRules = roleRules.aiAssistant && typeof roleRules.aiAssistant === "object" ? roleRules.aiAssistant as Record<string, unknown> : {}
  const aiEnabled = role === "super_admin" || aiRules.view !== false
  if (!aiEnabled) return sendJson(response, { error: "你的角色目前未開放 AI 助理權限" }, 403)

  let body: { messages?: ChatMessage[] }
  try {
    body = await readBody(request) as { messages?: ChatMessage[] }
  } catch {
    return sendJson(response, { error: "請求格式錯誤" }, 400)
  }
  const messages = (body.messages || [])
    .filter((message) => message && (message.role === "user" || message.role === "assistant") && typeof message.content === "string")
    .slice(-10)
    .map((message) => ({ ...message, content: message.content.slice(0, 4000) }))
  if (!messages.length || messages[messages.length - 1]?.role !== "user") return sendJson(response, { error: "請輸入問題" }, 400)

  const today = new Date().toISOString().slice(0, 10)
  const monthStart = `${today.slice(0, 7)}-01`
  const [stores, products, business, purchases, waste, variableCosts] = await Promise.all([
    supabase.from("stores").select("*").is("deleted_at", null).order("code").limit(100),
    supabase.from("products").select("*").is("deleted_at", null).order("code").limit(300),
    supabase.from("business_records").select("*").is("deleted_at", null).gte("business_date", monthStart).order("business_date", { ascending: false }).limit(500),
    supabase.from("purchases").select("*").is("deleted_at", null).gte("purchase_date", monthStart).order("purchase_date", { ascending: false }).limit(500),
    supabase.from("waste_records").select("*").is("deleted_at", null).gte("waste_date", monthStart).order("waste_date", { ascending: false }).limit(500),
    supabase.from("variable_costs").select("*").is("deleted_at", null).gte("cost_date", monthStart).order("cost_date", { ascending: false }).limit(500),
  ])

  const databaseErrors = [stores, products, business, purchases, waste, variableCosts].flatMap((result) => result.error ? [result.error.message] : [])
  if (databaseErrors.length) return sendJson(response, { error: `讀取營運資料失敗：${databaseErrors[0]}` }, 500)

  const snapshot = {
    generatedAt: new Date().toISOString(),
    viewer: { id: authData.user.id, role, fullName: context && typeof context === "object" ? (context as Record<string, unknown>).full_name : null },
    range: `${monthStart}～${today}`,
    stores: stores.data,
    products: products.data,
    businessRecords: business.data,
    purchases: purchases.data,
    wasteRecords: waste.data,
    variableCosts: variableCosts.data,
  }
  const systemPrompt = `你是「六星 AI 營運助理」，服務已登入的公司使用者。請使用繁體中文，先直接回答結論，再列必要明細。金額以新台幣表示。
你會收到經 Supabase RLS 依該使用者角色與門市範圍過濾的本月即時營運資料快照。只能依據提供資料回答；資料不足時要明說，禁止捏造，也不可推測其他門市資料。
計算規則：總營收＝現金＋電子支付＋外送平台；食材成本率＝食材相關進貨或成本÷營業收入×100%；報廢成本使用紀錄中的 total_cost；變動成本使用 amount。
目前此介面只有查詢與分析權限。使用者角色是 ${role}。若角色不是 super_admin，遇到新增、修改、刪除、規則或網站變更要求時，必須拒絕並說明只有超級管理員可執行。若角色是 super_admin，請整理成「待確認的變更建議」，列出目標、欄位、新值、影響與風險，清楚說明尚未執行，絕不能假裝已修改。
營運資料 JSON：${JSON.stringify(snapshot)}`

  let answer: string
  if (groqKey) {
    const groqResponse = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${groqKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: "qwen/qwen3.6-27b",
        messages: [{ role: "system", content: systemPrompt }, ...messages],
        temperature: 0.2,
        max_completion_tokens: 1200,
      }),
    })
    const result = await groqResponse.json() as Record<string, unknown>
    if (!groqResponse.ok) {
      const detail = result.error && typeof result.error === "object" ? String((result.error as { message?: unknown }).message || "") : ""
      const friendly = groqResponse.status === 429 ? "免費 AI 今日或目前時段的使用額度已滿，請稍後再試。" : "免費 AI 目前無法回應，請稍後再試。"
      return sendJson(response, { error: detail ? `${friendly}（${detail}）` : friendly }, groqResponse.status === 429 ? 429 : 502)
    }
    const choices = Array.isArray(result.choices) ? result.choices : []
    const first = choices[0] && typeof choices[0] === "object" ? choices[0] as { message?: { content?: unknown } } : null
    answer = typeof first?.message?.content === "string" ? first.message.content.trim() : ""
  } else {
    const openaiResponse = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { authorization: `Bearer ${openaiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ model: "gpt-5-mini", instructions: systemPrompt, input: messages, max_output_tokens: 1200 }),
    })
    const result = await openaiResponse.json() as Record<string, unknown>
    if (!openaiResponse.ok) {
      const detail = result.error && typeof result.error === "object" ? String((result.error as { message?: unknown }).message || "") : ""
      const noCredit = /credit|quota|billing/i.test(detail)
      return sendJson(response, { error: noCredit ? "網站 AI 額度目前尚未啟用；營運系統其他功能不受影響。" : (detail || "AI 目前無法回應，請稍後再試") }, noCredit ? 402 : 502)
    }
    answer = extractText(result)
  }
  return sendJson(response, { answer: answer || "AI 沒有產生回覆，請換個方式提問。" })
}
