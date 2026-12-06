import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react"
import { Check, Cloud, RefreshCw, Rocket, ShieldAlert, X } from "lucide-react"

import { AccessibleDialog } from "@/components/AccessibleDialog"
import { FailureNotice, SurfaceState } from "@/components/SurfaceState"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { projectClient, type DeliveryRelease, type DeliveryRun } from "@/project-client"

type DeliveryCommand =
  | { kind: "prepare"; run: DeliveryRun }
  | { kind: "approve" | "reconcile"; run: DeliveryRun; release: DeliveryRelease }

export function DeliveryPage() {
  const [runs, setRuns] = useState<DeliveryRun[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const [command, setCommand] = useState<DeliveryCommand | null>(null)
  const releases = useMemo(() => runs.flatMap((run) => run.releases.map((release) => ({ run, release }))), [runs])

  const load = useCallback(() => {
    setLoading(true); setError(null)
    void projectClient.delivery.runs().then((page) => setRuns(page.data)).catch(setError).finally(() => setLoading(false))
  }, [])

  useEffect(load, [load])

  return <div className="workspace-page">
    <header className="page-heading"><div><p className="page-eyebrow">Delivery Control</p><h1>部署管理</h1><p>Delivery 持有 Release、目标环境、部署回执和对账状态；Console 只展示权威投影并提交当前允许的人工命令。</p></div></header>
    <div className="owner-strip"><span><Check />权威数据源</span><code>domainry-delivery</code><span className="owner-status">Revision CAS · Source-owned Receipt</span></div>
    <div className="automation-boundary"><ShieldAlert /><div><strong>回滚能力尚未发布</strong><span>当前 Delivery 契约提供发布准备、审批、系统部署结果、失败重发和人工对账，没有 rollback command。Console 不用本地状态机伪造回滚；只有 Source Owner 发布正式动作后才开放入口。</span></div></div>
    {notice && <div className="notice success" role="status"><Check />{notice}<button aria-label="关闭" onClick={() => setNotice("")}><X /></button></div>}
    {error != null && <FailureNotice cause={error} action={load} actionLabel="重试" />}
    <section className="catalog-section"><header><div><p className="page-eyebrow">Release Evidence</p><h2>发布与部署回执</h2><p>状态、环境和回执直接来自 DeliveryRun，不根据前端请求结果推测部署成功。</p></div><div className="row-actions"><span className="table-total">{runs.length} 个 Run · {releases.length} 个 Release</span><Button size="sm" variant="outline" onClick={load}><RefreshCw />刷新</Button></div></header><div className="data-region" aria-busy={loading}>{loading ? <SurfaceState tone="loading" title="正在读取发布与部署证据" /> : releases.length ? <table className="data-table"><thead><tr><th>产品 / Run</th><th>版本</th><th>目标环境</th><th>代码 Revision</th><th>部署结果</th><th>回执</th><th>状态</th><th className="actions-column">操作</th></tr></thead><tbody>{releases.map(({ run, release }) => { const attempt = release.deployment_attempts.at(-1); return <tr key={`${run.id}.${release.id}`}><td data-label="产品 / Run"><strong>{run.product.name}</strong><small className="table-description">{run.name} · {run.id}</small></td><td data-label="版本"><strong>{release.version}</strong><small className="table-description">{release.id}</small></td><td data-label="目标环境">{release.environment_ref}</td><td data-label="代码 Revision" className="mono">{release.code_revision || "—"}</td><td data-label="部署结果">{attempt ? <span className={`status-label status-${attempt.outcome}`}>{deploymentOutcome(attempt.outcome)}</span> : "尚未部署"}</td><td data-label="回执"><strong>{attempt?.receipt_ref || "—"}</strong><small className="table-description">{attempt?.launch_url || ""}</small></td><td data-label="状态"><span className={`status-label status-${release.status}`}>{releaseStatus(release.status)}</span></td><td data-label="操作" className="row-actions automation-actions">{hasHumanAction(run, "release.approve", release.id) && <Button size="sm" variant="outline" onClick={() => setCommand({ kind: "approve", run, release })}>审批</Button>}{hasHumanAction(run, "release.reconcile", release.id) && <Button size="sm" variant="outline" onClick={() => setCommand({ kind: "reconcile", run, release })}>对账</Button>}</td></tr>})}</tbody></table> : <SurfaceState tone="empty" icon={<Cloud />} title="还没有 Release" description="DeliveryRun 进入发布阶段并完成 Release 准备后，目标环境和部署证据会显示在这里。" />}</div></section>
    <section className="catalog-section"><header><div><p className="page-eyebrow">Delivery Runs</p><h2>交付运行</h2><p>Release 只能从满足门禁的 DeliveryRun 准备；按钮由 Source Owner 投影的可用动作决定。</p></div></header><div className="data-region">{runs.length ? <table className="data-table"><thead><tr><th>Run</th><th>Feature</th><th>阶段</th><th>Revision</th><th>发布门禁</th><th>更新时间</th><th className="actions-column">操作</th></tr></thead><tbody>{runs.map((run) => <tr key={run.id}><td data-label="Run"><strong>{run.name}</strong><small className="table-description">{run.id}</small></td><td data-label="Feature">{run.feature.title}</td><td data-label="阶段"><span className={`status-label status-${run.stage}`}>{stageLabel(run.stage)}</span></td><td data-label="Revision" className="mono">{run.revision}</td><td data-label="发布门禁">{run.workflow.release_gates.length ? `${run.workflow.release_gates.filter((gate) => gate.ok).length}/${run.workflow.release_gates.length} 通过` : "—"}</td><td data-label="更新时间">{formatDeliveryTime(run.updated_at)}</td><td data-label="操作" className="row-actions automation-actions">{hasHumanAction(run, "release.prepare") && <Button size="sm" onClick={() => setCommand({ kind: "prepare", run })}><Rocket />准备发布</Button>}</td></tr>)}</tbody></table> : !loading && <SurfaceState tone="empty" icon={<Rocket />} title="还没有 DeliveryRun" description="交付流程创建运行后会出现在这里。" />}</div></section>
    {command && <DeliveryCommandDialog value={command} onClose={() => setCommand(null)} onCompleted={() => { setCommand(null); setNotice("Delivery 命令已完成"); load() }} />}
  </div>
}

function DeliveryCommandDialog({ value, onClose, onCompleted }: { value: DeliveryCommand; onClose: () => void; onCompleted: () => void }) {
  const [version, setVersion] = useState("")
  const [environmentRef, setEnvironmentRef] = useState(value.kind === "prepare" ? "" : value.release.environment_ref)
  const [outcome, setOutcome] = useState<"success" | "failure" | "cancelled" | "unknown">("unknown")
  const [launchURL, setLaunchURL] = useState("")
  const [receiptRef, setReceiptRef] = useState("")
  const [reason, setReason] = useState("")
  const [confirmed, setConfirmed] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const requiresConfirmation = value.kind !== "prepare"

  async function submit(event: FormEvent) {
    event.preventDefault(); setSubmitting(true); setError(null)
    try {
      if (value.kind === "prepare") await projectClient.delivery.command(value.run, "release.prepare", { version: version.trim(), environment_ref: environmentRef.trim() }, reason)
      if (value.kind === "approve") await projectClient.delivery.command(value.run, "release.approve", { release_id: value.release.id }, reason, true)
      if (value.kind === "reconcile") await projectClient.delivery.command(value.run, "release.reconcile", { release_id: value.release.id, outcome, launch_url: launchURL.trim(), receipt_ref: receiptRef.trim() }, reason, true)
      onCompleted()
    } catch (cause) { setError(cause) } finally { setSubmitting(false) }
  }

  return <AccessibleDialog ariaLabel={commandTitle(value)} onClose={onClose}><header><div><p className="page-eyebrow">domainry-delivery</p><h2>{commandTitle(value)}</h2></div><Button size="icon" variant="ghost" aria-label="关闭" onClick={onClose}><X /></Button></header><form onSubmit={submit}><div className="editor-fields"><div className="scheduler-command-target"><span>DeliveryRun</span><code>{value.run.id} · Revision {value.run.revision}</code></div>{value.kind === "prepare" && <div className="form-grid"><label className="form-field"><span>版本<em>必填</em></span><Input required value={version} onChange={(event) => setVersion(event.target.value)} placeholder="2026.12.1" /></label><label className="form-field"><span>目标环境<em>必填</em></span><Input required value={environmentRef} onChange={(event) => setEnvironmentRef(event.target.value)} placeholder="production" /></label></div>}{value.kind === "reconcile" && <div className="form-grid"><label className="form-field"><span>权威结果<em>必填</em></span><select value={outcome} onChange={(event) => setOutcome(event.target.value as typeof outcome)}><option value="unknown">未知</option><option value="success">成功</option><option value="failure">失败</option><option value="cancelled">已取消</option></select></label><label className="form-field"><span>目标环境</span><Input value={environmentRef} disabled /></label><label className="form-field"><span>Launch URL</span><Input value={launchURL} onChange={(event) => setLaunchURL(event.target.value)} /></label><label className="form-field"><span>回执引用</span><Input value={receiptRef} onChange={(event) => setReceiptRef(event.target.value)} /></label></div>}<label className="form-field guard-rules"><span>业务原因<em>必填</em></span><textarea required value={reason} onChange={(event) => setReason(event.target.value)} /></label>{requiresConfirmation && <label className="scheduler-confirm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span>我确认该操作会修改 Release 权威状态，并保留 Revision、幂等和审计证据。</span></label>}{error != null && <FailureNotice cause={error} compact />}</div><footer><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button type="submit" disabled={submitting || !reason.trim() || requiresConfirmation && !confirmed}>{submitting ? "正在提交…" : "确认提交"}</Button></footer></form></AccessibleDialog>
}

function hasHumanAction(run: DeliveryRun, command: string, targetID = "") {
  return run.workflow.available_actions.some((action) => action.actor_kind === "human" && action.command === command && (!targetID || action.target_id === targetID))
}

function commandTitle(value: DeliveryCommand) { return value.kind === "prepare" ? "准备 Release" : value.kind === "approve" ? "审批 Release" : "对账部署结果" }
function releaseStatus(value: DeliveryRelease["status"]) { return ({ draft: "草稿", approved: "已审批", cancelled: "已取消", live: "已上线", failed: "失败", needs_reconciliation: "待对账" } as Record<string, string>)[value] ?? value }
function deploymentOutcome(value: string) { return ({ success: "成功", failure: "失败", cancelled: "已取消", unknown: "未知" } as Record<string, string>)[value] ?? value }
function stageLabel(value: string) { return ({ development: "开发", testing: "测试", acceptance: "验收", release: "发布", live: "在线" } as Record<string, string>)[value] ?? value }
function formatDeliveryTime(value: number | string) { const date = typeof value === "number" ? new Date(value * 1000) : new Date(value); return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString("zh-CN", { dateStyle: "short", timeStyle: "short" }) }
