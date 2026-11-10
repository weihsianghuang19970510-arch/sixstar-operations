import { useEffect, useMemo, useRef, useState } from "react"

function readRootNumber(name: string, fallback: number) {
  if (typeof document === "undefined") return fallback
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  const value = Number(raw.replace("ms", ""))
  return Number.isFinite(value) ? value : fallback
}

function datasetOn(name: keyof DOMStringMap, fallback = true) {
  if (typeof document === "undefined") return fallback
  const value = document.documentElement.dataset[name]
  return value == null ? fallback : value === "on"
}

export function useReplayOnView(dependencyKey = "") {
  const ref = useRef<HTMLDivElement | null>(null)
  const [cycle, setCycle] = useState(0)
  const armed = useRef(true)
  const lastRun = useRef(0)
  const dependency = useMemo(() => dependencyKey, [dependencyKey])

  useEffect(() => {
    const node = ref.current
    if (!node || !datasetOn("replayOnView", true) || typeof IntersectionObserver === "undefined")
      return
    const threshold = Math.max(
      0.05,
      Math.min(0.95, readRootNumber("--motion-view-threshold", 0.35)),
    )
    const cooldown = Math.max(0, readRootNumber("--motion-replay-cooldown", 320))
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= threshold && armed.current) {
            const now = performance.now()
            if (now - lastRun.current >= cooldown) {
              lastRun.current = now
              armed.current = false
              setCycle((v) => v + 1)
            }
          } else if (!entry.isIntersecting || entry.intersectionRatio < threshold * 0.45) {
            armed.current = true
          }
        }
      },
      { threshold: [0, threshold * 0.45, threshold, Math.min(1, threshold + 0.15)] },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!dependency || !datasetOn("replayOnDataChange", true)) return
    setCycle((v) => v + 1)
  }, [dependency])

  return { ref, cycle }
}
