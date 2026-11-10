import type { TypographySettings } from "../types/domain"

export const FONT_PRESETS: Record<TypographySettings["preset"], { label: string; stack: string }> =
  {
    premium: {
      label: "標準",
      stack:
        'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif',
    },
    ios: {
      label: "iOS / 原生",
      stack:
        '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "PingFang TC", "Noto Sans TC", sans-serif',
    },
    modern: {
      label: "現代",
      stack:
        '"Avenir Next", Inter, "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif',
    },
    tech: {
      label: "科技",
      stack: '"IBM Plex Sans", Inter, "Noto Sans TC", "Microsoft JhengHei", system-ui, sans-serif',
    },
    compact: { label: "緊湊", stack: 'Arial, "Noto Sans TC", "Microsoft JhengHei", sans-serif' },
    system: {
      label: "系統",
      stack:
        'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang TC", "Microsoft JhengHei", sans-serif',
    },
    custom: { label: "自訂", stack: "system-ui, sans-serif" },
  }

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min))
}

export function applyTypographySettings(typography: TypographySettings) {
  if (typeof document === "undefined") return
  const root = document.documentElement
  const stack =
    typography.preset === "custom"
      ? typography.fontStack
      : (FONT_PRESETS[typography.preset]?.stack ?? typography.fontStack)
  const scale = clamp(typography.globalScale, 0.8, 1.6)
  const scaledPx = (value: number, min: number, max: number) =>
    `${clamp(value, min, max) * scale}px`
  root.dataset.fontPreset = typography.preset
  root.style.setProperty("--font-app", stack)
  root.style.setProperty("--font-scale", String(scale))
  root.style.setProperty("--font-page-title", scaledPx(typography.pageTitlePx, 20, 56))
  root.style.setProperty("--font-section-title", scaledPx(typography.sectionTitlePx, 13, 32))
  root.style.setProperty("--font-body", scaledPx(typography.bodyPx, 12, 24))
  root.style.setProperty("--font-table", scaledPx(typography.tablePx, 11, 22))
  root.style.setProperty("--font-form", scaledPx(typography.formPx, 12, 24))
  root.style.setProperty(
    "--font-form-mobile",
    `${Math.max(16, clamp(typography.formPx, 12, 24) * scale)}px`,
  )
  root.style.setProperty("--font-button", scaledPx(typography.buttonPx, 12, 22))
  root.style.setProperty("--font-kpi", scaledPx(typography.kpiPx, 22, 68))
  root.style.setProperty("--font-trend-kpi", scaledPx(typography.trendKpiPx, 28, 88))
  root.style.setProperty("--font-chart", scaledPx(typography.chartPx, 9, 20))
  root.style.setProperty("--font-nav", scaledPx(typography.navPx, 11, 20))
  root.style.setProperty("--font-login-title", scaledPx(typography.loginTitlePx, 20, 56))
  root.style.setProperty("--font-caption", scaledPx(typography.captionPx, 9, 18))
  root.style.setProperty("--weight-page-title", String(clamp(typography.pageTitleWeight, 300, 800)))
  root.style.setProperty(
    "--weight-section-title",
    String(clamp(typography.sectionTitleWeight, 300, 800)),
  )
  root.style.setProperty("--weight-body", String(clamp(typography.bodyWeight, 300, 700)))
  root.style.setProperty("--weight-button", String(clamp(typography.buttonWeight, 300, 800)))
  root.style.setProperty("--weight-kpi", String(clamp(typography.kpiWeight, 300, 800)))
  root.style.setProperty("--letter-body", `${clamp(typography.letterSpacingEm, -0.04, 0.12)}em`)
  root.style.setProperty(
    "--letter-number",
    `${clamp(typography.numberLetterSpacingEm, -0.08, 0.08)}em`,
  )
}
