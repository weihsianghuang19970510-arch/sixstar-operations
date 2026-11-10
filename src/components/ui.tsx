import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react"

export const inputClass =
  "app-form-text h-11 w-full rounded-md border border-zinc-800 bg-black px-4 text-sm text-white outline-none transition focus:border-zinc-500 focus:ring-1 focus:ring-white/10 disabled:cursor-not-allowed disabled:opacity-50"

export function PageHead({
  eyebrow,
  title,
  text,
  children,
}: {
  eyebrow: string
  title: string
  text: string
  children?: ReactNode
}) {
  return (
    <div className="page-head flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        <div className="text-[10px] font-medium tracking-[0.2em] text-zinc-400">{eyebrow}</div>
        <h1 className="app-page-title mt-2 break-words text-3xl font-semibold tracking-tight text-white">
          {title}
        </h1>
        {text && <p className="mt-2 max-w-3xl text-sm leading-6 text-zinc-400">{text}</p>}
      </div>
      {children && <div className="page-head-actions flex min-w-0 flex-wrap gap-2">{children}</div>}
    </div>
  )
}

export function PrimaryButton(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={`app-primary-button app-button-text inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-zinc-800 bg-black px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-50 ${props.className ?? ""}`}
    />
  )
}

export function SecondaryButton(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={`app-secondary-button app-button-text inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-zinc-800 bg-black px-4 py-2 text-sm text-zinc-300 transition hover:border-zinc-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-50 ${props.className ?? ""}`}
    />
  )
}

export function DangerButton(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={`app-danger-button app-button-text inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-red-500/30 bg-black px-4 py-2 text-sm font-medium text-red-400 transition hover:border-red-400/60 hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50 ${props.className ?? ""}`}
    />
  )
}

export function Panel({
  title,
  subtitle,
  className = "",
  children,
}: {
  title?: string
  subtitle?: string
  className?: string
  children: ReactNode
}) {
  return (
    <section
      className={`premium-panel overflow-hidden rounded-lg border border-zinc-800 bg-[#080808] ${className}`}
    >
      {title && (
        <div className="border-b border-zinc-800 px-5 py-4">
          <h2 className="app-section-title font-medium text-white">{title}</h2>
          {subtitle && <p className="mt-1 text-xs leading-5 text-zinc-400">{subtitle}</p>}
        </div>
      )}
      {children}
    </section>
  )
}

export function Field({
  label,
  wide = false,
  children,
  hint,
}: {
  label: string
  wide?: boolean
  children: ReactNode
  hint?: string
}) {
  return (
    <label className={wide ? "block md:col-span-2" : "block"}>
      <span className="mb-2 block text-xs font-medium text-zinc-300">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs leading-5 text-zinc-400">{hint}</span>}
    </label>
  )
}

export function Tabs({
  items,
  active,
  onChange,
}: {
  items: Array<{ id: string; label: string }>
  active: string
  onChange: (id: string) => void
}) {
  return (
    <div
      className="app-tabs mt-7 flex min-h-[54px] w-full max-w-full flex-wrap items-center gap-y-1 border-b border-zinc-800 bg-transparent p-1"
      aria-label="頁面分類"
    >
      {items.map((item) => (
        <button
          type="button"
          key={item.id}
          aria-pressed={active === item.id}
          onClick={() => onChange(item.id)}
          className={`app-button-text relative min-h-11 min-w-[76px] flex-1 whitespace-nowrap border border-transparent bg-transparent px-4 py-2 text-sm leading-none transition ${active === item.id ? "app-tab-active filter-active text-white" : "text-zinc-500 hover:text-white"}`}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}

export function EmptyState({ text }: { text: string }) {
  return <div className="px-6 py-16 text-center text-sm text-zinc-500">{text}</div>
}

export function StatPill({
  value,
  tone = "neutral",
}: {
  value: string
  tone?: "neutral" | "good" | "warn" | "bad"
}) {
  const cls =
    tone === "good"
      ? "border-green-500/30 bg-green-500/10 text-green-400"
      : tone === "bad"
        ? "border-red-500/30 bg-red-500/10 text-red-400"
        : "border-zinc-800 bg-black text-zinc-300"
  return (
    <span className={`inline-flex rounded border px-2 py-1 text-[11px] font-medium ${cls}`}>
      {value}
    </span>
  )
}

export function AnimatedValue({
  value,
  duration = 420,
  enabled = true,
  formatter = (v) => String(Math.round(v)),
  className = "",
}: {
  value: number
  duration?: number
  enabled?: boolean
  formatter?: (value: number) => string
  className?: string
}) {
  const previous = useRef(value)
  const [display, setDisplay] = useState(value)
  useEffect(() => {
    if (!enabled || duration <= 0) {
      previous.current = value
      setDisplay(value)
      return
    }
    const from = previous.current,
      delta = value - from,
      start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration),
        eased = 1 - Math.pow(1 - t, 3)
      setDisplay(from + delta * eased)
      if (t < 1) raf = requestAnimationFrame(tick)
      else previous.current = value
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, duration, enabled])
  return <span className={className}>{formatter(display)}</span>
}
