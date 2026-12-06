import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from "react"
import { Archive, Check, ChevronRight, Download, Filter, RefreshCw, Search, ShieldCheck, SquareTerminal, X } from "lucide-react"

import type { IdentitySession } from "@/auth-client"
import { AccessibleDialog } from "@/components/AccessibleDialog"
import { FailureNotice, SurfaceState } from "@/components/SurfaceState"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { projectClient, type AuditEvent, type AuditQuery } from "@/project-client"

type Surface = "business" | "governance" | "operations"
type FilterState = { event: string; objectKey: string; recordID: string; actorID: string; roleKey: string; requestID: string; createdFrom: string; createdTo: string }
const emptyFilters: FilterState = { event: "", objectKey: "", recordID: "", actorID: "", roleKey: "", requestID: "", createdFrom: "", createdTo: "" }

export function AuditPage({ session }: { session: IdentitySession }) {
  const surfaces = useMemo(() => [
    has(session, "audit.business.read") && { key: "business" as const, label: "业务审计", icon: Archive },
    has(session, "audit.governance.read") && { key: "governance" as const, label: "治理审计", icon: ShieldCheck },
    has(session, "audit.ops.read") && { key: "operations" as const, label: "运维审计", icon: SquareTerminal },
  ].filter(Boolean) as Array<{ key: Surface; label: string; icon: typeof Archive }>, [session])
  const [surface, setSurface] = useState<Surface>(surfaces[0]?.key ?? "business")
  const [filters, setFilters] = useState<FilterState>(emptyFilters)
  const [query, setQuery] = useState<AuditQuery>({ page_size: 50 })
  const [items, setItems] = useState<AuditEvent[]>([])
  const [nextCursor, setNextCursor] = useState("")
  const [retention, setRetention] = useState({ className: "", days: 0 })
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const [selected, setSelected] = useState<AuditEvent | null>(null)

  const load = useCallback((cursor = "", append = false) => {
    append ? setLoadingMore(true) : setLoading(true); setError(null)
    void projectClient.audit.events(surface, { ...query, cursor: cursor || undefined }).then((result) => {
      setItems((current) => append ? [...current, ...result.items] : result.items)
      setNextCursor(result.next_cursor ?? "")
      setRetention({ className: result.retention_class, days: result.retention_days })
    }).catch((cause) => setError(cause)).finally(() => { setLoading(false); setLoadingMore(false) })
  }, [query, surface])

  useEffect(() => load(), [load])

  function applyFilters(event: FormEvent) {
    event.preventDefault()
    setQuery({
      event: filters.event.trim() || undefined, object_key: filters.objectKey.trim() || undefined,
      record_id: filters.recordID.trim() || undefined, actor_id: filters.actorID.trim() || undefined,
      role_key: filters.roleKey.trim() || undefined, request_id: filters.requestID.trim() || undefined,
      created_from: filters.createdFrom ? new Date(filters.createdFrom).toISOString() : undefined,
      created_to: filters.createdTo ? new Date(filters.createdTo).toISOString() : undefined, page_size: 50,
    })
  }

  function resetFilters() { setFilters(emptyFilters); setQuery({ page_size: 50 }) }

  async function exportEvents() {
    setExporting(true); setError(null)
    try {
      if (surface === "business") {
        const prepared = await projectClient.audit.prepareBusinessExport(query)
        const file = await projectClient.audit.downloadBusinessExport(prepared.download_token)
        saveBlob(file.blob, file.filename)
        setNotice(`已导出 ${prepared.row_count} 条业务审计，SHA-256 ${prepared.content_sha256.slice(0, 12)}…`)
      } else {
        const result = await projectClient.audit.exportEvents(surface, { ...query, page_size: 200 })
        saveBlob(new Blob([JSON.stringify(result, null, 2)], { type: "application/json" }), surface === "governance" ? "tenant-governance-audit.json" : "runtime-operations-audit.json")
        setNotice(`已导出 ${result.count} 条${surface === "governance" ? "治理" : "运维"}审计${result.truncated ? "；结果已截断，可继续使用游标导出" : ""}`)
      }
    } catch (cause) { setError(cause) } finally { setExporting(false) }
  }

  const canExport = surface === "business" ? has(session, "audit.business.export.prepare") && has(session, "audit.business.export.download") : has(session, surface === "governance" ? "audit.governance.export" : "audit.ops.export")

  return <div className="workspace-page audit-page">
    <header className="page-heading"><div><p className="page-eyebrow">Immutable Evidence</p><h1>审计日志</h1><p>业务、治理和运维事件由 Audit 统一保管；查询结果继续受 Identity Data Scope、源记录权限和字段投影约束。</p></div><div className="heading-actions"><Button variant="outline" onClick={() => load()} disabled={loading}><RefreshCw />刷新</Button>{canExport && <Button onClick={() => void exportEvents()} disabled={exporting}><Download />{exporting ? "正在导出…" : "导出授权范围"}</Button>}</div></header>
    <div className="owner-strip"><span><Check />权威数据源</span><code>domainry-audit</code><span className="owner-status">不可变事件 · Data Scope · 下载时重新鉴权</span></div>
    <div className="audit-boundary"><ShieldCheck /><div><strong>查询权限不等于源数据越权</strong><span>业务事件还会逐条复核源记录访问权；导出 Token 绑定申请人、角色、授权修订和过滤范围，过期或权限变化后不可下载。</span></div><div><span>保留类别</span><strong>{retention.className || "—"}</strong><span>保留周期</span><strong>{retention.days ? `${retention.days} 天` : "—"}</strong></div></div>
    <nav className="guard-tabs audit-tabs" aria-label="审计类型">{surfaces.map((item) => { const Icon = item.icon; return <button key={item.key} className={surface === item.key ? "is-active" : ""} onClick={() => setSurface(item.key)}><Icon />{item.label}</button> })}</nav>
    <form className="audit-filter" onSubmit={applyFilters}>
      <label className="search-control"><Search /><Input placeholder="事件名称" value={filters.event} onChange={(event) => setFilters({ ...filters, event: event.target.value })} /></label>
      <Input placeholder="对象 Key" value={filters.objectKey} onChange={(event) => setFilters({ ...filters, objectKey: event.target.value })} />
      <Input placeholder="记录 ID" value={filters.recordID} onChange={(event) => setFilters({ ...filters, recordID: event.target.value })} />
      <Input placeholder="Actor ID" value={filters.actorID} onChange={(event) => setFilters({ ...filters, actorID: event.target.value })} />
      <Input placeholder="角色 Key" value={filters.roleKey} onChange={(event) => setFilters({ ...filters, roleKey: event.target.value })} />
      <Input placeholder="Request ID" value={filters.requestID} onChange={(event) => setFilters({ ...filters, requestID: event.target.value })} />
      <label className="audit-date"><span>从</span><Input type="datetime-local" value={filters.createdFrom} onChange={(event) => setFilters({ ...filters, createdFrom: event.target.value })} /></label>
      <label className="audit-date"><span>到</span><Input type="datetime-local" value={filters.createdTo} onChange={(event) => setFilters({ ...filters, createdTo: event.target.value })} /></label>
      <div className="audit-filter-actions"><Button type="button" variant="ghost" onClick={resetFilters}>清除</Button><Button type="submit"><Filter />筛选</Button></div>
    </form>
    {notice && <div className="notice success"><Check />{notice}<button aria-label="关闭" onClick={() => setNotice("")}><X /></button></div>}
    {error != null && <FailureNotice cause={error} action={() => load()} actionLabel="重试" />}
    <section className="catalog-section audit-events"><header><div><p className="page-eyebrow">{surface}</p><h2>{surfaceLabel(surface)}</h2><p>{surfaceDescription(surface)}</p></div><span className="table-total">已加载 {items.length} 条</span></header><div className="data-region">{loading ? <Loading /> : items.length ? <table className="data-table"><thead><tr><th>时间</th><th>事件</th><th>对象</th><th>Actor / 角色</th><th>结果</th><th>摘要</th><th>Request</th><th className="actions-column">证据</th></tr></thead><tbody>{items.map((item) => <tr key={item.audit_event_id}><td data-label="时间">{formatDate(item.created_at)}</td><td data-label="事件"><strong>{item.event}</strong><small className="table-description mono">{item.audit_event_id}</small></td><td data-label="对象">{item.object_key || "—"}<small className="table-description mono">{item.record_id || ""}</small></td><td data-label="Actor / 角色"><code>{item.actor_id}</code><small className="table-description">{item.role_key || "无角色"}</small></td><td data-label="结果"><span className={`status-label status-${resultTone(item.result)}`}>{resultLabel(item.result)}</span></td><td data-label="摘要">{item.summary || item.reason || "—"}</td><td data-label="Request"><code>{item.request_id || "—"}</code></td><td data-label="证据" className="actions-column"><Button size="sm" variant="ghost" onClick={() => setSelected(item)}>查看<ChevronRight /></Button></td></tr>)}</tbody></table> : <Empty />}</div>{nextCursor && <div className="audit-pagination"><Button variant="outline" disabled={loadingMore} onClick={() => load(nextCursor, true)}>{loadingMore ? "正在加载…" : "加载更多"}</Button></div>}</section>
    {selected && <EventDialog event={selected} onClose={() => setSelected(null)} />}
  </div>
}

function EventDialog({ event, onClose }: { event: AuditEvent; onClose: () => void }) {
  return <AccessibleDialog ariaLabel={`审计事件 ${event.event}`} className="audit-event-dialog" onClose={onClose}><header><div><p className="page-eyebrow">{event.audit_event_id}</p><h2>{event.event}</h2></div><Button variant="ghost" size="icon" aria-label="关闭对话框" onClick={onClose}><X /></Button></header><div className="audit-event-summary"><Fact label="时间" value={formatDate(event.created_at)} /><Fact label="Actor" value={event.actor_id} /><Fact label="角色" value={event.role_key || "—"} /><Fact label="对象" value={[event.object_key, event.record_id].filter(Boolean).join(" / ") || "—"} /><Fact label="Request" value={event.request_id || "—"} /><Fact label="Operation" value={event.operation_id || "—"} /><Fact label="Causation" value={event.causation_id || "—"} /><Fact label="Owner Run" value={event.owner_run_id || "—"} /></div><EvidenceBlock title="摘要与原因" value={{ summary: event.summary, reason: event.reason, result: event.result }} /><EvidenceBlock title="Metadata" value={event.metadata} /><div className="audit-diff"><EvidenceBlock title="Before" value={event.before} /><EvidenceBlock title="After" value={event.after} /></div><footer><Button onClick={onClose}>关闭</Button></footer></AccessibleDialog>
}

function Fact({ label, value }: { label: string; value: string }) { return <div><span>{label}</span><code>{value}</code></div> }
function EvidenceBlock({ title, value }: { title: string; value?: Record<string, unknown> }) { return <section className="audit-evidence-block"><h3>{title}</h3><pre>{JSON.stringify(value ?? {}, null, 2)}</pre></section> }
function Empty() { return <SurfaceState tone="empty" icon={<Archive />} title="没有匹配的审计事件" description="调整过滤条件，或确认当前角色的 Data Scope 是否覆盖目标事件。" /> }
function Loading() { return <SurfaceState tone="loading" title="正在读取审计事件" /> }
function has(session: IdentitySession, permission: string) { return (session.permissions ?? []).some((value) => value.split(";", 1)[0] === permission) }
function formatDate(value?: string) { if (!value) return "—"; const date = new Date(value); return Number.isNaN(date.getTime()) ? value : date.toLocaleString("zh-CN", { dateStyle: "short", timeStyle: "medium" }) }
function surfaceLabel(value: Surface) { return ({ business: "业务操作事件", governance: "租户治理事件", operations: "Runtime 运维事件" } as const)[value] }
function surfaceDescription(value: Surface) { return ({ business: "用户对业务记录执行的操作；同时受记录级访问控制。", governance: "权限、策略、配置和企业治理变更。", operations: "Runtime、Worker 和系统运维动作。" } as const)[value] }
function resultTone(value: string) { return ["success", "succeeded", "allowed", "completed"].includes(value) ? "active" : ["failed", "denied", "rejected", "blocked"].includes(value) ? "failed" : "pending" }
function resultLabel(value: string) { return value || "已记录" }
function saveBlob(blob: Blob, filename: string) { const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click(); URL.revokeObjectURL(url) }
