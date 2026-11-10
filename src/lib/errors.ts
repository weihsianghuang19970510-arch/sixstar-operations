export function errorMessage(error: unknown, fallback = "操作失敗"): string {
  if (error instanceof Error && error.message.trim()) return error.message
  if (error && typeof error === "object") {
    const value = error as { message?: unknown; details?: unknown; hint?: unknown; code?: unknown }
    const message = typeof value.message === "string" ? value.message.trim() : ""
    const details = typeof value.details === "string" ? value.details.trim() : ""
    const hint = typeof value.hint === "string" ? value.hint.trim() : ""
    const combined = [message, details, hint]
      .filter(Boolean)
      .filter((part, index, list) => list.indexOf(part) === index)
      .join("；")
    if (combined) return combined
  }
  if (typeof error === "string" && error.trim()) return error.trim()
  return fallback
}
