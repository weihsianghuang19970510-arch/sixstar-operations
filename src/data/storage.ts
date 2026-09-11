export function readJSON<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

export function writeJSON<T>(key: string, value: T, eventName?: string): void {
  if (typeof window === "undefined") return
  window.localStorage.setItem(key, JSON.stringify(value))
  if (eventName) window.dispatchEvent(new CustomEvent(eventName))
}

export function subscribeStorage(key: string, eventName: string, callback: () => void): () => void {
  if (typeof window === "undefined") return () => {}
  const customHandler = () => callback()
  const storageHandler = (event: StorageEvent) => {
    if (event.key === key) callback()
  }
  window.addEventListener(eventName, customHandler)
  window.addEventListener("storage", storageHandler)
  return () => {
    window.removeEventListener(eventName, customHandler)
    window.removeEventListener("storage", storageHandler)
  }
}
