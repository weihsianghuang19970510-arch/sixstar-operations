import { useCallback, type Dispatch, type SetStateAction } from "react"

export type NoticeTone = "success" | "error"
export type NoticeDetail = { message: string; tone: NoticeTone }
export const SYSTEM_NOTICE_EVENT = "sixstar-system-notice"

function toneFor(message: string): NoticeTone {
  return /失敗|錯誤|沒有|無法|不可|找不到|尚未設定|必須|至少|請選擇|請輸入|請填寫/.test(message)
    ? "error"
    : "success"
}

export function showSystemNotice(message: string, tone: NoticeTone = toneFor(message)) {
  if (!message.trim() || typeof window === "undefined") return
  window.dispatchEvent(
    new CustomEvent<NoticeDetail>(SYSTEM_NOTICE_EVENT, {
      detail: { message: message.replace(/^✓\s*/, ""), tone },
    }),
  )
}

export function useSystemNoticeState(): [string, Dispatch<SetStateAction<string>>] {
  const setMessage = useCallback<Dispatch<SetStateAction<string>>>((next) => {
    const value = typeof next === "function" ? next("") : next
    if (value) queueMicrotask(() => showSystemNotice(value))
  }, [])
  return ["", setMessage]
}
