import { useEffect, useState } from "react"
import { AlertTriangle, CheckCircle2 } from "lucide-react"
import { SYSTEM_NOTICE_EVENT, type NoticeDetail } from "../lib/systemNotice"

export function SystemNoticeCenter() {
  const [notice, setNotice] = useState<(NoticeDetail & { id: number }) | null>(null)
  useEffect(() => {
    let timer = 0
    const receive = (event: Event) => {
      const detail = (event as CustomEvent<NoticeDetail>).detail
      window.clearTimeout(timer)
      setNotice({ ...detail, id: Date.now() })
      const configured = parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue("--motion-toast"),
      )
      const duration =
        Number.isFinite(configured) && configured > 600
          ? configured
          : detail.tone === "error"
            ? 2800
            : 2200
      timer = window.setTimeout(() => setNotice(null), duration)
    }
    window.addEventListener(SYSTEM_NOTICE_EVENT, receive)
    return () => {
      window.removeEventListener(SYSTEM_NOTICE_EVENT, receive)
      window.clearTimeout(timer)
    }
  }, [])
  if (!notice) return null
  const success = notice.tone === "success"
  return (
    <div
      className="pointer-events-none fixed inset-0 z-[100] flex items-center justify-center p-5"
      role="status"
      aria-live="polite"
    >
      <div
        key={notice.id}
        className={`system-notice-enter flex max-w-md items-center gap-3 rounded-xl border bg-[#080808]/95 px-6 py-5 shadow-2xl backdrop-blur-xl ${success ? "border-white/20 text-white" : "border-zinc-600 text-zinc-200"}`}
      >
        {success ? (
          <CheckCircle2 size={22} className="shrink-0" />
        ) : (
          <AlertTriangle size={22} className="shrink-0" />
        )}
        <span className="text-sm font-medium leading-6">{notice.message}</span>
      </div>
    </div>
  )
}
