import type { ReactNode } from "react"
import { useReplayOnView } from "../lib/replay"

export function ReplayOnView({
  children,
  className = "",
  dependencyKey = "",
}: {
  children: ReactNode
  className?: string
  dependencyKey?: string
}) {
  const { ref, cycle } = useReplayOnView(dependencyKey)
  return (
    <div ref={ref} className={className}>
      <div key={cycle}>{children}</div>
    </div>
  )
}
