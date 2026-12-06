import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from "react"
import { Archive, Check, FileClock, Gavel, History, Plus, RefreshCw, ShieldCheck, UserRoundCheck, X } from "lucide-react"

import type { IdentitySession } from "@/auth-client"
import { AccessibleDialog } from "@/components/AccessibleDialog"
import { FailureNotice, SurfaceState } from "@/components/SurfaceState"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  projectClient,
  type LifecycleArchiveEntry,
  type LifecycleExternalErasure,
  type LifecycleLegalHold,
  type LifecycleMetrics,
  type LifecyclePolicyVersion,
  type LifecycleRetentionPolicy,
  type LifecycleSubjectRequest,
} from "@/project-client"

type Section = "policies" | "holds" | "subjects" | "evidence"
type DialogState =
  | { kind: "policy" }
  | { kind: "hold" }
  | { kind: "end-hold"; hold: LifecycleLegalHold }
  | { kind: "subject" }
  | { kind: "subject-action"; request: LifecycleSubjectRequest; action: "verify" | "approve" | "execute" }
  | { kind: "reconcile"; erasure: LifecycleExternalErasure }
  | null

export function LifecyclePage({ session }: { session: IdentitySession }) {
  const [section, setSection] = useState<Section>("policies")
  const [metrics, setMetrics] = useState<LifecycleMetrics | null>(null)
  const [policies, setPolicies] = useState<LifecyclePolicyVersion[]>([])
  const [holds, setHolds] = useState<LifecycleLegalHold[]>([])
  const [subjects, setSubjects] = useState<LifecycleSubjectRequest[]>([])
  const [erasures, setErasures] = useState<LifecycleExternalErasure[]>([])
  const [archive, setArchive] = useState<LifecycleArchiveEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const [dialog, setDialog] = useState<DialogState>(null)
  const [busyID, setBusyID] = useState("")

  const load = useCallback(() => {
    setLoading(true); setError(null)
    void Promise.all([
      projectClient.lifecycle.metrics(), projectClient.lifecycle.policies(), projectClient.lifecycle.legalHolds(),
      projectClient.lifecycle.subjectRequests(), projectClient.lifecycle.externalErasures(), projectClient.lifecycle.archive(),
    ]).then(([nextMetrics, nextPolicies, nextHolds, nextSubjects, nextErasures, nextArchive]) => {
      setMetrics(nextMetrics); setPolicies(nextPolicies.items); setHolds(nextHolds.items); setSubjects(nextSubjects.items)
      setErasures(nextErasures.items); setArchive(nextArchive)
    }).catch((cause) => setError(cause)).finally(() => setLoading(false))
  }, [])

  useEffect(load, [load])

  function completed(message: string) { setDialog(null); setNotice(message); load() }

  async function preview(request: LifecycleSubjectRequest) {
    setBusyID(request.request_id); setError(null)
    try {
      const next = await projectClient.lifecycle.previewSubjectRequest(request.request_id)
      setSubjects((items) => items.map((item) => item.request_id === next.request_id ? next : item))
      setNotice("影响范围预览已生成")
    } catch (cause) { setError(cause) } finally { setBusyID("") }
  }

  async function downloadExport(request: LifecycleSubjectRequest) {
    setBusyID(request.request_id); setError(null)
    try {
      const result = await projectClient.lifecycle.downloadSubjectExport(request.request_id)
      const bytes = Uint8Array.from(atob(result.data), (character) => character.charCodeAt(0))
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/json" }))
      const anchor = document.createElement("a")
      anchor.href = url; anchor.download = `${request.request_id}.json`; anchor.click()
      URL.revokeObjectURL(url)
      setNotice("主体导出证据已下载")
    } catch (cause) { setError(cause) } finally { setBusyID("") }
  }

  const can = (permission: string) => has(session, permission)
  const headerAction = section === "policies" && can("lifecycle.policies.publish")
    ? <Button onClick={() => setDialog({ kind: "policy" })}><Plus />发布策略</Button>
    : section === "holds" && can("lifecycle.legal_holds.create")
      ? <Button onClick={() => setDialog({ kind: "hold" })}><Plus />新增 Legal Hold</Button>
      : section === "subjects" && can("lifecycle.subject_requests.create")
        ? <Button onClick={() => setDialog({ kind: "subject" })}><Plus />新建主体请求</Button>
        : null

  return <div className="workspace-page lifecycle-page">
    <header className="page-heading"><div><p className="page-eyebrow">Lifecycle Governance</p><h1>数据生命周期</h1><p>保留策略、Legal Hold、主体导出/删除和治理证据由 Lifecycle 持有；Console 只提供企业操作入口。</p></div><div className="heading-actions"><Button variant="outline" onClick={load} disabled={loading}><RefreshCw />刷新</Button>{headerAction}</div></header>
    <div className="owner-strip"><span><Check />权威数据源</span><code>domainry-lifecycle</code><span className="owner-status">同库组合模块 · Runtime 强制幂等、原因与确认</span></div>
    <section className="lifecycle-metrics" aria-label="生命周期治理指标">
      <Metric label="待治理记录" value={metrics?.eligible_backlog} tone={metrics?.warning ? "warning" : "normal"} />
      <Metric label="已清理记录" value={metrics?.purged_total} />
      <Metric label="失败总数" value={metrics?.failure_total} tone={metrics?.failure_total ? "danger" : "normal"} />
      <Metric label="Legal Hold" value={metrics?.legal_hold_count} />
      <Metric label="最早待处理" value={metrics?.oldest_eligible ? formatDate(metrics.oldest_eligible) : "—"} />
    </section>
    <nav className="guard-tabs lifecycle-tabs" aria-label="生命周期分区">
      <button className={section === "policies" ? "is-active" : ""} onClick={() => setSection("policies")}><FileClock />保留策略</button>
      <button className={section === "holds" ? "is-active" : ""} onClick={() => setSection("holds")}><Gavel />Legal Hold</button>
      <button className={section === "subjects" ? "is-active" : ""} onClick={() => setSection("subjects")}><UserRoundCheck />主体请求</button>
      <button className={section === "evidence" ? "is-active" : ""} onClick={() => setSection("evidence")}><History />治理证据</button>
    </nav>
    {notice && <div className="notice success"><Check />{notice}<button aria-label="关闭" onClick={() => setNotice("")}><X /></button></div>}
    {error != null && <FailureNotice cause={error} action={load} actionLabel="重试" />}
    {loading ? <Loading /> : section === "policies" ? <Policies items={policies} /> : section === "holds" ? <Holds items={holds} canEnd={can("lifecycle.legal_holds.end")} onEnd={(hold) => setDialog({ kind: "end-hold", hold })} /> : section === "subjects" ? <Subjects items={subjects} session={session} busyID={busyID} onPreview={(request) => void preview(request)} onDownload={(request) => void downloadExport(request)} onAction={(request, action) => setDialog({ kind: "subject-action", request, action })} /> : <Evidence erasures={erasures} archive={archive} canReconcile={can("lifecycle.external_erasures.reconcile")} onReconcile={(erasure) => setDialog({ kind: "reconcile", erasure })} />}

    {dialog?.kind === "policy" && <PolicyDialog onClose={() => setDialog(null)} onCompleted={() => completed("保留策略已发布")} />}
    {dialog?.kind === "hold" && <HoldDialog onClose={() => setDialog(null)} onCompleted={() => completed("Legal Hold 已生效")} />}
    {dialog?.kind === "end-hold" && <EndHoldDialog hold={dialog.hold} onClose={() => setDialog(null)} onCompleted={() => completed("Legal Hold 已结束")} />}
    {dialog?.kind === "subject" && <SubjectDialog onClose={() => setDialog(null)} onCompleted={() => completed("主体请求已登记")} />}
    {dialog?.kind === "subject-action" && <SubjectActionDialog request={dialog.request} action={dialog.action} onClose={() => setDialog(null)} onCompleted={(message) => completed(message)} />}
    {dialog?.kind === "reconcile" && <ReconcileDialog erasure={dialog.erasure} onClose={() => setDialog(null)} onCompleted={() => completed("外部删除证据已核销")} />}
  </div>
}

function Metric({ label, value, tone = "normal" }: { label: string; value: ReactNode; tone?: "normal" | "warning" | "danger" }) {
  return <div className={`lifecycle-metric is-${tone}`}><span>{label}</span><strong>{value ?? "—"}</strong></div>
}

function Policies({ items }: { items: LifecyclePolicyVersion[] }) {
  return <TableSection title="已发布保留策略" description="版本、时长和清除行为来自 Lifecycle，不在 Console 保存策略副本。" count={items.length}>{items.length ? <table className="data-table"><thead><tr><th>策略</th><th>Owner</th><th>分类</th><th>默认 / 最短</th><th>备份行为</th><th>清除行为</th><th>修订</th><th>发布时间</th></tr></thead><tbody>{items.map((item) => <tr key={`${item.policy.key}.${item.revision}`}><td data-label="策略"><strong>{item.policy.key}</strong><small className="table-description">版本 {item.policy.version}</small></td><td data-label="Owner"><code>{item.policy.owner}</code></td><td data-label="分类">{policyClass(item.policy.class)}</td><td data-label="默认 / 最短">{durationDays(item.policy.default_retention)} / {durationDays(item.policy.minimum_retention)}</td><td data-label="备份行为">{backupBehavior(item.policy.backup_behavior)}</td><td data-label="清除行为">{eraseBehavior(item.policy.erase_behavior)}</td><td data-label="修订">R{item.revision}</td><td data-label="发布时间">{formatDate(item.published_at)}</td></tr>)}</tbody></table> : <Empty icon={<FileClock />} title="尚未发布保留策略" text="发布首个策略后，Lifecycle 才会按 Owner 执行预览和清理。" />}</TableSection>
}

function Holds({ items, canEnd, onEnd }: { items: LifecycleLegalHold[]; canEnd: boolean; onEnd: (hold: LifecycleLegalHold) => void }) {
  return <TableSection title="Legal Hold" description="Hold 会直接参与 Lifecycle eligibility 判定，命中的数据不会被归档或清除。" count={items.length}>{items.length ? <table className="data-table"><thead><tr><th>Hold</th><th>作用范围</th><th>原因</th><th>授权方</th><th>复核时间</th><th>状态</th><th className="actions-column">操作</th></tr></thead><tbody>{items.map((hold) => <tr key={hold.hold_id}><td data-label="Hold"><code>{hold.hold_id}</code><small className="table-description">{hold.audit_evidence}</small></td><td data-label="作用范围">{[hold.owner, hold.resource_type, hold.resource_id].filter(Boolean).join(" / ") || "租户全局"}</td><td data-label="原因">{hold.reason}</td><td data-label="授权方">{hold.authority}</td><td data-label="复核时间">{formatDate(hold.review_at)}</td><td data-label="状态"><span className={`status-label status-${hold.ends_at ? "disabled" : "active"}`}>{hold.ends_at ? `已结束 · ${formatDate(hold.ends_at)}` : "生效中"}</span></td><td data-label="操作" className="actions-column"><div className="row-actions">{canEnd && !hold.ends_at && <Button size="sm" variant="ghost" onClick={() => onEnd(hold)}>结束</Button>}</div></td></tr>)}</tbody></table> : <Empty icon={<Gavel />} title="没有 Legal Hold" text="当前没有阻止生命周期清理的合规保全。" />}</TableSection>
}

function Subjects({ items, session, busyID, onPreview, onDownload, onAction }: { items: LifecycleSubjectRequest[]; session: IdentitySession; busyID: string; onPreview: (request: LifecycleSubjectRequest) => void; onDownload: (request: LifecycleSubjectRequest) => void; onAction: (request: LifecycleSubjectRequest, action: "verify" | "approve" | "execute") => void }) {
  const allowed = (permission: string) => has(session, permission)
  return <TableSection title="数据主体请求" description="导出和删除必须依次完成身份验证、影响预览、独立批准和执行。列表响应不暴露主体标识。" count={items.length}>{items.length ? <table className="data-table lifecycle-subject-table"><thead><tr><th>请求</th><th>类型</th><th>状态</th><th>申请人</th><th>原因</th><th>备份待处理</th><th>更新时间</th><th className="actions-column">下一步</th></tr></thead><tbody>{items.map((request) => <tr key={request.request_id}><td data-label="请求"><code>{request.request_id}</code>{request.last_error && <small className="table-description lifecycle-error">{request.last_error}</small>}</td><td data-label="类型">{request.kind === "erase" ? "删除" : "导出"}</td><td data-label="状态"><span className={`status-label status-${subjectTone(request.status)}`}>{subjectStatus(request.status)}</span></td><td data-label="申请人"><code>{request.requested_by}</code></td><td data-label="原因">{request.reason}</td><td data-label="备份待处理">{request.backup_pending ? "是" : "否"}</td><td data-label="更新时间">{formatDate(request.updated_at)}</td><td data-label="下一步" className="actions-column"><div className="row-actions lifecycle-actions">{request.status === "pending_verification" && allowed("lifecycle.subject_requests.verify") && <Button size="sm" variant="ghost" onClick={() => onAction(request, "verify")}>验证</Button>}{request.status === "verified" && allowed("lifecycle.subject_requests.preview") && <Button size="sm" variant="ghost" disabled={busyID === request.request_id} onClick={() => onPreview(request)}>预览</Button>}{request.status === "previewed" && allowed("lifecycle.subject_requests.approve") && <Button size="sm" variant="ghost" disabled={request.requested_by === session.user.id} onClick={() => onAction(request, "approve")}>{request.requested_by === session.user.id ? "需另一管理员" : "批准"}</Button>}{(request.status === "approved" || request.status === "failed") && allowed("lifecycle.subject_requests.execute") && <Button size="sm" variant="ghost" onClick={() => onAction(request, "execute")}>执行</Button>}{request.kind === "export" && request.status === "succeeded" && allowed("lifecycle.subject_exports.download") && <Button size="sm" variant="ghost" disabled={busyID === request.request_id} onClick={() => onDownload(request)}>下载</Button>}</div></td></tr>)}</tbody></table> : <Empty icon={<UserRoundCheck />} title="没有主体请求" text="主体导出与删除请求会在这里按治理状态推进。" />}</TableSection>
}

function Evidence({ erasures, archive, canReconcile, onReconcile }: { erasures: LifecycleExternalErasure[]; archive: LifecycleArchiveEntry[]; canReconcile: boolean; onReconcile: (erasure: LifecycleExternalErasure) => void }) {
  return <div className="lifecycle-evidence"><TableSection title="外部删除回执" description="外部 Connector 返回的删除任务必须附证据核销。" count={erasures.length}>{erasures.length ? <table className="data-table"><thead><tr><th>请求</th><th>Connector</th><th>Provider 引用</th><th>状态</th><th>证据</th><th className="actions-column">操作</th></tr></thead><tbody>{erasures.map((item) => <tr key={item.request_id}><td data-label="请求"><code>{item.request_id}</code><small className="table-description">父请求 {item.parent_request_id}</small></td><td data-label="Connector">{item.connector_key}</td><td data-label="Provider 引用"><code>{item.provider_ref}</code></td><td data-label="状态"><span className={`status-label status-${item.reconciled_at ? "active" : "pending"}`}>{item.reconciled_at ? "已核销" : item.status}</span></td><td data-label="证据">{item.evidence || "—"}</td><td data-label="操作" className="actions-column"><div className="row-actions">{canReconcile && !item.reconciled_at && <Button size="sm" variant="ghost" onClick={() => onReconcile(item)}>核销</Button>}</div></td></tr>)}</tbody></table> : <Empty icon={<ShieldCheck />} title="没有外部删除任务" text="当前没有等待 Connector 核销的删除证据。" />}</TableSection><TableSection title="归档证据" description="归档只展示不可变证据摘要，不返回归档 Payload。" count={archive.length}>{archive.length ? <table className="data-table"><thead><tr><th>Artifact</th><th>Owner / 来源表</th><th>资源</th><th>策略</th><th>Job</th><th>Payload Hash</th><th>归档时间</th></tr></thead><tbody>{archive.map((item) => <tr key={item.artifact_id}><td data-label="Artifact"><code>{item.artifact_id}</code></td><td data-label="Owner / 来源表">{item.owner} / {item.source_table}</td><td data-label="资源"><code>{item.resource_id}</code></td><td data-label="策略">{item.policy_key} · {item.policy_version}</td><td data-label="Job"><code>{item.job_id}</code></td><td data-label="Payload Hash"><code>{item.payload_hash}</code></td><td data-label="归档时间">{formatDate(item.archived_at)}</td></tr>)}</tbody></table> : <Empty icon={<Archive />} title="没有归档证据" text="Lifecycle 尚未产生归档 Artifact。" />}</TableSection></div>
}

function PolicyDialog({ onClose, onCompleted }: { onClose: () => void; onCompleted: () => void }) {
  const [value, setValue] = useState({ key: "", version: "v1", owner: "", class: "product_retention", defaultDays: 365, minimumDays: 30, replayDays: 0, sensitivity: "", backup: "standard_restore_then_reconcile", erase: "anonymize", legalHold: true, tenantExtend: false, tenantReduce: false, checks: "", approvalRef: "", changePlanRef: "", operationReason: "" })
  const [submitting, setSubmitting] = useState(false); const [error, setError] = useState<unknown>(null)
  async function submit(event: FormEvent) { event.preventDefault(); setSubmitting(true); setError(null); try { const policy: LifecycleRetentionPolicy = { key: value.key.trim(), version: value.version.trim(), owner: value.owner.trim(), class: value.class, sensitivity: split(value.sensitivity), default_retention: days(value.defaultDays), minimum_retention: days(value.minimumDays), replay_window: days(value.replayDays), tenant_may_extend: value.tenantExtend, tenant_may_reduce: value.tenantReduce, legal_hold_eligible: value.legalHold, backup_behavior: value.backup, erase_behavior: value.erase, required_reference_checks: split(value.checks) }; await projectClient.lifecycle.publishPolicy({ policy, approval_ref: value.approvalRef.trim() || undefined, change_plan_ref: value.changePlanRef.trim() || undefined }, value.operationReason); onCompleted() } catch (cause) { setError(cause) } finally { setSubmitting(false) } }
  return <Dialog title="发布保留策略" owner="domainry-lifecycle" onClose={onClose}><form onSubmit={submit}><div className="editor-fields"><Field label="策略 Key" required><Input required value={value.key} onChange={(event) => setValue({ ...value, key: event.target.value })} /></Field><Field label="版本" required><Input required value={value.version} onChange={(event) => setValue({ ...value, version: event.target.value })} /></Field><Field label="Owner" required><Input required value={value.owner} onChange={(event) => setValue({ ...value, owner: event.target.value })} /></Field><Field label="保留分类"><select value={value.class} onChange={(event) => setValue({ ...value, class: event.target.value })}><option value="product_retention">产品数据</option><option value="legal_audit_retention">法务审计</option><option value="technical_ttl">技术 TTL</option><option value="user_requested_erase">用户请求删除</option></select></Field><Field label="默认保留天数" required><Input required type="number" min="1" value={value.defaultDays} onChange={(event) => setValue({ ...value, defaultDays: Number(event.target.value) })} /></Field><Field label="最短保留天数" required><Input required type="number" min="1" value={value.minimumDays} onChange={(event) => setValue({ ...value, minimumDays: Number(event.target.value) })} /></Field><Field label="重放窗口天数"><Input type="number" min="0" value={value.replayDays} onChange={(event) => setValue({ ...value, replayDays: Number(event.target.value) })} /></Field><Field label="敏感级别"><Input placeholder="pii, sensitive" value={value.sensitivity} onChange={(event) => setValue({ ...value, sensitivity: event.target.value })} /></Field><Field label="备份行为"><select value={value.backup} onChange={(event) => setValue({ ...value, backup: event.target.value })}><option value="standard_restore_then_reconcile">恢复后核销</option><option value="delayed_erase_after_restore">恢复后延迟删除</option><option value="compliance_locked">合规锁定</option></select></Field><Field label="清除行为"><select value={value.erase} onChange={(event) => setValue({ ...value, erase: event.target.value })}><option value="delete">删除</option><option value="anonymize">匿名化</option><option value="not_eligible">不可清除</option></select></Field><Field label="引用检查"><Input placeholder="outbox, active_process" value={value.checks} onChange={(event) => setValue({ ...value, checks: event.target.value })} /></Field><div className="lifecycle-checkboxes"><CheckField label="允许 Legal Hold" checked={value.legalHold} onChange={(checked) => setValue({ ...value, legalHold: checked })} /><CheckField label="租户可延长" checked={value.tenantExtend} onChange={(checked) => setValue({ ...value, tenantExtend: checked })} /><CheckField label="租户可缩短" checked={value.tenantReduce} onChange={(checked) => setValue({ ...value, tenantReduce: checked })} /></div><Field label="审批引用"><Input value={value.approvalRef} onChange={(event) => setValue({ ...value, approvalRef: event.target.value })} /></Field><Field label="变更计划引用"><Input value={value.changePlanRef} onChange={(event) => setValue({ ...value, changePlanRef: event.target.value })} /></Field><Field label="发布原因" required wide><textarea required value={value.operationReason} onChange={(event) => setValue({ ...value, operationReason: event.target.value })} /></Field>{error != null && <FailureNotice cause={error} compact />}</div><DialogFooter onClose={onClose} submitting={submitting} label="发布策略" /></form></Dialog>
}

function HoldDialog({ onClose, onCompleted }: { onClose: () => void; onCompleted: () => void }) {
  const [value, setValue] = useState({ owner: "", resourceType: "", resourceID: "", reason: "", authority: "", startsAt: localDate(new Date()), reviewAt: localDate(new Date(Date.now() + 30 * 86400000)), evidence: "", operationReason: "" }); const [submitting, setSubmitting] = useState(false); const [error, setError] = useState<unknown>(null)
  async function submit(event: FormEvent) { event.preventDefault(); setSubmitting(true); setError(null); try { await projectClient.lifecycle.createLegalHold({ owner: value.owner.trim() || undefined, resource_type: value.resourceType.trim() || undefined, resource_id: value.resourceID.trim() || undefined, reason: value.reason, authority: value.authority, starts_at: iso(value.startsAt), review_at: iso(value.reviewAt), audit_evidence: value.evidence }, value.operationReason); onCompleted() } catch (cause) { setError(cause) } finally { setSubmitting(false) } }
  return <Dialog title="新增 Legal Hold" owner="domainry-lifecycle" onClose={onClose}><form onSubmit={submit}><div className="editor-fields"><Field label="Owner"><Input value={value.owner} onChange={(event) => setValue({ ...value, owner: event.target.value })} /></Field><Field label="资源类型"><Input value={value.resourceType} onChange={(event) => setValue({ ...value, resourceType: event.target.value })} /></Field><Field label="资源 ID"><Input value={value.resourceID} onChange={(event) => setValue({ ...value, resourceID: event.target.value })} /></Field><Field label="授权方" required><Input required value={value.authority} onChange={(event) => setValue({ ...value, authority: event.target.value })} /></Field><Field label="开始时间" required><Input type="datetime-local" required value={value.startsAt} onChange={(event) => setValue({ ...value, startsAt: event.target.value })} /></Field><Field label="复核时间" required><Input type="datetime-local" required value={value.reviewAt} onChange={(event) => setValue({ ...value, reviewAt: event.target.value })} /></Field><Field label="Hold 原因" required wide><textarea required value={value.reason} onChange={(event) => setValue({ ...value, reason: event.target.value })} /></Field><Field label="审计证据引用" required wide><Input required value={value.evidence} onChange={(event) => setValue({ ...value, evidence: event.target.value })} /></Field><Field label="操作原因" required wide><textarea required value={value.operationReason} onChange={(event) => setValue({ ...value, operationReason: event.target.value })} /></Field>{error != null && <FailureNotice cause={error} compact />}</div><DialogFooter onClose={onClose} submitting={submitting} label="启用 Hold" /></form></Dialog>
}

function EndHoldDialog({ hold, onClose, onCompleted }: { hold: LifecycleLegalHold; onClose: () => void; onCompleted: () => void }) {
  const [authority, setAuthority] = useState(hold.authority); const [evidence, setEvidence] = useState(""); const [reason, setReason] = useState(""); const [submitting, setSubmitting] = useState(false); const [error, setError] = useState<unknown>(null)
  async function submit(event: FormEvent) { event.preventDefault(); setSubmitting(true); setError(null); try { await projectClient.lifecycle.endLegalHold(hold.hold_id, { authority, evidence, ended_at: new Date().toISOString() }, reason); onCompleted() } catch (cause) { setError(cause) } finally { setSubmitting(false) } }
  return <Dialog title="结束 Legal Hold" owner={hold.hold_id} onClose={onClose}><form onSubmit={submit}><div className="editor-fields"><Field label="解除授权方" required><Input required value={authority} onChange={(event) => setAuthority(event.target.value)} /></Field><Field label="解除证据" required><Input required value={evidence} onChange={(event) => setEvidence(event.target.value)} /></Field><Field label="操作原因" required wide><textarea required value={reason} onChange={(event) => setReason(event.target.value)} /></Field><Confirmation text="我确认结束后，此 Hold 将不再阻止命中数据的归档或清除。" />{error != null && <FailureNotice cause={error} compact />}</div><DialogFooter onClose={onClose} submitting={submitting} label="确认结束" /></form></Dialog>
}

function SubjectDialog({ onClose, onCompleted }: { onClose: () => void; onCompleted: () => void }) {
  const [kind, setKind] = useState<"export" | "erase">("export"); const [subjectType, setSubjectType] = useState("user"); const [subjectID, setSubjectID] = useState(""); const [reason, setReason] = useState(""); const [submitting, setSubmitting] = useState(false); const [error, setError] = useState<unknown>(null)
  async function submit(event: FormEvent) { event.preventDefault(); setSubmitting(true); setError(null); try { await projectClient.lifecycle.createSubjectRequest({ kind, subject_type: subjectType, subject_id: subjectID, reason }, reason); onCompleted() } catch (cause) { setError(cause) } finally { setSubmitting(false) } }
  return <Dialog title="新建主体请求" owner="domainry-lifecycle" onClose={onClose}><form onSubmit={submit}><div className="editor-fields"><Field label="请求类型"><select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}><option value="export">数据导出</option><option value="erase">数据删除</option></select></Field><Field label="主体类型" required><Input required value={subjectType} onChange={(event) => setSubjectType(event.target.value)} /></Field><Field label="主体标识" required wide><Input required value={subjectID} onChange={(event) => setSubjectID(event.target.value)} /></Field><Field label="申请原因" required wide><textarea required value={reason} onChange={(event) => setReason(event.target.value)} /></Field><p className="boundary-note">主体标识只提交给 Lifecycle。列表响应会主动清空主体标识、解析身份和二次验证引用。</p>{error != null && <FailureNotice cause={error} compact />}</div><DialogFooter onClose={onClose} submitting={submitting} label="登记请求" /></form></Dialog>
}

function SubjectActionDialog({ request, action, onClose, onCompleted }: { request: LifecycleSubjectRequest; action: "verify" | "approve" | "execute"; onClose: () => void; onCompleted: (message: string) => void }) {
  const [reason, setReason] = useState(""); const [secondFactor, setSecondFactor] = useState(""); const [confirmed, setConfirmed] = useState(false); const [submitting, setSubmitting] = useState(false); const [error, setError] = useState<unknown>(null); const needsConfirmation = action !== "verify"
  async function submit(event: FormEvent) { event.preventDefault(); setSubmitting(true); setError(null); try { if (action === "verify") await projectClient.lifecycle.verifySubjectRequest(request.request_id, secondFactor, reason); else if (action === "approve") await projectClient.lifecycle.approveSubjectRequest(request.request_id, reason); else await projectClient.lifecycle.executeSubjectRequest(request.request_id, reason); onCompleted(action === "verify" ? "主体身份已验证" : action === "approve" ? "主体请求已批准" : "主体请求已提交执行") } catch (cause) { setError(cause) } finally { setSubmitting(false) } }
  return <Dialog title={({ verify: "验证主体身份", approve: "批准主体请求", execute: "执行主体请求" })[action]} owner={request.request_id} onClose={onClose}><form onSubmit={submit}><div className="editor-fields">{action === "verify" && <Field label="二次验证引用" required wide><Input required value={secondFactor} onChange={(event) => setSecondFactor(event.target.value)} /></Field>}<Field label="操作原因" required wide><textarea required value={reason} onChange={(event) => setReason(event.target.value)} /></Field>{needsConfirmation && <label className="scheduler-confirm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span>我确认该操作会推进主体请求状态，并由 Lifecycle 留存审计与执行证据。</span></label>}{error != null && <FailureNotice cause={error} compact />}</div><DialogFooter onClose={onClose} submitting={submitting} disabled={!reason.trim() || action === "verify" && !secondFactor.trim() || needsConfirmation && !confirmed} label="确认操作" /></form></Dialog>
}

function ReconcileDialog({ erasure, onClose, onCompleted }: { erasure: LifecycleExternalErasure; onClose: () => void; onCompleted: () => void }) {
  const [evidence, setEvidence] = useState(""); const [reason, setReason] = useState(""); const [confirmed, setConfirmed] = useState(false); const [submitting, setSubmitting] = useState(false); const [error, setError] = useState<unknown>(null)
  async function submit(event: FormEvent) { event.preventDefault(); setSubmitting(true); setError(null); try { await projectClient.lifecycle.reconcileExternalErasure(erasure.request_id, evidence, reason); onCompleted() } catch (cause) { setError(cause) } finally { setSubmitting(false) } }
  return <Dialog title="核销外部删除" owner={erasure.request_id} onClose={onClose}><form onSubmit={submit}><div className="editor-fields"><Field label="Provider 证据" required wide><textarea required value={evidence} onChange={(event) => setEvidence(event.target.value)} /></Field><Field label="操作原因" required wide><textarea required value={reason} onChange={(event) => setReason(event.target.value)} /></Field><label className="scheduler-confirm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span>我确认外部系统已经完成删除，证据可供后续审计复核。</span></label>{error != null && <FailureNotice cause={error} compact />}</div><DialogFooter onClose={onClose} submitting={submitting} disabled={!confirmed} label="确认核销" /></form></Dialog>
}

function TableSection({ title, description, count, children }: { title: string; description: string; count: number; children: ReactNode }) { return <section className="catalog-section"><header><div><p className="page-eyebrow">Lifecycle</p><h2>{title}</h2><p>{description}</p></div><span className="table-total">共 {count} 条</span></header><div className="data-region">{children}</div></section> }
function Dialog({ title, owner, children, onClose }: { title: string; owner: string; children: ReactNode; onClose: () => void }) { return <AccessibleDialog ariaLabel={title} onClose={onClose}><header><div><p className="page-eyebrow">{owner}</p><h2>{title}</h2></div><Button variant="ghost" size="icon" aria-label="关闭对话框" onClick={onClose}><X /></Button></header>{children}</AccessibleDialog> }
function DialogFooter({ onClose, submitting, label, disabled = false }: { onClose: () => void; submitting: boolean; label: string; disabled?: boolean }) { return <footer><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button type="submit" disabled={submitting || disabled}>{submitting ? "正在提交…" : label}</Button></footer> }
function Field({ label, required = false, wide = false, children }: { label: string; required?: boolean; wide?: boolean; children: ReactNode }) { return <label className={`form-field${wide ? " guard-rules" : ""}`}><span>{label}{required && <em>必填</em>}</span>{children}</label> }
function CheckField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) { return <label><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /><span>{label}</span></label> }
function Confirmation({ text }: { text: string }) { const [checked, setChecked] = useState(false); return <label className="scheduler-confirm"><input required type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} /><span>{text}</span></label> }
function Empty({ icon, title, text }: { icon: ReactNode; title: string; text: string }) { return <SurfaceState tone="empty" icon={icon} title={title} description={text} /> }
function Loading() { return <SurfaceState tone="loading" title="正在读取生命周期事实" /> }
function has(session: IdentitySession, permission: string) { return (session.permissions ?? []).some((value) => value.split(";", 1)[0] === permission) }
function split(value: string) { return value.split(",").map((item) => item.trim()).filter(Boolean) }
function days(value: number) { return Math.max(0, value) * 24 * 60 * 60 * 1_000_000_000 }
function durationDays(value: number) { return `${Math.round(value / 1_000_000_000 / 60 / 60 / 24)} 天` }
function iso(value: string) { return new Date(value).toISOString() }
function localDate(value: Date) { const shifted = new Date(value.getTime() - value.getTimezoneOffset() * 60000); return shifted.toISOString().slice(0, 16) }
function formatDate(value?: string) { if (!value) return "—"; const date = new Date(value); return Number.isNaN(date.getTime()) ? value : date.toLocaleString("zh-CN", { dateStyle: "short", timeStyle: "short" }) }
function policyClass(value: string) { return ({ product_retention: "产品数据", legal_audit_retention: "法务审计", technical_ttl: "技术 TTL", user_requested_erase: "用户请求删除" } as Record<string, string>)[value] ?? value }
function backupBehavior(value: string) { return ({ standard_restore_then_reconcile: "恢复后核销", delayed_erase_after_restore: "恢复后延迟删除", compliance_locked: "合规锁定" } as Record<string, string>)[value] ?? value }
function eraseBehavior(value: string) { return ({ delete: "删除", anonymize: "匿名化", not_eligible: "不可清除" } as Record<string, string>)[value] ?? value }
function subjectStatus(value: string) { return ({ pending_verification: "待验证", verified: "已验证", previewed: "已预览", approved: "已批准", executing: "执行中", succeeded: "已完成", failed: "失败" } as Record<string, string>)[value] ?? value }
function subjectTone(value: string) { if (value === "succeeded") return "active"; if (value === "failed") return "failed"; if (value === "executing") return "busy"; return "pending" }
