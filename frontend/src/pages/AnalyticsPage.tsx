import { type ReactNode, useEffect, useMemo, useState } from "react"
import { AlertCircle, ArrowUpRight, BarChart3, Check, DatabaseZap, Gauge, RefreshCw, ServerCog } from "lucide-react"

import { Button } from "@/components/ui/button"
import { FailureNotice, SurfaceState } from "@/components/SurfaceState"
import {
  projectClient,
  type MonitoringCapacity,
  type MonitoringDependency,
  type MonitoringOwnerObservation,
  type MonitoringQueue,
  type MonitoringSLO,
  type MonitoringSnapshot,
  type UsageAnalytics,
} from "@/project-client"

export function AnalyticsPage({ onNavigate }: { onNavigate: (key: string) => void }) {
  const [snapshot, setSnapshot] = useState<MonitoringSnapshot | null>(null)
  const [usage, setUsage] = useState<UsageAnalytics | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)

  function load() {
    setLoading(true)
    setError(null)
    void Promise.allSettled([projectClient.monitoring.snapshot(), projectClient.usageAnalytics()])
      .then(([monitoringResult, usageResult]) => {
        const failures: unknown[] = []
        if (monitoringResult.status === "fulfilled") setSnapshot(monitoringResult.value)
        else failures.push(monitoringResult.reason ?? new Error("无法读取运行观测"))
        if (usageResult.status === "fulfilled") setUsage(usageResult.value)
        else failures.push(usageResult.reason ?? new Error("无法读取用量分析"))
        setError(failures[0] ?? null)
      })
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  const facts = useMemo(() => collectFacts(snapshot), [snapshot])
  const unhealthy = snapshot?.owners.filter((owner) => owner.status !== "healthy").length ?? 0
  const signalTarget = facts.capacities.length ? "monitoring-capacities" : facts.queues.length ? "monitoring-queues" : facts.dependencies.length ? "monitoring-dependencies" : facts.slos.length ? "monitoring-slos" : "monitoring-owners"
  const drillTo = (id: string) => document.getElementById(id)?.scrollIntoView({ block: "start" })

  return <div className="workspace-page analytics-page">
    <header className="page-heading"><div><p className="page-eyebrow">Enterprise Evidence</p><h1>数据分析</h1><p>业务指标由 Report 查询已发布的数据集；运行健康直接展示 Monitoring 的类型化 Owner 观测，不在浏览器拼接指标。</p></div><Button variant="outline" onClick={load} disabled={loading}><RefreshCw />刷新观测</Button></header>
    <div className="owner-strip"><span><Check />权威数据源</span><code>domainry-usage · domainry-monitoring</code><span className="owner-status">Source-owned Analytics · Observation v2</span></div>
    <div className="analytics-boundary"><BarChart3 /><div><strong>组织活跃度与 Agent 效率仍等待 Source Owner 数据集</strong><span>模型用量与成本直接读取 Usage 的分析契约，环境容量与失败证据读取 Monitoring；Console 不会把浏览器聚合或占位数字伪装成 Report。</span></div></div>
    {error != null && <FailureNotice cause={error} action={load} actionLabel="重试" />}

    <UsageEvidence value={usage} loading={loading} onNavigate={onNavigate} />

    <section className="catalog-section analytics-summary" id="monitoring-summary"><header><div><p className="page-eyebrow">Runtime Health</p><h2>运行观测摘要</h2><p>{snapshot ? `Runtime ${snapshot.runtime_id} · 观测于 ${formatDate(snapshot.observed_at)}` : "从组合式 Monitoring 模块读取当前 Runtime 与各 Module 的权威快照。"}</p></div></header>
      <div className="metric-grid analytics-metrics">
        <Metric label="Owner" value={loading ? "…" : snapshot?.owners.length ?? 0} note="已声明观测源" sourceOwner="domainry-monitoring" disabled={loading} onClick={() => drillTo("monitoring-owners")} />
        <Metric label="健康" value={loading ? "…" : snapshot?.owners.filter((owner) => owner.status === "healthy").length ?? 0} note="Owner 自报健康" sourceOwner="domainry-monitoring" disabled={loading} onClick={() => drillTo("monitoring-owners")} />
        <Metric label="异常" value={loading ? "…" : unhealthy} note="降级、不可用或未知" sourceOwner="domainry-monitoring" disabled={loading} onClick={() => drillTo("monitoring-owners")} tone={unhealthy ? "warning" : "normal"} />
        <Metric label="采集错误" value={loading ? "…" : snapshot?.collection_errors.length ?? 0} note="缺测不会按 0 处理" sourceOwner="domainry-monitoring" disabled={loading} onClick={() => drillTo(snapshot?.collection_errors.length ? "monitoring-collection-errors" : "monitoring-owners")} tone={snapshot?.collection_errors.length ? "danger" : "normal"} />
        <Metric label="观测信号" value={loading ? "…" : facts.total} note="容量、队列、依赖和 SLO" sourceOwner="domainry-monitoring" disabled={loading} onClick={() => drillTo(signalTarget)} />
      </div>
    </section>

    <Owners values={snapshot?.owners ?? []} loading={loading} />
    <Capacities values={facts.capacities} loading={loading} />
    <Queues values={facts.queues} loading={loading} />
    <Dependencies values={facts.dependencies} loading={loading} />
    <SLOs values={facts.slos} loading={loading} />

    {!!snapshot?.collection_errors.length && <section className="catalog-section" id="monitoring-collection-errors"><header><div><p className="page-eyebrow">Collection Evidence</p><h2>采集错误</h2><p>缺测保留 Owner 和原因码，不转换成健康或零值。</p></div></header><div className="monitor-error-list">{snapshot.collection_errors.map((problem) => <div key={`${problem.owner}:${problem.code}`}><AlertCircle /><strong>{problem.owner}</strong><code>{problem.code}</code></div>)}</div></section>}
  </div>
}

function UsageEvidence({ value, loading, onNavigate }: { value: UsageAnalytics | null; loading: boolean; onNavigate: (key: string) => void }) {
  const maximumDaily = Math.max(1, ...(value?.daily.map((item) => item.cost_micros) ?? []))
  const allocations = value?.allocations.filter((item) => item.dimension === "model" || item.dimension === "organization").sort((left, right) => right.cost_micros - left.cost_micros).slice(0, 10) ?? []
  return <section className="catalog-section analytics-usage"><header><div><p className="page-eyebrow">Model Usage & Cost</p><h2>模型用量与成本</h2><p>{value ? `账期 ${formatDate(value.period_start)} 至 ${formatDate(value.period_end)} · 截止 ${formatDate(value.as_of)}` : "直接读取 Usage 不可变账本的 source-owned Analytics。"}</p></div><button className="analytics-drilldown" onClick={() => onNavigate("usage")}>查看用量账本</button></header>
    <div className="metric-grid analytics-metrics">
      <Metric label="模型调用" value={loading ? "…" : number(value?.totals.event_count)} note="不可变用量事件" sourceOwner="domainry-usage" disabled={loading} onClick={() => onNavigate("usage")} />
      <Metric label="输入 Token" value={loading ? "…" : number(value?.totals.input_tokens)} note="已结算事实" sourceOwner="domainry-usage" disabled={loading} onClick={() => onNavigate("usage")} />
      <Metric label="输出 Token" value={loading ? "…" : number(value?.totals.output_tokens)} note="已结算事实" sourceOwner="domainry-usage" disabled={loading} onClick={() => onNavigate("usage")} />
      <Metric label="本期成本" value={loading ? "…" : micros(value?.totals.cost_micros)} note={`有效预留 ${micros(value?.totals.reserved_micros)}`} sourceOwner="domainry-usage" disabled={loading} onClick={() => onNavigate("usage")} />
      <Metric label="月末预测" value={loading ? "…" : micros(value?.forecast_cost_micros)} note={`${value?.anomalies.length ?? 0} 项异常证据`} sourceOwner="domainry-usage" disabled={loading} onClick={() => onNavigate("usage")} tone={value?.anomalies.some((item) => item.severity === "critical") ? "danger" : value?.anomalies.length ? "warning" : "normal"} />
    </div>
    <div className="analytics-usage-grid"><div><div className="analytics-subheading"><strong>账期成本趋势</strong><span>按 UTC 日历日，由 Usage 聚合</span></div>{loading ? <Loading /> : value?.daily.length ? <div className="usage-bars">{value.daily.map((point) => <div key={point.date} title={`${point.date} · ${micros(point.cost_micros)}`}><span style={{ height: `${Math.max(point.cost_micros ? 4 : 1, point.cost_micros / maximumDaily * 100)}%` }} /><small>{point.date.slice(5)}</small></div>)}</div> : <SurfaceState tone="empty" icon={<BarChart3 />} title="还没有模型用量" description="首个已结算模型调用会进入趋势。" />}</div><div><div className="analytics-subheading"><strong>组织 / 模型分摊</strong><span>按内部成本排序</span></div>{loading ? <Loading /> : allocations.length ? <table className="data-table"><thead><tr><th>维度</th><th>对象</th><th>调用</th><th>成本</th><th>占比</th></tr></thead><tbody>{allocations.map((item) => <tr key={`${item.dimension}.${item.key}`}><td data-label="维度">{item.dimension === "model" ? "模型" : "组织"}</td><td data-label="对象" className="mono">{item.key}</td><td data-label="调用">{number(item.event_count)}</td><td data-label="成本">{micros(item.cost_micros)}</td><td data-label="占比">{basisPoints(item.share_basis_points)}</td></tr>)}</tbody></table> : <SurfaceState tone="empty" icon={<BarChart3 />} title="还没有分摊事实" description="Usage 产生组织或模型分摊后会显示在这里。" />}</div></div>
  </section>
}

function Owners({ values, loading }: { values: MonitoringOwnerObservation[]; loading: boolean }) {
  return <TableSection id="monitoring-owners" eyebrow="Owner Inventory" title="服务与模块" description="状态、拓扑和 freshness 均来自 Owner 的已封印 Descriptor。" count={values.length} loading={loading} empty="还没有 Owner 观测。"><table className="data-table"><thead><tr><th>Owner</th><th>服务 / 模块</th><th>拓扑</th><th>状态</th><th>Freshness</th><th>信号</th><th>观测时间</th></tr></thead><tbody>{values.map((owner) => <tr key={owner.descriptor.owner}><td data-label="Owner"><strong>{owner.descriptor.owner}</strong></td><td data-label="服务 / 模块"><span>{owner.descriptor.service}</span><small className="table-description">{owner.descriptor.module}</small></td><td data-label="拓扑">{owner.descriptor.topology === "module" ? "组合模块" : "独立服务"}</td><td data-label="状态"><Status value={owner.status} /></td><td data-label="Freshness">{formatDuration(owner.descriptor.freshness_seconds)}</td><td data-label="信号">{owner.capacities.length + owner.queues.length + owner.dependencies.length + owner.slo_inputs.length}</td><td data-label="观测时间">{formatDate(owner.observed_at)}</td></tr>)}</tbody></table></TableSection>
}

function Capacities({ values, loading }: { values: MonitoringCapacity[]; loading: boolean }) {
  return <TableSection id="monitoring-capacities" eyebrow="Capacity" title="容量" description="未知和过期数据保持未知；利用率只在 Owner 给出有效上限时显示。" count={values.length} loading={loading} empty="当前 Owner 没有发布容量信号。"><table className="data-table"><thead><tr><th>资源</th><th>Owner</th><th>当前 / 上限</th><th>利用率</th><th>余量</th><th>状态</th><th>来源</th></tr></thead><tbody>{values.map((item) => <tr key={`${item.owner}:${item.key}`}><td data-label="资源"><strong>{item.key}</strong><small className="table-description">{item.resource_kind}</small></td><td data-label="Owner" className="mono">{item.owner}</td><td data-label="当前 / 上限">{number(item.current)} / {number(item.effective_limit ?? item.configured_limit)}</td><td data-label="利用率">{percent(item.utilization_ratio)}</td><td data-label="余量">{number(item.headroom)}</td><td data-label="状态"><Status value={item.state} availability={item.meta.availability} /></td><td data-label="来源"><span>{item.meta.source}</span><small className="table-description">{formatDate(item.meta.observed_at)}</small></td></tr>)}</tbody></table></TableSection>
}

function Queues({ values, loading }: { values: MonitoringQueue[]; loading: boolean }) {
  return <TableSection id="monitoring-queues" eyebrow="Queues" title="队列" description="积压、速率和收敛状态由拥有队列的模块直接发布。" count={values.length} loading={loading} empty="当前 Owner 没有发布队列信号。"><table className="data-table"><thead><tr><th>队列</th><th>Owner</th><th>深度</th><th>到达 / 完成</th><th>最老任务</th><th>预计排空</th><th>状态</th></tr></thead><tbody>{values.map((item) => <tr key={`${item.owner}:${item.key}`}><td data-label="队列"><strong>{item.key}</strong></td><td data-label="Owner" className="mono">{item.owner}</td><td data-label="深度">{number(item.depth)}</td><td data-label="到达 / 完成">{number(item.arrival_rate)} / {number(item.completion_rate)}</td><td data-label="最老任务">{formatDuration(item.oldest_age_seconds)}</td><td data-label="预计排空">{formatDuration(item.drain_eta_seconds)}</td><td data-label="状态"><Status value={item.state} availability={item.meta.availability} /></td></tr>)}</tbody></table></TableSection>
}

function Dependencies({ values, loading }: { values: MonitoringDependency[]; loading: boolean }) {
  return <TableSection id="monitoring-dependencies" eyebrow="Dependencies" title="依赖" description="依赖不可用与未配置是不同事实；必需依赖单独标记。" count={values.length} loading={loading} empty="当前 Owner 没有发布依赖信号。"><table className="data-table"><thead><tr><th>依赖</th><th>Owner</th><th>类型</th><th>要求</th><th>延迟</th><th>错误率</th><th>状态</th></tr></thead><tbody>{values.map((item) => <tr key={`${item.owner}:${item.key}`}><td data-label="依赖"><strong>{item.key}</strong></td><td data-label="Owner" className="mono">{item.owner}</td><td data-label="类型">{item.kind}</td><td data-label="要求">{item.required ? "必需" : "可选"}</td><td data-label="延迟">{formatMilliseconds(item.latency_seconds)}</td><td data-label="错误率">{percent(item.error_ratio)}</td><td data-label="状态"><Status value={item.state} availability={item.meta.availability} /></td></tr>)}</tbody></table></TableSection>
}

function SLOs({ values, loading }: { values: MonitoringSLO[]; loading: boolean }) {
  return <TableSection id="monitoring-slos" eyebrow="SLO Evidence" title="服务目标" description="这里只显示 Owner 的原始 good / bad / total 证据，不在前端重新定义目标。" count={values.length} loading={loading} empty="当前 Owner 没有发布 SLO 输入。"><table className="data-table"><thead><tr><th>SLO</th><th>Owner</th><th>目标</th><th>Good</th><th>Bad</th><th>Total</th><th>可用性</th></tr></thead><tbody>{values.map((item) => <tr key={`${item.owner}:${item.key}`}><td data-label="SLO"><strong>{item.key}</strong></td><td data-label="Owner" className="mono">{item.owner}</td><td data-label="目标">{percent(item.objective)}</td><td data-label="Good">{number(item.good)}</td><td data-label="Bad">{number(item.bad)}</td><td data-label="Total">{number(item.total)}</td><td data-label="可用性"><Status value={item.meta.availability} /></td></tr>)}</tbody></table></TableSection>
}

function TableSection({ id, eyebrow, title, description, count, loading, empty, children }: { id: string; eyebrow: string; title: string; description: string; count: number; loading: boolean; empty: string; children: ReactNode }) {
  return <section className="catalog-section" id={id}><header><div><p className="page-eyebrow">{eyebrow}</p><h2>{title}</h2><p>{description}</p></div><span className="table-total">共 {count} 条</span></header><div className="data-region" aria-busy={loading}>{loading ? <Loading /> : count ? children : <SurfaceState tone="empty" icon={<DatabaseZap />} title={empty} description="Owner 发布后会自动进入当前 Monitoring 快照。" />}</div></section>
}

function Status({ value, availability }: { value: string; availability?: string }) {
  const state = availability && availability !== "available" ? availability : value
  return <span className={`status-label status-${statusTone(state)}`}>{statusLabel(state)}</span>
}

function Metric({ label, value, note, sourceOwner, onClick, disabled = false, tone = "normal" }: { label: string; value: string | number; note: string; sourceOwner: string; onClick: () => void; disabled?: boolean; tone?: "normal" | "warning" | "danger" }) {
  const Icon = tone === "danger" ? AlertCircle : tone === "warning" ? Gauge : ServerCog
  return <button type="button" className="metric-item" disabled={disabled} onClick={onClick} aria-label={`${label}：${value}，查看 ${sourceOwner} 证据`}><span>{label}</span><strong>{value}</strong><small className={`analytics-note tone-${tone}`}><Icon />{sourceOwner} · {note}<ArrowUpRight /></small></button>
}

function collectFacts(snapshot: MonitoringSnapshot | null) {
  const capacities = snapshot?.owners.flatMap((owner) => owner.capacities) ?? []
  const queues = snapshot?.owners.flatMap((owner) => owner.queues) ?? []
  const dependencies = snapshot?.owners.flatMap((owner) => owner.dependencies) ?? []
  const slos = snapshot?.owners.flatMap((owner) => owner.slo_inputs) ?? []
  return { capacities, queues, dependencies, slos, total: capacities.length + queues.length + dependencies.length + slos.length }
}

function Loading() { return <SurfaceState tone="loading" title="正在读取分析与监控事实" /> }
function number(value?: number) { return value === undefined ? "—" : new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 }).format(value) }
function micros(value?: number) { return value === undefined ? "—" : `${new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 4 }).format(value / 1_000_000)} 成本单位` }
function basisPoints(value?: number) { return value === undefined ? "—" : `${new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 1 }).format(value / 100)}%` }
function percent(value?: number) { return value === undefined ? "—" : new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 2 }).format(value) }
function formatDate(value?: string) { if (!value) return "—"; const date = new Date(value); return Number.isNaN(date.getTime()) ? value : date.toLocaleString("zh-CN", { dateStyle: "short", timeStyle: "medium" }) }
function formatDuration(seconds?: number) { if (seconds === undefined) return "—"; if (seconds < 60) return `${number(seconds)} 秒`; if (seconds < 3600) return `${number(seconds / 60)} 分钟`; return `${number(seconds / 3600)} 小时` }
function formatMilliseconds(seconds?: number) { return seconds === undefined ? "—" : `${number(seconds * 1000)} ms` }
function statusTone(value: string) { if (["healthy", "normal", "stable", "converging", "available"].includes(value)) return "active"; if (["degraded", "warning", "growing", "stale"].includes(value)) return "pending"; if (["unavailable", "critical", "exhausted", "not_converging"].includes(value)) return "failed"; return "disabled" }
function statusLabel(value: string) { return ({ healthy: "健康", degraded: "降级", unavailable: "不可用", unknown: "未知", normal: "正常", warning: "预警", critical: "严重", exhausted: "耗尽", converging: "收敛中", stable: "稳定", growing: "增长中", not_converging: "未收敛", available: "可用", stale: "已过期", not_configured: "未配置" } as Record<string, string>)[value] ?? value }
