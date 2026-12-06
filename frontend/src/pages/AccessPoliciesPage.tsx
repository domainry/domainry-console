import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from "react"
import { Check, ClipboardCheck, Plus, ShieldCheck, X } from "lucide-react"

import type { IdentitySession } from "@/auth-client"
import { AccessibleDialog } from "@/components/AccessibleDialog"
import { FailureNotice, SurfaceState } from "@/components/SurfaceState"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  projectClient,
  type AccessGovernanceReports,
  type AccessReview,
  type AccessReviewItem,
} from "@/project-client"

const emptyReports: AccessGovernanceReports = {
  orphan_permissions: [],
  roles_without_members: [],
  expired_entitlements: [],
  unbound_assignments: [],
  authorization_drift: [],
}

export function AccessPoliciesPage({ session }: { session: IdentitySession }) {
  const [reports, setReports] = useState(emptyReports)
  const [reviews, setReviews] = useState<AccessReview[]>([])
  const [status, setStatus] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const [creating, setCreating] = useState(false)
  const [deciding, setDeciding] = useState<AccessReviewItem | null>(null)
  const canReadReports = has(session, "identity.access.reports")
  const canListReviews = has(session, "identity.access_reviews.list")
  const canCreateReview = has(session, "identity.access_reviews.create")
  const canDecide = has(session, "identity.access_review_items.decide")

  const load = useCallback(() => {
    setLoading(true)
    setError(null)
    const reportsRequest = canReadReports ? projectClient.identity.access.reports() : Promise.resolve(emptyReports)
    const reviewsRequest = canListReviews ? projectClient.identity.access.reviews(status) : Promise.resolve({ items: [], total: 0 })
    void Promise.all([reportsRequest, reviewsRequest])
      .then(([nextReports, nextReviews]) => {
        setReports(nextReports)
        setReviews(nextReviews.items)
      })
      .catch((cause) => setError(cause))
      .finally(() => setLoading(false))
  }, [canListReviews, canReadReports, status])

  useEffect(load, [load])

  const reviewItems = useMemo(() => reviews.flatMap((review) => review.items.map((item) => ({ review, item }))), [reviews])
  const openItems = reviewItems.filter(({ item }) => item.status === "pending").length
  const issues = [
    { label: "孤立 Permission", value: reports.orphan_permissions.length, detail: reports.orphan_permissions },
    { label: "无成员角色", value: reports.roles_without_members.length, detail: reports.roles_without_members },
    { label: "过期授权", value: reports.expired_entitlements.length, detail: reports.expired_entitlements.map((item) => String(item.role_id ?? item.role_key ?? "unknown")) },
    { label: "失联授权", value: reports.unbound_assignments.length, detail: reports.unbound_assignments.map((item) => String(item.role_id ?? item.role_key ?? "unknown")) },
    { label: "授权漂移", value: reports.authorization_drift.length, detail: reports.authorization_drift },
  ]

  return <div className="workspace-page">
    <header className="page-heading"><div><p className="page-eyebrow">Identity Access Governance</p><h1>访问策略</h1><p>Identity 负责 Capability、Data Scope、字段限制和访问评审；Console 只呈现权威结果，不维护第二套 RBAC。</p></div>{canCreateReview && <Button onClick={() => setCreating(true)}><Plus />发起访问评审</Button>}</header>
    <div className="owner-strip"><span><Check />权威数据源</span><code>domainry-identity</code><span className="owner-status">服务端求值 · 审计留痕</span></div>
    <div className="access-boundary"><ShieldCheck /><div><strong>当前策略边界</strong><span>这里治理身份与资源授权。设备可信度由 Console 管理；模型输入风险由 Guard 判定。网络、时间条件尚未在 Identity 发布正式契约，因此本页不会伪造开关。</span></div></div>
    {notice && <div className="notice success"><Check />{notice}<button aria-label="关闭" onClick={() => setNotice("")}><X /></button></div>}
    {error != null && <FailureNotice cause={error} action={load} actionLabel="重试" />}

    {canReadReports && <section className="catalog-section access-report-section"><header><div><p className="page-eyebrow">持续治理</p><h2>授权健康</h2><p>每个数字都由 Identity 根据当前角色、Permission 和授权关系实时计算。</p></div></header><div className="metric-grid access-metrics">{issues.map((issue) => <div className="metric-item" key={issue.label}><span>{issue.label}</span><strong>{loading ? "—" : issue.value}</strong><small title={issue.detail.join(" · ")}>{issue.value ? issue.detail.slice(0, 2).join(" · ") : "未发现问题"}</small></div>)}</div></section>}

    {canListReviews && <section className="catalog-section"><header><div><p className="page-eyebrow">Access Review</p><h2>访问评审</h2><p>逐项复核用户角色授权；保留、撤销、降权或设置到期时间均由 Identity 原子执行并写入审计。</p></div><span className="access-open-count">{openItems} 项待处理</span></header>
      <div className="access-review-toolbar"><div className="guard-tabs" role="tablist" aria-label="访问评审状态">{[["", "全部"], ["open", "进行中"], ["completed", "已完成"]].map(([value, label]) => <button role="tab" aria-selected={status === value} className={status === value ? "is-active" : ""} key={value || "all"} onClick={() => setStatus(value)}>{label}</button>)}</div><span className="table-total">共 {reviewItems.length} 项</span></div>
      <div className="data-region" aria-busy={loading}>{loading ? <Loading /> : reviewItems.length ? <table className="data-table"><thead><tr><th>用户</th><th>角色</th><th>风险</th><th>优先级</th><th>权限状态</th><th>最后使用</th><th>截止时间</th><th>状态</th><th className="actions-column">操作</th></tr></thead><tbody>{reviewItems.map(({ review, item }) => <tr key={item.review_item_id}><td data-label="用户" className="mono">{item.user_id}</td><td data-label="角色"><strong>{item.role_key}</strong><small className="table-description">{item.role_id}</small></td><td data-label="风险"><span className={`status-label status-${item.risk_level}`}>{riskLabel(item.risk_level)}</span></td><td data-label="优先级">{priorityLabel(item.priority)}</td><td data-label="权限状态">{permissionSummary(item)}</td><td data-label="最后使用">{formatDate(item.last_used_at)}</td><td data-label="截止时间">{formatDate(review.due_at)}</td><td data-label="状态"><span className={`status-label status-${item.status}`}>{item.status === "pending" ? "待评审" : decisionLabel(item.decision)}</span></td><td data-label="操作" className="row-actions">{canDecide && item.status === "pending" ? <Button variant="outline" size="sm" onClick={() => setDeciding(item)}><ClipboardCheck />评审</Button> : <span>—</span>}</td></tr>)}</tbody></table> : <SurfaceState tone="empty" icon={<ClipboardCheck />} title="没有访问评审项" description="可发起一个周期评审，Identity 会根据当前有效角色分配生成待处理项。" />}</div>
    </section>}

    {!canReadReports && !canListReviews && <SurfaceState tone="denied" icon={<ShieldCheck />} title="没有访问治理读取权限" description="请分配 identity.access.reports 或 identity.access_reviews.list Capability。" />}
    {creating && <CreateReviewDialog onClose={() => setCreating(false)} onCreated={() => { setCreating(false); setNotice("访问评审已创建"); setStatus("open"); load() }} />}
    {deciding && <DecisionDialog item={deciding} onClose={() => setDeciding(null)} onDecided={() => { setDeciding(null); setNotice("评审决定已提交"); load() }} />}
  </div>
}

function CreateReviewDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const now = new Date()
  const [periodStart, setPeriodStart] = useState(localDateTime(new Date(now.getTime() - 30 * 86400000)))
  const [periodEnd, setPeriodEnd] = useState(localDateTime(now))
  const [dueAt, setDueAt] = useState(localDateTime(new Date(now.getTime() + 7 * 86400000)))
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function submit(event: FormEvent) {
    event.preventDefault(); setSubmitting(true); setError(null)
    try {
      await projectClient.identity.access.createReview({ period_start: toISO(periodStart), period_end: toISO(periodEnd), due_at: toISO(dueAt) })
      onCreated()
    } catch (cause) { setError(cause) } finally { setSubmitting(false) }
  }
  return <Dialog title="发起访问评审" onClose={onClose}><form onSubmit={submit}><div className="editor-fields"><label className="form-field"><span>统计周期开始<em>必填</em></span><Input type="datetime-local" required value={periodStart} onChange={(event) => setPeriodStart(event.target.value)} /></label><label className="form-field"><span>统计周期结束<em>必填</em></span><Input type="datetime-local" required value={periodEnd} onChange={(event) => setPeriodEnd(event.target.value)} /></label><label className="form-field"><span>评审截止时间<em>必填</em></span><Input type="datetime-local" required value={dueAt} onChange={(event) => setDueAt(event.target.value)} /></label>{error != null && <FailureNotice cause={error} compact />}</div><footer><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button type="submit" disabled={submitting}>{submitting ? "正在创建…" : "创建评审"}</Button></footer></form></Dialog>
}

function DecisionDialog({ item, onClose, onDecided }: { item: AccessReviewItem; onClose: () => void; onDecided: () => void }) {
  const [decision, setDecision] = useState<"keep" | "revoke" | "reduce_scope" | "set_expiry">("keep")
  const [reason, setReason] = useState("")
  const [replacementRoleID, setReplacementRoleID] = useState("")
  const [expiresAt, setExpiresAt] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function submit(event: FormEvent) {
    event.preventDefault(); setSubmitting(true); setError(null)
    try {
      await projectClient.identity.access.decideReviewItem(item.review_item_id, {
        decision,
        reason: reason.trim(),
        expected_version: item.version,
        replacement_role_id: decision === "reduce_scope" ? replacementRoleID.trim() : undefined,
        expires_at: decision === "set_expiry" ? toISO(expiresAt) : undefined,
      })
      onDecided()
    } catch (cause) { setError(cause) } finally { setSubmitting(false) }
  }
  return <Dialog title={`${item.role_key} · 访问评审`} onClose={onClose}><form onSubmit={submit}><div className="editor-fields"><div className="access-decision-subject"><span>用户</span><code>{item.user_id}</code><span>角色</span><code>{item.role_id}</code></div><label className="form-field"><span>决定<em>必填</em></span><select value={decision} onChange={(event) => setDecision(event.target.value as typeof decision)}><option value="keep">保留授权</option><option value="revoke">撤销授权</option><option value="reduce_scope">替换为低权限角色</option><option value="set_expiry">设置到期时间</option></select></label>{decision === "reduce_scope" && <label className="form-field"><span>替代角色 ID<em>必填</em></span><Input required value={replacementRoleID} onChange={(event) => setReplacementRoleID(event.target.value)} /></label>}{decision === "set_expiry" && <label className="form-field"><span>到期时间<em>必填</em></span><Input type="datetime-local" required value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} /></label>}<label className="form-field guard-rules"><span>评审原因<em>必填</em></span><textarea required value={reason} onChange={(event) => setReason(event.target.value)} /></label>{error != null && <FailureNotice cause={error} compact />}</div><footer><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button type="submit" disabled={submitting || !reason.trim()}>{submitting ? "正在提交…" : "提交决定"}</Button></footer></form></Dialog>
}

function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return <AccessibleDialog ariaLabel={title} className="editor-dialog" onClose={onClose}><header><div><p className="page-eyebrow">domainry-identity</p><h2>{title}</h2></div><Button variant="ghost" size="icon" aria-label="关闭对话框" onClick={onClose}><X /></Button></header>{children}</AccessibleDialog>
}

function Loading() { return <SurfaceState tone="loading" title="正在读取访问治理事实" /> }
function has(session: IdentitySession, permission: string) { return (session.permissions ?? []).some((value) => value.split(";", 1)[0] === permission) }
function formatDate(value?: string) { if (!value) return "—"; const date = new Date(value); return Number.isNaN(date.getTime()) ? value : date.toLocaleString("zh-CN", { dateStyle: "short", timeStyle: "short" }) }
function localDateTime(value: Date) { const offset = value.getTimezoneOffset() * 60000; return new Date(value.getTime() - offset).toISOString().slice(0, 16) }
function toISO(value: string) { return new Date(value).toISOString() }
function riskLabel(value: string) { return ({ normal: "普通", elevated: "较高", privileged: "特权" } as Record<string, string>)[value] ?? value }
function priorityLabel(value: string) { return ({ critical: "紧急", high: "高", medium: "中", low: "低" } as Record<string, string>)[value] ?? value }
function decisionLabel(value?: string) { return ({ keep: "已保留", revoke: "已撤销", reduce_scope: "已降权", set_expiry: "已设到期" } as Record<string, string>)[value ?? ""] ?? "已完成" }
function permissionSummary(item: AccessReviewItem) { const states = item.permission_states ?? []; const unavailable = states.filter((state) => state.state !== "active" || !state.enabled).length; return unavailable ? `${states.length} 项 / ${unavailable} 项异常` : `${states.length} 项有效` }
