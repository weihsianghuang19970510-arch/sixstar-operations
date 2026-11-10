import { useEffect, useMemo, useState } from "react"
import { ReplayOnView } from "./ReplayOnView"
import type { TrendPoint } from "../types/domain"

function maxOf(values: number[]): number {
  return Math.max(1, ...values)
}
function dataKey(values: unknown[]) {
  return JSON.stringify(values)
}

export interface RankBarRow {
  label: string
  value: number
  secondary?: string
  dotColor?: string
  barColor?: string
  valueTone?: "neutral" | "signed"
}

export function AnimatedRevenueChart({
  data,
  valueFormatter,
  flowMs = 3200,
  spacing = 0.5,
}: {
  data: TrendPoint[]
  valueFormatter: (value: number) => string
  flowMs?: number
  spacing?: number
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches,
  )
  useEffect(() => {
    const media = window.matchMedia("(max-width: 639px)")
    const update = () => setIsMobile(media.matches)
    update()
    media.addEventListener("change", update)
    return () => media.removeEventListener("change", update)
  }, [])
  const width = isMobile ? 360 : 920
  const height = isMobile ? 250 : 270
  const padX = isMobile ? 20 : 24
  const padTop = isMobile ? 24 : 22
  const padBottom = isMobile ? 34 : 36
  const values = data.map((point) => Math.max(0, point.revenue))
  const max = maxOf(values)

  const points = useMemo(
    () =>
      data.map((point, index) => {
        const x =
          padX +
          (data.length <= 1
            ? (width - padX * 2) / 2
            : index * ((width - padX * 2) / (data.length - 1)))
        const y =
          height - padBottom - (Math.max(0, point.revenue) / max) * (height - padTop - padBottom)
        return { x, y, point }
      }),
    [data, max],
  )

  const linePath = points
    .map((p, index) => `${index === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ")
  const areaPath = points.length
    ? `${linePath} L${points[points.length - 1].x.toFixed(1)},${(height - padBottom).toFixed(1)} L${points[0].x.toFixed(1)},${(height - padBottom).toFixed(1)} Z`
    : ""
  const dependencyKey = dataKey(data.map((p) => [p.label, p.revenue]))

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!data.length) return
    const rect = event.currentTarget.getBoundingClientRect()
    const x = Math.max(0, Math.min(rect.width, event.clientX - rect.left))
    const ratio = rect.width ? x / rect.width : 0
    const index = Math.max(0, Math.min(data.length - 1, Math.round(ratio * (data.length - 1))))
    setActiveIndex(index)
  }

  const active = activeIndex === null ? null : points[activeIndex]
  if (!data.length)
    return (
      <div className="flex h-[230px] items-center justify-center text-sm text-zinc-600">
        目前沒有營業資料
      </div>
    )

  return (
    <ReplayOnView dependencyKey={dependencyKey} className="relative w-full select-none">
      <div
        data-replay-surface="true"
        className="relative w-full"
        style={
          {
            "--motion-flow": `${Math.max(700, flowMs)}ms`,
            "--motion-flow-offset": `${Math.max(700, flowMs) * Math.max(0.1, Math.min(0.9, spacing))}ms`,
          } as React.CSSProperties
        }
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="block h-auto w-full"
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setActiveIndex(null)}
        >
          <defs>
            <linearGradient id="revenueArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#84cc16" stopOpacity="0.22" />
              <stop offset="72%" stopColor="#84cc16" stopOpacity="0.045" />
              <stop offset="100%" stopColor="#84cc16" stopOpacity="0" />
            </linearGradient>
            <pattern
              id="revenueDots"
              x="0"
              y="0"
              width="7"
              height="7"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="1.2" cy="1.2" r="0.72" fill="#84cc16" opacity="0.22" />
            </pattern>
            <filter id="revenueGlow" x="-35%" y="-35%" width="170%" height="170%">
              <feGaussianBlur stdDeviation="4.4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="revenueFlowGlow" x="-80%" y="-80%" width="260%" height="260%">
              <feGaussianBlur stdDeviation="7" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <clipPath id="revenueAreaClip">
              <path d={areaPath} />
            </clipPath>
          </defs>
          <g className="revenue-grid-lines" stroke="#18181b" strokeWidth="1">
            {[0, 1, 2, 3].map((i) => {
              const y = padTop + i * ((height - padTop - padBottom) / 3)
              return <line key={i} x1={padX} x2={width - padX} y1={y} y2={y} />
            })}
          </g>
          <path d={areaPath} className="revenue-area-enter" fill="url(#revenueArea)" />
          <rect
            x="0"
            y="0"
            width={width}
            height={height - padBottom}
            fill="url(#revenueDots)"
            clipPath="url(#revenueAreaClip)"
          />
          <path
            d={linePath}
            pathLength="1"
            className="revenue-glow-path"
            fill="none"
            stroke="#84cc16"
            strokeOpacity="0.32"
            strokeWidth="7"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#revenueGlow)"
          />
          <path
            d={linePath}
            pathLength="1"
            className="revenue-line-path"
            fill="none"
            stroke="#a3e635"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={linePath}
            pathLength="1"
            className="revenue-flow-path revenue-flow-primary"
            fill="none"
            stroke="#d9f99d"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#revenueFlowGlow)"
          />
          <path
            d={linePath}
            pathLength="1"
            className="revenue-flow-path revenue-flow-secondary"
            fill="none"
            stroke="#d9f99d"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#revenueFlowGlow)"
          />
          {active && (
            <>
              <line
                x1={active.x}
                x2={active.x}
                y1={padTop}
                y2={height - padBottom}
                stroke="#52525b"
                strokeWidth="1"
                strokeDasharray="4 5"
              />
              <circle
                cx={active.x}
                cy={active.y}
                r="4.5"
                fill="#000"
                stroke="#a3e635"
                strokeWidth="2"
              />
            </>
          )}
          {points.map((p, index) => {
            const show =
              data.length <= 9 ||
              index === 0 ||
              index === data.length - 1 ||
              index === Math.floor((data.length - 1) / 2) ||
              (data.length > 18 && index % Math.ceil(data.length / 5) === 0)
            return show ? (
              <text
                key={`${p.point.label}-${index}`}
                x={p.x}
                y={height - 9}
                textAnchor={index === 0 ? "start" : index === data.length - 1 ? "end" : "middle"}
                style={{ fontSize: "var(--font-chart)" }}
                fill="#71717a"
              >
                {p.point.label}
              </text>
            ) : null
          })}
        </svg>
        {active && (
          <div
            className="dropdown-enter pointer-events-none absolute top-4 z-10 min-w-[132px] rounded-md border border-zinc-700 bg-black/95 px-3 py-2 shadow-2xl backdrop-blur"
            style={{
              left: `${Math.min(78, Math.max(3, (active.x / width) * 100))}%`,
              transform: "translateX(-50%)",
            }}
          >
            <div className="text-[11px] text-zinc-500">{active.point.label}</div>
            <div className="mt-1 text-sm font-semibold text-white">
              {valueFormatter(active.point.revenue)}
            </div>
          </div>
        )}
      </div>
    </ReplayOnView>
  )
}

export function LineChart({
  data,
  keys = ["revenue"],
}: {
  data: TrendPoint[]
  keys?: Array<"revenue" | "profit" | "expenses">
}) {
  const width = 760,
    height = 240,
    pad = 28
  const max = maxOf(data.flatMap((point) => keys.map((key) => Math.max(0, point[key]))))
  const colors: Record<string, string> = {
    revenue: "#ffffff",
    profit: "#22c55e",
    expenses: "#737373",
  }
  const pathFor = (key: "revenue" | "profit" | "expenses") =>
    data
      .map((point, index) => {
        const x = pad + (data.length <= 1 ? 0 : index * ((width - pad * 2) / (data.length - 1)))
        const y = height - pad - (Math.max(0, point[key]) / max) * (height - pad * 2)
        return `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`
      })
      .join(" ")
  return (
    <ReplayOnView dependencyKey={dataKey(data.map((p) => [p.label, ...keys.map((k) => p[k])]))}>
      <div data-replay-surface="true" className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="min-w-[620px] w-full">
          <g stroke="#262626" strokeWidth="1">
            {[0, 1, 2, 3, 4].map((i) => {
              const y = pad + i * ((height - pad * 2) / 4)
              return <line key={i} x1={pad} x2={width - pad} y1={y} y2={y} />
            })}
          </g>
          {keys.map((key) => (
            <path
              key={key}
              d={pathFor(key)}
              className="revenue-line-path"
              pathLength="1"
              fill="none"
              stroke={colors[key]}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          {data.map((point, index) => {
            const x = pad + (data.length <= 1 ? 0 : index * ((width - pad * 2) / (data.length - 1)))
            return (
              <text
                key={`${point.label}-${index}`}
                x={x}
                y={height - 5}
                textAnchor="middle"
                style={{ fontSize: "var(--font-chart)" }}
                fill="#737373"
              >
                {point.label}
              </text>
            )
          })}
        </svg>
      </div>
    </ReplayOnView>
  )
}

export function RankBarChart({ rows }: { rows: RankBarRow[] }) {
  const max = maxOf(rows.map((row) => Math.abs(row.value)))
  if (!rows.length)
    return <div className="py-10 text-center text-sm text-zinc-600">目前沒有資料</div>
  return (
    <ReplayOnView dependencyKey={dataKey(rows.map((r) => [r.label, r.value]))}>
      <div data-replay-surface="true" className="space-y-4">
        {rows.map((row, index) => {
          const width = `${Math.max(2, (Math.abs(row.value) / max) * 100)}%`,
            barColor = row.barColor ?? (row.value >= 0 ? "#22c55e" : "#ef4444"),
            signed = row.valueTone === "signed",
            valueClass = signed
              ? row.value > 0
                ? "text-green-400"
                : row.value < 0
                  ? "text-red-400"
                  : "text-zinc-400"
              : "text-zinc-100"
          return (
            <div
              key={`${row.label}-${row.value}`}
              className="rank-row-enter"
              style={{ animationDelay: `calc(var(--motion-stagger) * ${Math.min(index, 8)})` }}
            >
              <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ background: row.dotColor ?? barColor }}
                  />
                  <span title={row.label} className="truncate text-zinc-200">
                    {row.label}
                  </span>
                </div>
                <span className={`shrink-0 tabular-nums ${valueClass}`}>
                  {row.secondary ?? Math.round(row.value).toLocaleString()}
                </span>
              </div>
              <div className="rank-track h-2 overflow-hidden rounded-full bg-zinc-900">
                <div
                  className="rank-bar-fill h-full rounded-full"
                  style={{
                    width,
                    background: barColor,
                    animationDelay: `calc(var(--motion-stagger) * ${Math.min(index, 8)})`,
                  }}
                />
              </div>
            </div>
          )
        })}
      </div>
    </ReplayOnView>
  )
}

export function ProfitColumnChart({ rows }: { rows: RankBarRow[] }) {
  const max = maxOf(rows.map((row) => Math.abs(row.value)))
  if (!rows.length)
    return <div className="py-10 text-center text-sm text-zinc-600">目前沒有資料</div>
  return (
    <ReplayOnView dependencyKey={dataKey(rows.map((r) => [r.label, r.value]))}>
      <div data-replay-surface="true">
        <div className="grid min-h-[280px] grid-cols-[repeat(auto-fit,minmax(58px,1fr))] items-end gap-3 border-b border-zinc-800 px-1 pb-0 pt-12 sm:gap-5">
          {rows.map((row, index) => {
            const height = `${Math.max(4, (Math.abs(row.value) / max) * 100)}%`,
              barColor = row.value >= 0 ? "#22c55e" : "#ef4444"
            return (
              <div
                key={`${row.label}-${row.value}`}
                className="flex h-[230px] min-w-0 flex-col justify-end"
                title={`${row.label} ${row.secondary ?? row.value}`}
              >
                <div
                  className={`profit-value-label app-chart-label relative z-10 mb-2 overflow-visible whitespace-nowrap text-center text-[10px] tabular-nums ${row.value > 0 ? "text-green-400" : row.value < 0 ? "text-red-400" : "text-zinc-500"}`}
                >
                  {row.secondary?.split("·")[0]?.trim() ?? Math.round(row.value).toLocaleString()}
                </div>
                <div className="flex h-[190px] items-end justify-center">
                  <div
                    className="profit-column w-full max-w-[54px] rounded-t-[4px]"
                    style={{
                      height,
                      background: barColor,
                      animationDelay: `calc(var(--motion-stagger) * ${Math.min(index, 10)})`,
                    }}
                  />
                </div>
                <div className="app-chart-label mt-2 flex items-center justify-center gap-1.5 text-[10px] text-zinc-500">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ background: row.dotColor ?? "#a1a1aa" }}
                  />
                  <span>{String(index + 1).padStart(2, "0")}</span>
                </div>
              </div>
            )
          })}
        </div>
        <div className="mt-5 grid gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((row, index) => (
            <div
              key={`legend-${row.label}`}
              className="legend-enter flex items-center justify-between gap-3 text-xs"
              style={{ animationDelay: `calc(var(--motion-stagger) * ${Math.min(index, 10)})` }}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: row.dotColor ?? "#a1a1aa" }}
                />
                <span className="shrink-0 text-zinc-600">{String(index + 1).padStart(2, "0")}</span>
                <span className="truncate text-zinc-300" title={row.label}>
                  {row.label}
                </span>
              </div>
              <span
                className={`shrink-0 tabular-nums ${row.value > 0 ? "text-green-400" : row.value < 0 ? "text-red-400" : "text-zinc-500"}`}
              >
                {row.secondary?.split("·")[0]?.trim() ?? Math.round(row.value).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </div>
    </ReplayOnView>
  )
}

export function DonutChart({
  items,
  centerLabel,
}: {
  items: Array<{ label: string; value: number; color: string }>
  centerLabel: string
}) {
  const total = items.reduce((sum, item) => sum + Math.max(0, item.value), 0)
  let cursor = 0
  const stops = items
    .map((item) => {
      const start = total ? (cursor / total) * 100 : 0
      cursor += Math.max(0, item.value)
      const end = total ? (cursor / total) * 100 : 0
      return `${item.color} ${start}% ${end}%`
    })
    .join(", ")
  return (
    <ReplayOnView dependencyKey={dataKey(items.map((i) => [i.label, i.value]))}>
      <div
        data-replay-surface="true"
        className="grid gap-5 sm:grid-cols-[180px_1fr] sm:items-center"
      >
        <div
          className="donut-enter relative mx-auto h-40 w-40 rounded-full"
          style={{ background: total ? `conic-gradient(${stops})` : "#262626" }}
        >
          <div className="absolute inset-5 flex items-center justify-center rounded-full bg-[#050505] text-center text-xs font-medium text-zinc-300">
            {centerLabel}
          </div>
        </div>
        <div className="space-y-3">
          {items.map((item, index) => (
            <div
              key={item.label}
              className="legend-enter flex items-center justify-between gap-3 text-sm"
              style={{ animationDelay: `calc(var(--motion-stagger) * ${Math.min(index, 10)})` }}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: item.color }}
                />
                <span title={item.label} className="truncate text-zinc-400">
                  {item.label}
                </span>
              </div>
              <span className="shrink-0 tabular-nums text-zinc-200">
                {total ? `${((item.value / total) * 100).toFixed(1)}%` : "0%"}
              </span>
            </div>
          ))}
        </div>
      </div>
    </ReplayOnView>
  )
}
