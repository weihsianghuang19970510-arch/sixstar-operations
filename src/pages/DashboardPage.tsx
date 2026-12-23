import { useEffect, useMemo, useRef, useState } from "react"
import { CalendarRange, ChevronDown, TrendingDown, TrendingUp } from "lucide-react"
import PurchaseBreakdown from "../components/PurchaseBreakdown"
import type { PurchaseCostBucket } from "../types/domain"
import {
  AnimatedRevenueChart,
  DonutChart,
  ProfitColumnChart,
  RankBarChart,
} from "../components/charts"
import { AnimatedValue, Panel, StatPill, inputClass } from "../components/ui"
import { dashboardBundle } from "../data/analytics"
import { subscribeBusinessRecords } from "../data/businessRecords"
import { subscribeEmployees } from "../data/employees"
import { subscribeFixedCosts } from "../data/fixedCosts"
import { subscribePurchases } from "../data/purchases"
import { subscribeSchedules } from "../data/schedules"
import { subscribeAttendance } from "../data/attendance"
import { getSettings, getStores, subscribeSettings } from "../data/settings"
import { subscribeVariableCosts } from "../data/variableCosts"
import { subscribeWaste } from "../data/waste"
import {
  DEFAULT_SETTINGS,
  formatMoney,
  formatPercent,
  todayLocalISO,
  type DateRange,
  type KpiId,
  type Store,
  type TrendPoint,
} from "../types/domain"

type PeriodMode = "today" | "week" | "month" | "custom"
type ScopeMode = "all" | "single"

function iso(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
function todayRange(): DateRange {
  const s = todayLocalISO()
  return { start: s, end: s }
}
function weekRange(): DateRange {
  const now = new Date(),
    day = (now.getDay() + 6) % 7,
    start = new Date(now)
  start.setDate(now.getDate() - day)
  return { start: iso(start), end: iso(now) }
}
function monthRange(): DateRange {
  const now = new Date()
  return {
    start: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`,
    end: iso(now),
  }
}
function oneDay(range: DateRange) {
  return range.start === range.end
}
const activeBtn = (active: boolean) =>
  `filter-choice relative border-0 bg-transparent px-4 py-2.5 text-sm transition-colors ${active ? "filter-active text-white" : "text-zinc-500 hover:text-white"}`
const storeDotPalette = [
  "#fbbf24",
  "#60a5fa",
  "#a78bfa",
  "#34d399",
  "#fb7185",
  "#f97316",
  "#38bdf8",
  "#e879f9",
]

export default function DashboardPage() {
  const [periodMode, setPeriodMode] = useState<PeriodMode>("today")
  const [range, setRange] = useState<DateRange>(todayRange())
  const [scopeMode, setScopeMode] = useState<ScopeMode>("all")
  const [singleStoreId, setSingleStoreId] = useState("")
  const [stores, setStores] = useState<Store[]>([])
  const [loading, setLoading] = useState(true)
  const [failure, setFailure] = useState(false)
  const [detail, setDetail] = useState<PurchaseCostBucket | "all" | null>(null)
  const detailRef = useRef<HTMLElement>(null)
  const openCost = (kind: PurchaseCostBucket | "all") => {
    setDetail(kind)
    requestAnimationFrame(() => detailRef.current?.scrollIntoView({ block: "nearest" }))
  }
  const [bundle, setBundle] = useState<Awaited<ReturnType<typeof dashboardBundle>> | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)
  const [uiSettings, setUiSettings] = useState(DEFAULT_SETTINGS.dashboardUi)
  const initializedPeriod = useRef(false)

  useEffect(() => {
    let active = true
    const loadStores = async () => {
      const [list, appSettings] = await Promise.all([getStores(), getSettings()])
      if (!active) return
      setStores(list)
      setUiSettings(appSettings.dashboardUi)
      setSingleStoreId((current) =>
        current && list.some((s) => s.id === current) ? current : (list[0]?.id ?? ""),
      )
      if (!initializedPeriod.current) {
        initializedPeriod.current = true
        const mode = appSettings.dashboardUi.defaultPeriod
        setPeriodMode(mode)
        setRange(mode === "today" ? todayRange() : mode === "week" ? weekRange() : monthRange())
      }
    }
    void loadStores()
    const unsubscribeSettings = subscribeSettings(() => {
      void loadStores()
      setRefreshTick((v) => v + 1)
    })
    return () => {
      active = false
      unsubscribeSettings()
    }
  }, [])

  useEffect(() => {
    const refresh = () => setRefreshTick((v) => v + 1)
    const unsubscribers = [
      subscribeBusinessRecords(refresh),
      subscribePurchases(refresh),
      subscribeFixedCosts(refresh),
      subscribeEmployees(refresh),
      subscribeSchedules(refresh),
      subscribeAttendance(refresh),
      subscribeVariableCosts(refresh),
      subscribeWaste(refresh),
    ]
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh()
    }
    window.addEventListener("focus", refresh)
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      unsubscribers.forEach((unsubscribe) => unsubscribe())
      window.removeEventListener("focus", refresh)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [])

  const effectiveStores = useMemo(
    () => (scopeMode === "all" ? [] : singleStoreId ? [singleStoreId] : []),
    [scopeMode, singleStoreId],
  )

  useEffect(() => {
    let active = true
    setLoading(true)
    setFailure(false)
    void dashboardBundle(range, effectiveStores, null)
      .then((data) => {
        if (active) setBundle(data)
      })
      .catch(() => {
        if (active) { setBundle(null); setFailure(true) }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [range, effectiveStores, refreshTick])

  const applyPeriod = (mode: PeriodMode) => {
    setPeriodMode(mode)
    if (mode === "today") setRange(todayRange())
    if (mode === "week") setRange(weekRange())
    if (mode === "month") setRange(monthRange())
  }

  const summary = bundle?.summary
  const settings = bundle?.settings
  const storeRows = bundle?.storesData ?? []
  const isSingleDay = oneDay(range)
  const isToday = isSingleDay && range.start === todayLocalISO()
  const periodWord = isToday ? "今日" : isSingleDay ? "單日" : "期間"
  const periodLabel =
    periodMode === "today"
      ? "今日"
      : periodMode === "week"
        ? "本週"
        : periodMode === "month"
          ? "本月"
          : "自訂日期"
  const selectedStoreName =
    scopeMode === "single"
      ? (stores.find((s) => s.id === singleStoreId)?.name ?? "單店")
      : "全部門市"
  const sortedStoreRows = useMemo(
    () => [...storeRows].sort((a, b) => b.revenue - a.revenue),
    [storeRows],
  )
  const profitSortedRows = useMemo(
    () => [...storeRows].sort((a, b) => b.profit - a.profit),
    [storeRows],
  )

  const chartData = useMemo<TrendPoint[]>(() => {
    const points = bundle?.trendPoints ?? []
    if (!isSingleDay || points.length !== 1) return points
    const current = points[0]
    const endLabel = isToday
      ? `${String(new Date().getHours()).padStart(2, "0")}:${String(new Date().getMinutes()).padStart(2, "0")}`
      : "23:59"
    return [
      { label: "00:00", revenue: 0, profit: 0, expenses: 0 },
      { ...current, label: endLabel },
    ]
  }, [bundle?.trendPoints, isSingleDay, isToday])

  const kpis =
    summary && settings
      ? (() => {
          const map: Record<
            KpiId,
            {
              label: string
              value: number
              percent: number | null
              suffix: string
              profit: boolean
              format?: "money" | "quantity"
            }
          > = {
            revenue: {
              label: `${periodWord}收入`,
              value: summary.revenue,
              percent: null,
              suffix: "",
              profit: false,
            },
            foodCost: {
              label: "食材成本（含餐點包材）",
              value: summary.foodCost,
              percent: summary.foodCostRate,
              suffix: "占收入",
              profit: false,
            },
            packagingCost: {
              label: "包材成本",
              value: summary.packagingCost,
              percent: summary.packagingRate,
              suffix: "占收入",
              profit: false,
            },
            laborCost: {
              label: "人事成本",
              value: summary.laborCost,
              percent: summary.laborRate,
              suffix: "占收入",
              profit: false,
            },
            fixedCost: {
              label: isSingleDay ? "固定成本（日攤）" : "固定成本（分攤）",
              value: summary.fixedCost,
              percent: summary.fixedCostRate,
              suffix: "占收入",
              profit: false,
            },
            variableCost: {
              label: "變動成本",
              value: summary.variableCost,
              percent: summary.variableCostRate,
              suffix: "占收入",
              profit: false,
            },
            otherPurchases: {
              label: "其他進貨",
              value: summary.otherPurchases,
              percent: summary.revenue ? (summary.otherPurchases / summary.revenue) * 100 : 0,
              suffix: "占收入",
              profit: false,
            },
            totalExpenses: {
              label: `${periodWord}支出`,
              value: summary.totalExpenses,
              percent: summary.expenseRate,
              suffix: "占收入",
              profit: false,
            },
            profit: {
              label: `${periodWord}淨利`,
              value: summary.profit,
              percent: summary.profitRate,
              suffix: "淨利率",
              profit: true,
            },
            wasteAmount: {
              label: "報廢損耗",
              value: summary.wasteAmount,
              percent: summary.wasteRate,
              suffix: settings.wasteRatioBasis === "food_cost" ? "占食材成本" : "占收入",
              profit: false,
            },
            wasteQuantity: {
              label: "報廢數量",
              value: summary.wasteQuantity,
              percent: null,
              suffix: "",
              profit: false,
              format: "quantity",
            },
          }
          return settings.dashboardKpis.filter((id) => map[id]).map((id) => ({
            ...map[id], id,
            bucket: id === "foodCost" ? "food" as const : id === "packagingCost"
              ? "packaging" as const : id === "otherPurchases" ? "other" as const : null,
          }))
        })()
      : []

  const expenseItems = summary
    ? [
        { label: "純食材", value: summary.pureFoodCost, color: "#fbbf24" },
        { label: "包材", value: summary.packagingCost, color: "#60a5fa" },
        { label: "飲品", value: summary.drinkCost, color: "#22d3ee" },
        { label: "飲品包材", value: summary.drinkPackaging, color: "#818cf8" },
        { label: "其他進貨", value: summary.operatingPurchases, color: "#a78bfa" },
        { label: "人事", value: summary.laborCost, color: "#34d399" },
        { label: "固定成本", value: summary.fixedCost, color: "#fb7185" },
        { label: "變動成本", value: summary.variableCost, color: "#f97316" },
      ]
    : []

  const revenueChartRows =
    summary && settings
      ? sortedStoreRows.map((row, index) => ({
          label: row.storeName,
          value: row.revenue,
          secondary: formatMoney(row.revenue, settings.moneyDecimals),
          dotColor: storeDotPalette[index % storeDotPalette.length],
          barColor: "#22c55e",
          valueTone: "neutral" as const,
        }))
      : []

  const profitChartRows =
    summary && settings
      ? profitSortedRows.map((row, index) => ({
          label: row.storeName,
          value: row.profit,
          secondary: `${formatMoney(row.profit, settings.moneyDecimals)} · ${formatPercent(row.profitRate, settings.percentDecimals)}`,
          dotColor: storeDotPalette[index % storeDotPalette.length],
          barColor: row.profit >= 0 ? "#22c55e" : "#ef4444",
          valueTone: "signed" as const,
        }))
      : []

  const title = `${periodLabel}營業`

  return (
    <div className="dashboard-enter">
      {uiSettings.showRevenueTrend && (
        <section className="dashboard-hero relative overflow-hidden rounded-lg border border-zinc-800 bg-[#030303]">
          <div className="dashboard-scan pointer-events-none absolute inset-0" />
          <div className="relative border-b border-zinc-800 px-5 py-5 sm:px-6 sm:py-6">
            <div className="text-xs text-zinc-500">{title}</div>
            <div
              key={`${summary?.revenue ?? 0}-${range.start}-${range.end}-${selectedStoreName}`}
              className="app-trend-kpi-value money-pop mt-2 font-semibold tracking-tight text-white"
            >
              {loading || !settings || !summary ? (
                "—"
              ) : (
                <AnimatedValue
                  value={summary.revenue}
                  duration={settings.motion.kpiMs}
                  enabled={settings.motion.countUp}
                  formatter={(v) => formatMoney(v, settings.moneyDecimals)}
                />
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600">
              <span>{selectedStoreName}</span>
              <span className="text-zinc-800">•</span>
              <span>
                {range.start}
                {range.end !== range.start ? ` — ${range.end}` : ""}
              </span>
            </div>
          </div>
          <div className="relative px-4 pb-2 pt-4 sm:px-5">
            {loading || !settings ? (
              <div className="loading-sheen flex h-[240px] items-center justify-center text-sm text-zinc-600">
                正在更新營業趨勢...
              </div>
            ) : (
              <AnimatedRevenueChart
                data={chartData}
                flowMs={settings.motion.greenFlowMs}
                spacing={settings.motion.greenSpacing}
                valueFormatter={(value) => formatMoney(value, settings.moneyDecimals)}
              />
            )}
          </div>
        </section>
      )}

      <Panel
        className={`${uiSettings.showRevenueTrend ? "mt-5" : ""} dashboard-filter-panel dashboard-panel-enter query-transition`}
      >
        <div className="dashboard-filter-row dashboard-period-row grid grid-cols-4 items-center">
          <button
            onClick={() => applyPeriod("today")}
            className={activeBtn(periodMode === "today")}
          >
            今日
          </button>
          <button onClick={() => applyPeriod("week")} className={activeBtn(periodMode === "week")}>
            本週
          </button>
          <button
            onClick={() => applyPeriod("month")}
            className={activeBtn(periodMode === "month")}
          >
            本月
          </button>
          <button
            onClick={() => setPeriodMode("custom")}
            className={activeBtn(periodMode === "custom")}
          >
            自訂日期
          </button>
        </div>

        {periodMode === "custom" && (
          <div className="custom-range-enter grid gap-3 border-t border-zinc-800 p-4 sm:grid-cols-2 lg:max-w-[520px]">
            <div className="relative">
              <CalendarRange
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
              />
              <input
                className={`${inputClass} pl-9`}
                type="date"
                value={range.start}
                onChange={(e) => {
                  const start = e.target.value
                  setRange({ start, end: start > range.end ? start : range.end })
                }}
              />
            </div>
            <div className="relative">
              <CalendarRange
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
              />
              <input
                className={`${inputClass} pl-9`}
                type="date"
                value={range.end}
                onChange={(e) => {
                  const end = e.target.value
                  setRange({ start: end < range.start ? end : range.start, end })
                }}
              />
            </div>
          </div>
        )}

        <div className="dashboard-filter-row dashboard-scope-row grid grid-cols-2 items-center">
          <button onClick={() => setScopeMode("all")} className={activeBtn(scopeMode === "all")}>
            全部門市
          </button>
          <button
            onClick={() => setScopeMode("single")}
            className={activeBtn(scopeMode === "single")}
          >
            單店
          </button>
        </div>

        {scopeMode === "single" && (
          <div className="dashboard-filter-row dashboard-store-row store-picker-enter grid grid-cols-2 items-center sm:grid-cols-3 lg:grid-cols-4">
            {stores.map((s) => (
              <button
                key={s.id}
                onClick={() => setSingleStoreId(s.id)}
                className={activeBtn(singleStoreId === s.id)}
              >
                {s.name}
              </button>
            ))}
          </div>
        )}
      </Panel>

      {failure ? (
        <div role="alert" className="py-12 text-center text-sm text-red-300">
          營運資料載入失敗，請檢查網路。
          <button type="button" className="ml-3 underline" onClick={() => setRefreshTick((n) => n + 1)}>重試</button>
        </div>
      ) : loading || !bundle || !summary || !settings ? (
        <div className="loading-sheen py-20 text-center text-sm text-zinc-500">
          正在計算營運資料...
        </div>
      ) : (
        <>
          {uiSettings.showKpis && (
            <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {kpis.map((k, index) => (
                <div
                  key={`${k.label}-${k.value}`}
                  className="metric-card metric-enter relative rounded-lg border border-zinc-800 bg-[#050505] p-5"
                  style={{ animationDelay: `${index * 45}ms` }}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
                    {k.label}
                    {k.bucket && (
                      <button type="button" className="text-amber-300 after:absolute after:inset-0 hover:underline"
                        aria-label={`展開${k.label}明細`} aria-controls="purchase-details"
                        onClick={() => openCost(k.bucket ?? "all")}>看明細 ↘</button>
                    )}
                  </div>
                  <div
                    className={`app-kpi-value mt-2 text-2xl font-semibold tracking-tight ${k.profit ? (k.value >= 0 ? "text-green-400" : "text-red-400") : "text-white"}`}
                  >
                    <AnimatedValue
                      value={k.value}
                      duration={settings.motion.kpiMs}
                      enabled={settings.motion.countUp}
                      formatter={(v) =>
                        k.format === "quantity"
                          ? Number(v.toFixed(2)).toLocaleString("zh-TW")
                          : formatMoney(v, settings.moneyDecimals)
                      }
                    />
                  </div>
                  {k.bucket === "food" && (
                    <p className="mt-2 text-xs leading-5 text-zinc-400">
                      純食材 {formatMoney(summary.pureFoodCost, settings.moneyDecimals)} · 餐點包材 {formatMoney(summary.mealPackaging, settings.moneyDecimals)}
                    </p>
                  )}
                  {k.percent !== null && (
                    <div className="mt-3 flex items-center gap-2">
                      <StatPill
                        tone={k.profit ? (k.value >= 0 ? "good" : "bad") : "neutral"}
                        value={k.bucket && summary.revenue <= 0 ? "—" : formatPercent(k.percent, settings.percentDecimals)}
                      />
                      {k.suffix && <span className="text-[11px] text-zinc-600">{k.suffix}</span>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {(uiSettings.showCostStructure || kpis.some((k) => k.bucket)) && (
            <section ref={detailRef} id="purchase-details" className="mt-5 scroll-mt-24 rounded-lg border border-zinc-800 bg-[#080808]">
              <button type="button" aria-expanded={!!detail} className="flex w-full flex-wrap items-center justify-between gap-2 p-5 text-left"
                onClick={() => setDetail(detail ? null : "all")}>
                <span className="text-sm font-medium text-white">進貨分類、品項與門市比較</span>
                <span className="flex items-center gap-3 text-sm text-zinc-300">
                  進貨總額 {formatMoney(summary.purchaseTotal, settings.moneyDecimals)}
                  <ChevronDown size={16} className={detail ? "rotate-180" : ""} />
                </span>
              </button>
              {detail && <PurchaseBreakdown key={detail} initial={detail} bundle={bundle} />}
            </section>
          )}

          {(uiSettings.showStoreRevenue || uiSettings.showCostStructure) && (
            <div
              className={`mt-5 grid gap-5 ${uiSettings.showStoreRevenue && uiSettings.showCostStructure ? "xl:grid-cols-[1.5fr_1fr]" : ""}`}
            >
              {uiSettings.showStoreRevenue && (
                <Panel
                  className="dashboard-panel-enter"
                  title={`${periodLabel}門店收入`}
                  subtitle={`${range.start}${range.end !== range.start ? ` ～ ${range.end}` : ""} · 依收入高到低`}
                >
                  <div className="p-5">
                    <RankBarChart rows={revenueChartRows} />
                  </div>
                </Panel>
              )}
              {uiSettings.showCostStructure && (
                <Panel className="dashboard-panel-enter" title="成本結構">
                  <div className="p-5">
                    <DonutChart
                      items={expenseItems}
                      centerLabel={formatMoney(summary.totalExpenses, settings.moneyDecimals)}
                    />
                  </div>
                </Panel>
              )}
            </div>
          )}

          {uiSettings.showStoreOperating && (
            <Panel
              className="mt-5 dashboard-panel-enter"
              title="門店營運"
              subtitle="依淨利高到低 · 綠色獲利 / 紅色虧損"
            >
              <div className="p-5">
                <ProfitColumnChart rows={profitChartRows} />
              </div>
            </Panel>
          )}

          <Panel className="mt-5 dashboard-panel-enter" title="營運洞察">
            <div className="grid gap-3 p-5 md:grid-cols-2 xl:grid-cols-3">
              {summary.laborRate >= settings.thresholds.laborRateWarning && (
                <Alert bad text={`人事率 ${summary.laborRate.toFixed(1)}%，高於警示門檻`} />
              )}
              {summary.foodCostRate >= settings.thresholds.foodCostRateWarning && (
                <Alert bad text={`食材成本率 ${summary.foodCostRate.toFixed(1)}%，高於警示門檻`} />
              )}
              {summary.variableCostRate >= settings.thresholds.variableCostRateWarning && (
                <Alert
                  text={`變動成本率 ${summary.variableCostRate.toFixed(1)}%，請檢查零星支出`}
                />
              )}
              {summary.wasteRate >= settings.thresholds.wasteRateWarning && (
                <Alert text={`報廢率 ${summary.wasteRate.toFixed(1)}%，需要注意損耗`} />
              )}
              {summary.profitRate < settings.thresholds.profitRateWarning && (
                <Alert bad text={`淨利率 ${summary.profitRate.toFixed(1)}%，低於設定目標`} />
              )}
              {summary.laborRate < settings.thresholds.laborRateWarning &&
                summary.foodCostRate < settings.thresholds.foodCostRateWarning &&
                summary.variableCostRate < settings.thresholds.variableCostRateWarning &&
                summary.wasteRate < settings.thresholds.wasteRateWarning &&
                summary.profitRate >= settings.thresholds.profitRateWarning && (
                  <div className="rounded-md border border-zinc-800 bg-black p-4 text-sm text-zinc-300">
                    目前主要指標都在設定範圍內。
                  </div>
                )}
            </div>
          </Panel>
        </>
      )}
    </div>
  )
}

function Alert({ text, bad = false }: { text: string; bad?: boolean }) {
  return (
    <div
      className={`alert-enter flex items-center gap-3 rounded-md border p-4 text-sm ${bad ? "border-red-500/20 bg-red-500/[0.05] text-red-300" : "border-white/20 bg-white/[0.05] text-white"}`}
    >
      {bad ? <TrendingDown size={17} /> : <TrendingUp size={17} />} {text}
    </div>
  )
}
