import { useEffect, useRef, useState } from "react"
import { Bot, LoaderCircle, Send, Sparkles, X } from "lucide-react"
import { supabase } from "../lib/supabase"

type Message = { role: "user" | "assistant"; content: string }

const starters = ["整理本月營運重點", "哪間門市營收最高？", "分析本月食材與報廢成本"]

export default function OwnerAssistant({ isSuperAdmin }: { isSuperAdmin: boolean }) {
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState("")
  const [sending, setSending] = useState(false)
  const [messages, setMessages] = useState<Message[]>([
    { role: "assistant", content: "老闆您好，我可以讀取本月營收、進貨、報廢、變動成本與品項設定，協助查詢、核算與找出異常。" },
  ])
  const endRef = useRef<HTMLDivElement>(null)
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }) }, [messages, sending])

  const send = async (preset?: string) => {
    const content = (preset ?? input).trim()
    if (!content || sending) return
    const next = [...messages, { role: "user" as const, content }]
    setMessages(next)
    setInput("")
    setSending(true)
    try {
      const { data } = await supabase!.auth.getSession()
      const token = data.session?.access_token
      if (!token) throw new Error("登入已失效，請重新登入")
      const response = await fetch("/api/owner-assistant", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ messages: next.slice(-10) }),
      })
      const payload = await response.json() as { answer?: string; error?: string }
      if (!response.ok) throw new Error(payload.error || "AI 回覆失敗")
      setMessages((current) => [...current, { role: "assistant", content: payload.answer || "沒有收到回覆" }])
    } catch (error) {
      setMessages((current) => [...current, { role: "assistant", content: `目前無法完成：${error instanceof Error ? error.message : "未知錯誤"}` }])
    } finally {
      setSending(false)
    }
  }

  return <>
    <button type="button" className="owner-ai-launcher" onClick={() => setOpen(true)} aria-label="開啟六星 AI 營運助理">
      <Sparkles size={19}/><span>AI 助理</span>
    </button>
    {open && <div className="owner-ai-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false) }}>
      <section className="owner-ai-panel" role="dialog" aria-modal="true" aria-label="六星 AI 營運助理">
        <header className="owner-ai-header">
          <div className="owner-ai-icon"><Bot size={20}/></div>
          <div><div className="owner-ai-title">六星 AI 營運助理</div><div className="owner-ai-owner">{isSuperAdmin ? "已驗證超級管理員 · 可提出系統變更" : "已驗證使用者 · 依原有權限查詢"}</div></div>
          <button type="button" className="owner-ai-close" onClick={() => setOpen(false)} aria-label="關閉"><X size={19}/></button>
        </header>
        <div className="owner-ai-messages">
          {messages.map((message, index) => <div key={index} className={`owner-ai-message ${message.role}`}><div>{message.content}</div></div>)}
          {sending && <div className="owner-ai-message assistant"><div className="owner-ai-thinking"><LoaderCircle size={15}/>正在查詢與計算…</div></div>}
          <div ref={endRef}/>
        </div>
        {messages.length < 3 && <div className="owner-ai-starters">{starters.map((starter) => <button type="button" key={starter} onClick={() => void send(starter)}>{starter}</button>)}</div>}
        <div className="owner-ai-compose">
          <textarea value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void send() } }} placeholder="例如：比較各門市本月營收與成本…" rows={2}/>
          <button type="button" onClick={() => void send()} disabled={!input.trim() || sending} aria-label="送出"><Send size={18}/></button>
        </div>
        <div className="owner-ai-notice">{isSuperAdmin ? "完整變更僅限超級管理員，執行前仍會要求確認。" : "AI 僅能依你的門市與模組權限查詢，不可修改資料。"}</div>
      </section>
    </div>}
  </>
}
