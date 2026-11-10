import type { MotionSettings } from "../types/domain"

export function applyMotionSettings(motion: MotionSettings) {
  if (typeof document === "undefined") return
  const root = document.documentElement
  root.dataset.motion = motion.enabled ? "on" : "off"
  root.dataset.motionPreset = motion.preset
  root.style.setProperty("--motion-page", `${motion.pageMs}ms`)
  root.style.setProperty("--motion-micro", `${motion.microMs}ms`)
  root.style.setProperty("--motion-dropdown", `${motion.dropdownMs}ms`)
  root.style.setProperty("--motion-modal", `${motion.modalMs}ms`)
  root.style.setProperty("--motion-form", `${motion.formMs}ms`)
  root.style.setProperty("--motion-query", `${motion.queryMs}ms`)
  root.style.setProperty("--motion-list-add", `${motion.listAddMs}ms`)
  root.style.setProperty("--motion-list-delete", `${motion.listDeleteMs}ms`)
  root.style.setProperty("--motion-success", `${motion.successMs}ms`)
  root.style.setProperty("--motion-error", `${motion.errorMs}ms`)
  root.style.setProperty("--motion-kpi", `${motion.kpiMs}ms`)
  root.style.setProperty("--motion-chart", `${motion.chartMs}ms`)
  root.style.setProperty("--motion-stagger", `${motion.cardStaggerMs}ms`)
  root.style.setProperty("--motion-shimmer", `${motion.shimmerMs}ms`)
  root.style.setProperty("--motion-toast", `${motion.toastMs}ms`)
  root.style.setProperty("--motion-login", `${motion.loginIntroMs}ms`)
  root.style.setProperty("--motion-flow", `${motion.greenFlowMs}ms`)
  root.style.setProperty("--motion-glow", String(motion.greenGlow))
  root.style.setProperty("--motion-tail", String(Math.max(0.015, Math.min(0.2, motion.greenTail))))
  root.style.setProperty("--motion-replay-cooldown", String(Math.max(0, motion.replayCooldownMs)))
  root.style.setProperty(
    "--motion-view-threshold",
    String(Math.max(0.05, Math.min(0.95, motion.viewportThreshold))),
  )
  root.style.setProperty("--press-scale", motion.pressScale ? "0.975" : "1")
  root.dataset.pageFade = motion.pageFade ? "on" : "off"
  root.dataset.countUp = motion.countUp ? "on" : "off"
  root.dataset.chartMotion = motion.chartMotion ? "on" : "off"
  root.dataset.panelHover = motion.panelHover ? "on" : "off"
  root.dataset.inputFocusLift = motion.inputFocusLift ? "on" : "off"
  root.dataset.successPulse = motion.successPulse ? "on" : "off"
  root.dataset.errorShake = motion.errorShake ? "on" : "off"
  root.dataset.replayOnView = motion.replayOnView ? "on" : "off"
  root.dataset.replayOnPageReturn = motion.replayOnPageReturn ? "on" : "off"
  root.dataset.replayOnDataChange = motion.replayOnDataChange ? "on" : "off"
}
