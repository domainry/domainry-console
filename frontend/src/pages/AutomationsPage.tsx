import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from "react"
import { CalendarClock, Check, CirclePlay, Clock3, Pause, Pencil, Plus, RefreshCw, RotateCcw, ShieldAlert, Trash2, X } from "lucide-react"

import type { IdentitySession } from "@/auth-client"
import { AccessibleDialog } from "@/components/AccessibleDialog"
import { FailureNotice, SurfaceState } from "@/components/SurfaceState"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { projectClient, type SchedulerDeadLetter, type SchedulerDefinition, type SchedulerPlan, type SchedulerPlanSchedule, type SchedulerPlanWrite, type SchedulerRun } from "@/project-client"

const consoleProductKey = "domainry_console"

type Tab = "plans" | "definitions" | "runs" | "dead-letters"
type Command =
  | { kind: "run"; definition: SchedulerDefinition }
  | { kind: "reschedule"; definition: SchedulerDefinition }
  | { kind: "retry" | "cancel"; run: SchedulerRun }
  | { kind: "resolve" | "requeue"; deadLetter: SchedulerDeadLetter }
  | { kind: "pause-plan" | "resume-plan" | "delete-plan"; plan: SchedulerPlan }

export function AutomationsPage({ session }: { session: IdentitySession }) {
  const tabs = useMemo(() => [
    has(session, "scheduler.plans.list") && { key: "plans" as const, label: "个人计划", icon: CalendarClock },
    has(session, "scheduler.definitions.list") && { key: "definitions" as const, label: "计划定义", icon: CalendarClock },
    has(session, "scheduler.state.get") && { key: "runs" as const, label: "执行记录", icon: Clock3 },
    has(session, "scheduler.state.get") && { key: "dead-letters" as const, label: "失败任务", icon: ShieldAlert },
  ].filter(Boolean) as Array<{ key: Tab; label: string; icon: typeof CalendarClock }>, [session])
  const [tab, setTab] = useState<Tab>(tabs[0]?.key ?? "definitions")
  const [plans, setPlans] = useState<SchedulerPlan[]>([])
  const [definitions, setDefinitions] = useState<SchedulerDefinition[]>([])
  const [runs, setRuns] = useState<SchedulerRun[]>([])
  const [deadLetters, setDeadLetters] = useState<SchedulerDeadLetter[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const [command, setCommand] = useState<Command | null>(null)
  const [planEditor, setPlanEditor] = useState<SchedulerPlan | "create" | null>(null)
  const canReadPlans = has(session, "scheduler.plans.list")
  const canCreatePlan = has(session, "scheduler.plans.create")
  const canUpdatePlan = has(session, "scheduler.plans.update")
  const canPausePlan = has(session, "scheduler.plans.pause")
  const canResumePlan = has(session, "scheduler.plans.resume")
  const canDeletePlan = has(session, "scheduler.plans.delete")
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
    const plansRequest = canReadPlans ? projectClient.scheduler.plans(consoleProductKey) : Promise.resolve({ items: [] })
    const definitionsRequest = canReadDefinitions ? projectClient.scheduler.definitions() : Promise.resolve({ items: [], count: 0 })
    const stateRequest = canReadState ? projectClient.scheduler.state() : Promise.resolve({ provisioned: false, runs: [], dead_letters: [] })
    void Promise.all([plansRequest, definitionsRequest, stateRequest]).then(([planPage, definitionPage, state]) => {
      setPlans(planPage.items)
      setDefinitions(definitionPage.items)
      setRuns(state.runs)
      setDeadLetters(state.dead_letters)
    }).catch((cause) => setError(cause)).finally(() => setLoading(false))
  }, [canReadDefinitions, canReadPlans, canReadState])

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
    <div className="automation-boundary"><CalendarClock /><div><strong>计划状态由 Scheduler 持有</strong><span>项目定义继续由 Source 发布；个人计划通过 Scheduler 的版本化计划接口管理，租户和用户范围只从当前 Identity Principal 派生。</span></div></div>
    <div className="automation-tabs guard-tabs" role="tablist" aria-label="自动化视图">{tabs.map((candidate) => { const Icon = candidate.icon; return <button key={candidate.key} role="tab" aria-selected={tab === candidate.key} className={tab === candidate.key ? "is-active" : ""} onClick={() => setTab(candidate.key)}><Icon />{candidate.label}</button> })}</div>
    {notice && <div className="notice success"><Check />{notice}<button aria-label="关闭" onClick={() => setNotice("")}><X /></button></div>}
    {error != null && <FailureNotice cause={error} action={load} actionLabel="重试" />}
    {!tabs.length ? <SurfaceState tone="denied" icon={<CalendarClock />} title="没有 Scheduler 读取权限" description="请分配个人计划、计划定义或运行状态 Capability。" /> : tab === "plans" ? <PlansTable values={plans} loading={loading} canCreate={canCreatePlan} canUpdate={canUpdatePlan} canPause={canPausePlan} canResume={canResumePlan} canDelete={canDeletePlan} onEdit={setPlanEditor} onCommand={setCommand} /> : tab === "definitions" ? <DefinitionsTable values={definitions} loading={loading} canSimulate={canSimulate} canRun={canRun} canReschedule={canReschedule} onSimulate={simulate} onCommand={setCommand} /> : tab === "runs" ? <RunsTable values={runs} loading={loading} canRetry={canRetry} canCancel={canCancel} onCommand={setCommand} /> : <DeadLettersTable values={deadLetters} loading={loading} canResolve={canResolve} canRequeue={canRequeue} onCommand={setCommand} />}
    {command && <SchedulerCommandDialog command={command} onClose={() => setCommand(null)} onCompleted={() => { setCommand(null); setNotice("Scheduler 命令已完成"); load() }} />}
    {planEditor && <PlanEditorDialog value={planEditor === "create" ? null : planEditor} onClose={() => setPlanEditor(null)} onCompleted={() => { setPlanEditor(null); setNotice(planEditor === "create" ? "个人计划已创建" : "个人计划已更新"); load() }} />}
  </div>
}

function PlansTable({ values, loading, canCreate, canUpdate, canPause, canResume, canDelete, onEdit, onCommand }: { values: SchedulerPlan[]; loading: boolean; canCreate: boolean; canUpdate: boolean; canPause: boolean; canResume: boolean; canDelete: boolean; onEdit: (value: SchedulerPlan | "create") => void; onCommand: (value: Command) => void }) {
  return <section className="catalog-section"><header><div><p className="page-eyebrow">Managed Plans</p><h2>个人计划</h2><p>计划按当前企业、用户和产品隔离；所有更新都使用 Revision 比较交换，避免覆盖其他端刚完成的修改。</p></div><div className="row-actions"><span className="table-total">共 {values.length} 条</span>{canCreate && <Button onClick={() => onEdit("create")}><Plus />新建计划</Button>}</div></header><div className="data-region" aria-busy={loading}>{loading ? <Loading /> : values.length ? <table className="data-table"><thead><tr><th>计划</th><th>触发</th><th>目标</th><th>时区</th><th>Revision</th><th>状态</th><th>更新时间</th><th className="actions-column">操作</th></tr></thead><tbody>{values.map((plan) => <tr key={plan.plan_id}><td data-label="计划"><strong>{plan.name}</strong><small className="table-description">{plan.plan_id}</small></td><td data-label="触发">{planTriggerLabel(plan)}</td><td data-label="目标"><strong>{plan.target.owner || plan.target.connection_key || "—"}</strong><small className="table-description">{plan.target.operation}</small></td><td data-label="时区">{plan.timezone}</td><td data-label="Revision" className="mono">{plan.revision}</td><td data-label="状态"><span className={`status-label status-${plan.status}`}>{statusLabel(plan.status)}</span></td><td data-label="更新时间">{formatDate(plan.updated_at)}</td><td data-label="操作" className="row-actions automation-actions">{canUpdate && <Button size="icon" variant="ghost" aria-label="编辑计划" onClick={() => onEdit(plan)}><Pencil /></Button>}{plan.status === "enabled" && canPause && <Button size="icon" variant="ghost" aria-label="暂停计划" onClick={() => onCommand({ kind: "pause-plan", plan })}><Pause /></Button>}{plan.status !== "enabled" && canResume && <Button size="sm" variant="outline" onClick={() => onCommand({ kind: "resume-plan", plan })}><CirclePlay />恢复</Button>}{canDelete && <Button size="icon" variant="ghost" aria-label="删除计划" onClick={() => onCommand({ kind: "delete-plan", plan })}><Trash2 /></Button>}</td></tr>)}</tbody></table> : <EmptyState icon={<CalendarClock />} title="还没有个人计划" description="创建一次性、Cron 或固定间隔计划；Scheduler 会持久化触发规则和执行策略。" />}</div></section>
}

function PlanEditorDialog({ value, onClose, onCompleted }: { value: SchedulerPlan | null; onClose: () => void; onCompleted: () => void }) {
  const initial = planEditorInitial(value)
  const [name, setName] = useState(initial.name)
  const [timezone, setTimezone] = useState(initial.timezone)
  const [triggerType, setTriggerType] = useState<"once" | "recurring">(initial.triggerType)
  const [onceAt, setOnceAt] = useState(initial.onceAt)
  const [scheduleType, setScheduleType] = useState<"cron" | "interval">(initial.scheduleType)
  const [cronExpression, setCronExpression] = useState(initial.cronExpression)
  const [intervalSeconds, setIntervalSeconds] = useState(initial.intervalSeconds)
  const [targetOwner, setTargetOwner] = useState(initial.targetOwner)
  const [targetOperation, setTargetOperation] = useState(initial.targetOperation)
  const [inputJSON, setInputJSON] = useState(initial.inputJSON)
  const [allowedActions, setAllowedActions] = useState(initial.allowedActions)
  const [maxAttempts, setMaxAttempts] = useState(initial.maxAttempts)
  const [timeoutSeconds, setTimeoutSeconds] = useState(initial.timeoutSeconds)
  const [reason, setReason] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)

  async function submit(event: FormEvent) {
    event.preventDefault(); setSubmitting(true); setError(null)
    try {
      const input = parseJSONObject(inputJSON)
      const trigger = triggerType === "once" ? {
        type: "once" as const,
        at: new Date(onceAt).toISOString(),
        policy: planPolicy(maxAttempts, timeoutSeconds),
      } : {
        type: "recurring" as const,
        schedule: recurringSchedule(scheduleType, timezone, cronExpression, intervalSeconds),
        policy: planPolicy(maxAttempts, timeoutSeconds),
      }
      const write: SchedulerPlanWrite = {
        owner: { product_key: consoleProductKey },
        name: name.trim(),
        timezone: timezone.trim(),
        trigger,
        input,
        allowed_actions: splitValues(allowedActions),
        target: { type: "runtime_operation", owner: targetOwner.trim(), operation: targetOperation.trim() },
      }
      if (value) await projectClient.scheduler.updatePlan(value.plan_id, { ...write, expected_revision: value.revision }, reason)
      else await projectClient.scheduler.createPlan({ ...write, client_id: `console-plan-${crypto.randomUUID()}`, status: "enabled" }, reason)
      onCompleted()
    } catch (cause) { setError(cause) } finally { setSubmitting(false) }
  }

  return <Dialog title={value ? "编辑个人计划" : "新建个人计划"} onClose={onClose}><form onSubmit={submit}><div className="editor-fields"><div className="form-grid"><label className="form-field"><span>名称<em>必填</em></span><Input required maxLength={500} value={name} onChange={(event) => setName(event.target.value)} /></label><label className="form-field"><span>IANA 时区<em>必填</em></span><Input required value={timezone} onChange={(event) => setTimezone(event.target.value)} placeholder="Asia/Shanghai" /></label><label className="form-field"><span>触发方式</span><select value={triggerType} onChange={(event) => setTriggerType(event.target.value as "once" | "recurring")}><option value="once">一次性</option><option value="recurring">周期计划</option></select></label>{triggerType === "once" ? <label className="form-field"><span>执行时间<em>必填</em></span><Input type="datetime-local" required value={onceAt} onChange={(event) => setOnceAt(event.target.value)} /></label> : <><label className="form-field"><span>周期类型</span><select value={scheduleType} onChange={(event) => setScheduleType(event.target.value as "cron" | "interval")}><option value="cron">Cron</option><option value="interval">固定间隔</option></select></label>{scheduleType === "cron" ? <label className="form-field"><span>Cron 表达式<em>必填</em></span><Input required value={cronExpression} onChange={(event) => setCronExpression(event.target.value)} placeholder="0 9 * * 1-5" /></label> : <label className="form-field"><span>间隔秒数<em>必填</em></span><Input type="number" min="1" required value={intervalSeconds} onChange={(event) => setIntervalSeconds(event.target.value)} /></label>}</>}<label className="form-field"><span>Runtime Owner<em>必填</em></span><Input required value={targetOwner} onChange={(event) => setTargetOwner(event.target.value)} placeholder="agent" /></label><label className="form-field"><span>Operation<em>必填</em></span><Input required value={targetOperation} onChange={(event) => setTargetOperation(event.target.value)} placeholder="conversation_task_start" /></label><label className="form-field"><span>最大尝试次数</span><Input type="number" min="1" max="10" value={maxAttempts} onChange={(event) => setMaxAttempts(event.target.value)} /></label><label className="form-field"><span>超时秒数</span><Input type="number" min="1" max="86400" value={timeoutSeconds} onChange={(event) => setTimeoutSeconds(event.target.value)} /></label></div><label className="form-field guard-rules"><span>允许的 Action</span><textarea value={allowedActions} onChange={(event) => setAllowedActions(event.target.value)} placeholder="每行一个 Action Key" /></label><label className="form-field guard-rules"><span>输入 JSON 对象<em>必填</em></span><textarea required value={inputJSON} onChange={(event) => setInputJSON(event.target.value)} /></label><label className="form-field guard-rules"><span>变更原因<em>必填</em></span><textarea required value={reason} onChange={(event) => setReason(event.target.value)} /></label>{value && <div className="scheduler-command-target"><span>并发控制</span><code>Revision {value.revision}</code></div>}{error != null && <FailureNotice cause={error} compact />}</div><footer><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button type="submit" disabled={submitting || !reason.trim()}>{submitting ? "正在保存…" : "保存计划"}</Button></footer></form></Dialog>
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
  const requiresConfirmation = ["cancel", "resolve", "requeue", "delete-plan"].includes(command.kind)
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
        case "pause-plan": await projectClient.scheduler.pausePlan(command.plan.plan_id, command.plan.owner.product_key || consoleProductKey, command.plan.revision, reason); break
        case "resume-plan": await projectClient.scheduler.resumePlan(command.plan.plan_id, command.plan.owner.product_key || consoleProductKey, command.plan.revision, reason); break
        case "delete-plan": await projectClient.scheduler.deletePlan(command.plan.plan_id, command.plan.owner.product_key || consoleProductKey, command.plan.revision, reason); break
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
function commandTitle(command: Command) { return ({ run: "立即运行计划", reschedule: "重新排期", retry: "重试 Run", cancel: "取消 Run", resolve: "标记失败任务已处理", requeue: "失败任务重新入队", "pause-plan": "暂停个人计划", "resume-plan": "恢复个人计划", "delete-plan": "删除个人计划" } as Record<Command["kind"], string>)[command.kind] }
function commandTarget(command: Command) { if ("definition" in command) return command.definition.key; if ("run" in command) return command.run.run_id; if ("plan" in command) return `${command.plan.name} · Revision ${command.plan.revision}`; return command.deadLetter.run_id }

function planTriggerLabel(plan: SchedulerPlan) {
  if (plan.trigger.type === "once") return `一次性 · ${formatDate(plan.trigger.at)}`
  const schedule = plan.trigger.schedule
  if (!schedule) return "周期规则缺失"
  if (schedule.type === "interval") return `每 ${schedule.interval_seconds ?? 0} 秒`
  return `Cron · ${schedule.expression || "—"}`
}

function planEditorInitial(value: SchedulerPlan | null) {
  const schedule = value?.trigger.schedule
  return {
    name: value?.name ?? "",
    timezone: value?.timezone ?? browserTimezone(),
    triggerType: value?.trigger.type ?? "once" as "once" | "recurring",
    onceAt: toDateTimeLocal(value?.trigger.at ?? new Date(Date.now() + 60 * 60 * 1000).toISOString()),
    scheduleType: schedule?.type ?? "cron" as "cron" | "interval",
    cronExpression: schedule?.expression ?? "0 9 * * 1-5",
    intervalSeconds: String(schedule?.interval_seconds ?? 3600),
    targetOwner: value?.target.owner ?? "agent",
    targetOperation: value?.target.operation ?? "conversation_task_start",
    inputJSON: JSON.stringify(value?.input ?? {}, null, 2),
    allowedActions: (value?.allowed_actions ?? []).join("\n"),
    maxAttempts: String(value?.trigger.policy.max_attempts ?? 3),
    timeoutSeconds: String(Math.max(1, Math.round((value?.trigger.policy.timeout ?? 300_000_000_000) / 1_000_000_000))),
  }
}

function browserTimezone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" } catch { return "UTC" }
}

function toDateTimeLocal(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

function recurringSchedule(type: "cron" | "interval", timezone: string, expression: string, intervalSeconds: string): SchedulerPlanSchedule {
  if (type === "interval") return { type, timezone: timezone.trim(), interval_seconds: Number(intervalSeconds) }
  return { type, timezone: timezone.trim(), expression: expression.trim() }
}

function planPolicy(maxAttempts: string, timeoutSeconds: string) {
  return { max_attempts: Number(maxAttempts), timeout: Number(timeoutSeconds) * 1_000_000_000 }
}

function splitValues(value: string) {
  return [...new Set(value.split(/[\n,]/).map((item) => item.trim()).filter(Boolean))]
}

function parseJSONObject(value: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(value)
  if (parsed == null || Array.isArray(parsed) || typeof parsed !== "object") throw new Error("输入必须是一个 JSON 对象")
  return parsed as Record<string, unknown>
}
