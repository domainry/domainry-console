import { AlertCircle, CheckCircle2, CircleSlash2, Inbox, LoaderCircle, ShieldX } from "lucide-react"
import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"

export type SurfaceStateTone = "loading" | "empty" | "error" | "conflict" | "denied" | "success"

export type SurfaceFailure = {
  tone: Extract<SurfaceStateTone, "error" | "conflict" | "denied">
  title: string
  description: string
}

const icons = {
  loading: LoaderCircle,
  empty: Inbox,
  error: AlertCircle,
  conflict: CircleSlash2,
  denied: ShieldX,
  success: CheckCircle2,
}

export function SurfaceState({
  tone,
  title,
  description,
  action,
  actionLabel,
  icon,
  children,
}: {
  tone: SurfaceStateTone
  title: string
  description?: string
  action?: () => void
  actionLabel?: string
  icon?: ReactNode
  children?: ReactNode
}) {
  const Icon = icons[tone]
  const urgent = tone === "error" || tone === "conflict" || tone === "denied"
  return (
    <div
      className={`surface-state surface-state-${tone}`}
      role={urgent ? "alert" : "status"}
      aria-live={urgent ? "assertive" : "polite"}
    >
      <span className="surface-state-icon" aria-hidden="true">
        {icon ?? <Icon className={tone === "loading" ? "is-spinning" : undefined} />}
      </span>
      <strong>{title}</strong>
      {description && <span>{description}</span>}
      {children}
      {action && actionLabel && <Button variant="outline" size="sm" onClick={action}>{actionLabel}</Button>}
    </div>
  )
}

export function FailureNotice({
  cause,
  fallback = "请求失败",
  action,
  actionLabel,
  compact = false,
}: {
  cause: unknown
  fallback?: string
  action?: () => void
  actionLabel?: string
  compact?: boolean
}) {
  const failure = describeSurfaceFailure(cause, fallback)
  const Icon = icons[failure.tone]
  return (
    <div
      className={`failure-notice failure-notice-${failure.tone}${compact ? " is-compact" : ""}`}
      role="alert"
      aria-live="assertive"
    >
      <span className="failure-notice-icon" aria-hidden="true"><Icon /></span>
      <span className="failure-notice-copy">
        <strong>{failure.title}</strong>
        <span>{failure.description}</span>
      </span>
      {action && actionLabel && <Button variant="outline" size="sm" onClick={action}>{actionLabel}</Button>}
    </div>
  )
}

export function describeSurfaceFailure(cause: unknown, fallback: string): SurfaceFailure {
  const status = cause && typeof cause === "object" && "status" in cause && typeof cause.status === "number" ? cause.status : 0
  const description = cause instanceof Error ? cause.message : typeof cause === "string" && cause.trim() ? cause : fallback
  if (status === 409) return { tone: "conflict", title: "数据发生冲突", description }
  if (status === 401 || status === 403) return { tone: "denied", title: "当前操作被拒绝", description }
  return { tone: "error", title: fallback, description }
}
