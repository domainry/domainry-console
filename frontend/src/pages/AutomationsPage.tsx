import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from "react"
import { CalendarClock, Check, CirclePlay, Clock3, RefreshCw, RotateCcw, ShieldAlert, X } from "lucide-react"

import type { IdentitySession } from "@/auth-client"
import { AccessibleDialog } from "@/components/AccessibleDialog"
import { FailureNotice, SurfaceState } from "@/components/SurfaceState"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { projectClient, type SchedulerDeadLetter, type SchedulerDefinition, type SchedulerRun } from "@/project-client"

type Tab = "definitions" | "runs" | "dead-letters"
type Command =
  | { kind: "run"; definition: SchedulerDefinition }
  | { kind: "reschedule"; definition: SchedulerDefinition }
  | { kind: "retry" | "cancel"; run: SchedulerRun }
  | { kind: "resolve" | "requeue"; deadLetter: SchedulerDeadLetter }

export function AutomationsPage({ session }: { session: IdentitySession }) {
  const tabs = useMemo(() => [
    has(session, "scheduler.definitions.list") && { key: "definitions" as const, label: "计划定义", icon: CalendarClock },
    has(session, "scheduler.state.get") && { key: "runs" as const, label: "执行记录", icon: Clock3 },
    has(session, "scheduler.state.get") && { key: "dead-letters" as const, label: "失败任务", icon: ShieldAlert },
  ].filter(Boolean) as Array<{ key: Tab; label: string; icon: typeof CalendarClock }>, [session])
  const [tab, setTab] = useState<Tab>(tabs[0]?.key ?? "definitions")
  const [definitions, setDefinitions] = useState<SchedulerDefinition[]>([])
  const [runs, setRuns] = useState<SchedulerRun[]>([])
  const [deadLetters, setDeadLetters] = useState<SchedulerDeadLetter[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const [command, setCommand] = useState<Command | null>(null)
  const canReadDefinitions = has(session, "scheduler.definitions.list")
  const canReadState = has(session, "scheduler.state.get")
  const canSimulate = has(session, "scheduler.definitions.simulate")
  const canRun = has(session, "scheduler.definitions.run")
  const canReschedule = has(session, "scheduler.definitions.reschedule")
  const canRetry = has(session, "scheduler.runs.retry")
  const canCancel = has(session, "scheduler.runs.cancel")
  const canResolve = has(session, "scheduler.dead_letters.resolve")
  const canRequeue = has(session, "scheduler.dead_letters.requeue")

  useEffect(() => {
    if (!tabs.some((candidate) => candidate.key === tab) && tabs[0]) setTab(tabs[0].key)
  }, [tab, tabs])

  const load = useCallback(() => {
    setLoading(true); setError(null)
    const definitionsRequest = canReadDefinitions ? projectClient.scheduler.definitions() : Promise.resolve({ items: [], count: 0 })
    const stateRequest = canReadState ? projectClient.scheduler.state() : Promise.resolve({ provisioned: false, runs: [], dead_letters: [] })
    void Promise.all([definitionsRequest, stateRequest]).then(([definitionPage, state]) => {
      setDefinitions(definitionPage.items)
      setRuns(state.runs)
      setDeadLetters(state.dead_letters)
    }).catch((cause) => setError(cause)).finally(() => setLoading(false))
  }, [canReadDefinitions, canReadState])

  useEffect(load, [load])

  async function simulate(definition: SchedulerDefinition) {
    try {
      const result = await projectClient.scheduler.simulate(definition.key)
      setNotice(`模拟通过；下一次运行：${formatDate(String(result.next_run_at ?? ""))}`)
    } catch (cause) { setError(cause) }
  }

  return <div className="workspace-page">
    <header className="page-heading"><div><p className="page-eyebrow">Scheduler Operations</p><h1>自动化</h1><p>Scheduler 持有计划窗口、Run、重试和死信；Console 只执行精确授权的管理命令并展示不可变证据。</p></div></header>
    <div className="owner-strip"><span><Check />权威数据源</span><code>domainry-scheduler</code><span className="owner-status">幂等命令 · Fencing Run</span></div>
    <div className="automation-boundary"><CalendarClock /><div><strong>定义由 Source 发布</strong><span>当前 Scheduler 契约把定义作为 source-controlled JSON 发布。Console 不创建旁路计划，只做读取、模拟、运行、重新排期与失败恢复。</span></div></div>
    <div className="automation-tabs guard-tabs" role="tablist" aria-label="自动化视图">{tabs.map((candidate) => { const Icon = candidate.icon; return <button key={candidate.key} role="tab" aria-selected={tab === candidate.key} className={tab === candidate.key ? "is-active" : ""} onClick={() => setTab(candidate.key)}><Icon />{candidate.label}</button> })}</div>
    {notice && <div className="notice success"><Check />{notice}<button aria-label="关闭" onClick={() => setNotice("")}><X /></button></div>}
    {error != null && <FailureNotice cause={error} action={load} actionLabel="重试" />}
    {!tabs.length ? <SurfaceState tone="denied" icon={<CalendarClock />} title="没有 Scheduler 读取权限" description="请分配计划定义或运行状态 Capability。" /> : tab === "definitions" ? <DefinitionsTable values={definitions} loading={loading} canSimulate={canSimulate} canRun={canRun} canReschedule={canReschedule} onSimulate={simulate} onCommand={setCommand} /> : tab === "runs" ? <RunsTable values={runs} loading={loading} canRetry={canRetry} canCancel={canCancel} onCommand={setCommand} /> : <DeadLettersTable values={deadLetters} loading={loading} canResolve={canResolve} canRequeue={canRequeue} onCommand={setCommand} />}
    {command && <SchedulerCommandDialog command={command} onClose={() => setCommand(null)} onCompleted={() => { setCommand(null); setNotice("Scheduler 命令已完成"); load() }} />}
  </div>
}

function DefinitionsTable({ values, loading, canSimulate, canRun, canReschedule, onSimulate, onCommand }: { values: SchedulerDefinition[]; loading: boolean; canSimulate: boolean; canRun: boolean; canReschedule: boolean; onSimulate: (value: SchedulerDefinition) => void; onCommand: (value: Command) => void }) {
  return <section className="catalog-section"><header><div><p className="page-eyebrow">Definitions</p><h2>计划定义</h2><p>同时支持一次性、Cron、固定间隔和业务日历计划；具体类型以 Scheduler 发布定义为准。</p></div><span className="table-total">共 {values.length} 条</span></header><div className="data-region" aria-busy={loading}>{loading ? <Loading /> : values.length ? <table className="data-table"><thead><tr><th>计划</th><th>类型</th><th>表达式</th><th>时区</th><th>目标</th><th>下次运行</th><th>状态</th><th className="actions-column">操作</th></tr></thead><tbody>{values.map((definition) => <tr key={definition.key}><td data-label="计划"><strong>{definition.name || definition.key}</strong><small className="table-description">{definition.key}</small></td><td data-label="类型">{scheduleType(definition.schedule_type)}</td><td data-label="表达式" className="mono">{scheduleExpression(definition)}</td><td data-label="时区">{definition.timezone || "UTC"}</td><td data-label="目标"><strong>{definition.target_type || "—"}</strong><small className="table-description">{definition.target_key || "—"}</small></td><td data-label="下次运行">{formatDate(definition.next_run_at)}</td><td data-label="状态"><span className={`status-label status-${definition.status}`}>{statusLabel(definition.status)}</span></td><td data-label="操作" className="row-actions automation-actions">{canSimulate && <Button size="sm" variant="outline" onClick={() => void onSimulate(definition)}>模拟</Button>}{canRun && definition.status === "enabled" && <Button size="sm" variant="outline" onClick={() => onCommand({ kind: "run", definition })}><CirclePlay />运行</Button>}{canReschedule && <Button size="icon" variant="ghost" aria-label="重新排期" onClick={() => onCommand({ kind: "reschedule", definition })}><CalendarClock /></Button>}</td></tr>)}</tbody></table> : <EmptyState icon={<CalendarClock />} title="还没有已发布的计划定义" description="计划由项目的 source-controlled JSON 发布；发布后会自动出现在这里。" />}</div></section>
}

function RunsTable({ values, loading, canRetry, canCancel, onCommand }: { values: SchedulerRun[]; loading: boolean; canRetry: boolean; canCancel: boolean; onCommand: (value: Command) => void }) {
  return <section className="catalog-section"><header><div><p className="page-eyebrow">Run Evidence</p><h2>执行记录</h2><p>展示窗口、尝试次数和下游回执，不复制业务执行正文。</p></div><span className="table-total">共 {values.length} 条</span></header><div className="data-region" aria-busy={loading}>{loading ? <Loading /> : values.length ? <table className="data-table"><thead><tr><th>Run</th><th>计划</th><th>状态</th><th>尝试</th><th>计划时间</th><th>下游回执</th><th>更新时间</th><th className="actions-column">操作</th></tr></thead><tbody>{values.map((run) => <tr key={run.run_id}><td data-label="Run" className="mono">{run.run_id}</td><td data-label="计划" className="mono">{run.definition_key || "—"}</td><td data-label="状态"><span className={`status-label status-${run.status}`}>{statusLabel(run.status)}</span></td><td data-label="尝试">{run.attempt ?? 0}</td><td data-label="计划时间">{formatDate(run.scheduled_for)}</td><td data-label="下游回执">{run.downstream_receipt ? `${run.downstream_receipt.owner || "downstream"} · ${statusLabel(run.downstream_receipt.status)}` : "—"}</td><td data-label="更新时间">{formatDate(run.updated_at)}</td><td data-label="操作" className="row-actions automation-actions">{canRetry && ["failed", "dead_letter"].includes(run.status) && <Button size="sm" variant="outline" onClick={() => onCommand({ kind: "retry", run })}><RefreshCw />重试</Button>}{canCancel && ["pending", "retrying", "leased", "running"].includes(run.status) && <Button size="sm" variant="ghost" onClick={() => onCommand({ kind: "cancel", run })}>取消</Button>}</td></tr>)}</tbody></table> : <EmptyState icon={<Clock3 />} title="还没有执行记录" description="计划触发或手动运行后，Scheduler 的 Run 证据会显示在这里。" />}</div></section>
}

function DeadLettersTable({ values, loading, canResolve, canRequeue, onCommand }: { values: SchedulerDeadLetter[]; loading: boolean; canResolve: boolean; canRequeue: boolean; onCommand: (value: Command) => void }) {
  return <section className="catalog-section"><header><div><p className="page-eyebrow">Dead Letters</p><h2>失败任务</h2><p>终态失败保留原因和处置证据；重入队不会覆盖原 Run。</p></div><span className="table-total">共 {values.length} 条</span></header><div className="data-region" aria-busy={loading}>{loading ? <Loading /> : values.length ? <table className="data-table"><thead><tr><th>Run</th><th>计划</th><th>原因</th><th>失败时间</th><th>处置状态</th><th className="actions-column">操作</th></tr></thead><tbody>{values.map((deadLetter) => { const open = !deadLetter.resolved_at; return <tr key={deadLetter.run_id}><td data-label="Run" className="mono">{deadLetter.run_id}</td><td data-label="计划" className="mono">{deadLetter.definition_key || "—"}</td><td data-label="原因" title={deadLetter.reason}>{deadLetter.reason || "—"}</td><td data-label="失败时间">{formatDate(deadLetter.failed_at)}</td><td data-label="处置状态"><span className={`status-label status-${open ? "pending" : "completed"}`}>{open ? "待处理" : "已处理"}</span></td><td data-label="操作" className="row-actions automation-actions">{open && canRequeue && <Button size="sm" variant="outline" onClick={() => onCommand({ kind: "requeue", deadLetter })}><RotateCcw />重新入队</Button>}{open && canResolve && <Button size="sm" variant="ghost" onClick={() => onCommand({ kind: "resolve", deadLetter })}>标记处理</Button>}</td></tr> })}</tbody></table> : <EmptyState icon={<ShieldAlert />} title="没有失败任务" description="Scheduler 当前没有需要人工处置的终态失败。" />}</div></section>
}

function SchedulerCommandDialog({ command, onClose, onCompleted }: { command: Command; onClose: () => void; onCompleted: () => void }) {
  const [reason, setReason] = useState("")
  const [nextRunAt, setNextRunAt] = useState("")
  const [confirmed, setConfirmed] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const requiresConfirmation = ["cancel", "resolve", "requeue"].includes(command.kind)
  async function submit(event: FormEvent) {
    event.preventDefault(); setSubmitting(true); setError(null)
    try {
      switch (command.kind) {
        case "run": await projectClient.scheduler.run(command.definition.key, reason); break
        case "reschedule": await projectClient.scheduler.reschedule(command.definition.key, new Date(nextRunAt).toISOString(), reason); break
        case "retry": await projectClient.scheduler.retry(command.run.run_id, reason); break
        case "cancel": await projectClient.scheduler.cancel(command.run.run_id, reason); break
        case "resolve": await projectClient.scheduler.resolveDeadLetter(command.deadLetter.run_id, reason); break
        case "requeue": await projectClient.scheduler.requeueDeadLetter(command.deadLetter.run_id, reason); break
      }
      onCompleted()
    } catch (cause) { setError(cause) } finally { setSubmitting(false) }
  }
  return <Dialog title={commandTitle(command)} onClose={onClose}><form onSubmit={submit}><div className="editor-fields"><div className="scheduler-command-target"><span>目标</span><code>{commandTarget(command)}</code></div>{command.kind === "reschedule" && <label className="form-field"><span>下次运行时间<em>必填</em></span><Input type="datetime-local" required value={nextRunAt} onChange={(event) => setNextRunAt(event.target.value)} /></label>}<label className="form-field guard-rules"><span>业务原因<em>必填</em></span><textarea required value={reason} onChange={(event) => setReason(event.target.value)} /></label>{requiresConfirmation && <label className="scheduler-confirm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span>我确认该操作会改变 Scheduler 的执行状态，并保留审计和幂等回执。</span></label>}{error != null && <FailureNotice cause={error} compact />}</div><footer><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button type="submit" disabled={submitting || !reason.trim() || requiresConfirmation && !confirmed}>{submitting ? "正在执行…" : "确认执行"}</Button></footer></form></Dialog>
}

function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return <AccessibleDialog ariaLabel={title} onClose={onClose}><header><div><p className="page-eyebrow">domainry-scheduler</p><h2>{title}</h2></div><Button variant="ghost" size="icon" aria-label="关闭对话框" onClick={onClose}><X /></Button></header>{children}</AccessibleDialog>
}

function EmptyState({ icon, title, description }: { icon: ReactNode; title: string; description: string }) { return <SurfaceState tone="empty" icon={icon} title={title} description={description} /> }
function Loading() { return <SurfaceState tone="loading" title="正在读取自动化计划与执行证据" /> }
function has(session: IdentitySession, permission: string) { return (session.permissions ?? []).some((value) => value.split(";", 1)[0] === permission) }
function formatDate(value?: string) { if (!value) return "—"; const date = new Date(value); return Number.isNaN(date.getTime()) ? value : date.toLocaleString("zh-CN", { dateStyle: "short", timeStyle: "short" }) }
function statusLabel(value: string) { return ({ enabled: "启用", disabled: "停用", paused: "暂停", pending: "待执行", leased: "已领取", running: "执行中", retrying: "重试中", succeeded: "成功", failed: "失败", dead_letter: "死信", cancelled: "已取消", resolved: "已处理" } as Record<string, string>)[value] ?? value }
function scheduleType(value?: string) { return ({ once: "一次性", cron: "Cron", interval: "固定间隔", daily: "每日", weekly: "每周", monthly: "每月" } as Record<string, string>)[value ?? ""] ?? value ?? "—" }
function scheduleExpression(value: SchedulerDefinition) { if (value.schedule_expression) return value.schedule_expression; if (value.interval_seconds) return `${value.interval_seconds} 秒`; if (value.time_of_day) return [value.day_of_week, value.day_of_month, value.time_of_day].filter(Boolean).join(" · "); return "—" }
function commandTitle(command: Command) { return ({ run: "立即运行计划", reschedule: "重新排期", retry: "重试 Run", cancel: "取消 Run", resolve: "标记失败任务已处理", requeue: "失败任务重新入队" } as Record<Command["kind"], string>)[command.kind] }
function commandTarget(command: Command) { if ("definition" in command) return command.definition.key; if ("run" in command) return command.run.run_id; return command.deadLetter.run_id }
