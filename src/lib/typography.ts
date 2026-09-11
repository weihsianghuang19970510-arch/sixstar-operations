import type { TypographySettings } from "../types/domain"

export const FONT_PRESETS: Record<TypographySettings["preset"], { label: string; stack: string }> = {
  premium: { label: "Premium", stack: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif' },
  ios: { label: "iOS / 原生", stack: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "PingFang TC", "Noto Sans TC", sans-serif' },
  modern: { label: "Modern", stack: '"Avenir Next", Inter, "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif' },
  tech: { label: "Tech", stack: '"IBM Plex Sans", Inter, "Noto Sans TC", "Microsoft JhengHei", system-ui, sans-serif' },
  compact: { label: "Compact", stack: 'Arial, "Noto Sans TC", "Microsoft JhengHei", sans-serif' },
  system: { label: "System", stack: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang TC", "Microsoft JhengHei", sans-serif' },
  custom: { label: "自訂", stack: 'system-ui, sans-serif' },
}

function clamp(value: number, min: number, max: number) { return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min)) }

export function applyTypographySettings(typography: TypographySettings) {
  if (typeof document === "undefined") return
  const root = document.documentElement
  const stack = typography.preset === "custom" ? typography.fontStack : FONT_PRESETS[typography.preset]?.stack ?? typography.fontStack
  root.dataset.fontPreset = typography.preset
  root.style.setProperty("--font-app", stack)
  root.style.setProperty("--font-scale", String(clamp(typography.globalScale, .82, 1.35)))
  root.style.setProperty("--font-page-title", `${clamp(typography.pageTitlePx, 20, 44)}px`)
  root.style.setProperty("--font-section-title", `${clamp(typography.sectionTitlePx, 13, 26)}px`)
  root.style.setProperty("--font-body", `${clamp(typography.bodyPx, 12, 20)}px`)
  root.style.setProperty("--font-table", `${clamp(typography.tablePx, 11, 18)}px`)
  root.style.setProperty("--font-form", `${clamp(typography.formPx, 12, 20)}px`)
  root.style.setProperty("--font-button", `${clamp(typography.buttonPx, 12, 20)}px`)
  root.style.setProperty("--font-kpi", `${clamp(typography.kpiPx, 22, 54)}px`)
  root.style.setProperty("--font-trend-kpi", `${clamp(typography.trendKpiPx, 28, 72)}px`)
  root.style.setProperty("--font-chart", `${clamp(typography.chartPx, 9, 18)}px`)
  root.style.setProperty("--font-nav", `${clamp(typography.navPx, 11, 20)}px`)
  root.style.setProperty("--font-login-title", `${clamp(typography.loginTitlePx, 20, 44)}px`)
  root.style.setProperty("--font-caption", `${clamp(typography.captionPx, 9, 16)}px`)
  root.style.setProperty("--weight-page-title", String(clamp(typography.pageTitleWeight, 300, 800)))
  root.style.setProperty("--weight-section-title", String(clamp(typography.sectionTitleWeight, 300, 800)))
  root.style.setProperty("--weight-body", String(clamp(typography.bodyWeight, 300, 700)))
  root.style.setProperty("--weight-button", String(clamp(typography.buttonWeight, 300, 800)))
  root.style.setProperty("--weight-kpi", String(clamp(typography.kpiWeight, 300, 800)))
  root.style.setProperty("--letter-body", `${clamp(typography.letterSpacingEm, -.04, .12)}em`)
  root.style.setProperty("--letter-number", `${clamp(typography.numberLetterSpacingEm, -.08, .08)}em`)
}
