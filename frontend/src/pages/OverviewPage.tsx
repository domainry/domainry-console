import { useEffect, useState } from "react"
import { AlertCircle, ArrowUpRight, CheckCircle2, CircleDot, RefreshCw, ShieldCheck } from "lucide-react"

import { Button } from "@/components/ui/button"
import { describeSurfaceFailure, FailureNotice, SurfaceState, type SurfaceFailure } from "@/components/SurfaceState"
import { projectClient, type ConsoleOverview, type ProjectStatus } from "@/project-client"

const metricLabels: Record<string, string> = {
  "enterprise-settings": "企业设置",
  devices: "活跃设备",
  "role-modules": "职业模块",
  "client-policies": "客户端策略",
  "asset-bindings": "资产绑定",
  organizations: "组织",
  members: "成员",
  environments: "开发环境",
  sessions: "编码会话",
  budgets: "预算",
  risks: "安全风险",
  health_issues: "运行异常",
}

const metricRoutes: Record<string, string> = {
  organizations: "organizations", members: "members", environments: "environments", sessions: "sessions",
  budgets: "budgets", risks: "guard", health_issues: "analytics",
}

export function OverviewPage({ onNavigate }: { onNavigate: (key: string) => void }) {
  const [status, setStatus] = useState<ProjectStatus | null>(null)
  const [overview, setOverview] = useState<ConsoleOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [failure, setFailure] = useState<SurfaceFailure | null>(null)

  function load() {
    setLoading(true)
    setFailure(null)
    void Promise.all([projectClient.status(), projectClient.overview()])
      .then(([nextStatus, nextOverview]) => { setStatus(nextStatus); setOverview(nextOverview) })
      .catch((cause) => setFailure(describeSurfaceFailure(cause, "无法读取企业总览")))
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  return (
    <div className="workspace-page overview-page">
      <header className="page-heading">
        <div>
          <p className="page-eyebrow">Enterprise Console</p>
          <h1>组织与职业能力的共同控制面</h1>
          <p>身份、平台策略和跨模块资产在这里汇聚；代码、会话正文、Secret 和执行状态仍留在各自的 Source Owner。</p>
        </div>
        <Button variant="outline" onClick={load} disabled={loading}><RefreshCw />刷新事实</Button>
      </header>

      {failure && overview && <div className={`notice ${failure.tone === "conflict" ? "warning" : "danger"}`} role="alert"><AlertCircle /><span><strong>{failure.title}</strong> · {failure.description}</span><Button variant="outline" size="sm" onClick={load}>重试</Button></div>}

      {loading && !overview ? <SurfaceState tone="loading" title="正在读取企业总览" description="正在汇聚 Console 与各 Source Owner 的权威事实。" /> : failure && !overview ? <SurfaceState tone={failure.tone} title={failure.title} description={failure.description} action={load} actionLabel="重试" /> : <>
      <section className="connection-summary" aria-label="Console 连接状态">
        <div className="connection-indicator"><span className={status ? "is-ready" : ""}><CircleDot /></span><div><strong>{status ? `已连接 ${status.project_name}` : loading ? "正在读取 Console 状态" : "Console 状态未知"}</strong><small>{status ? `项目 ${status.project_key} · 单进程组合模式` : "连接恢复后自动显示权威事实"}</small></div></div>
        <div className="boundary-note"><ShieldCheck /><span><strong>最小数据边界</strong><small>Console 只保存编排与绑定，不上传代码、Prompt、模型回复或 Secret 明文。</small></span></div>
      </section>

      <section className="overview-section" aria-labelledby="console-assets-title">
        <div className="section-heading"><div><h2 id="console-assets-title">Console 自有事实</h2><p>每个数字直接来自当前租户的运行时记录，不由前端拼接。</p></div></div>
        <div className="metric-grid">
          {loading && !overview ? Array.from({ length: 5 }, (_, index) => <div className="metric-item skeleton" key={index} />) : Object.entries(overview?.counts ?? {}).map(([key, metric]) => (
            <button className="metric-item" key={key} disabled={metric.status !== "ready"} onClick={() => onNavigate(metricRoutes[key] ?? key)}>
              <span>{metricLabels[key] ?? key}</span>
              <strong>{metric.status === "ready" ? metric.value : "—"}</strong>
              <small>{metric.status === "ready" ? <CheckCircle2 /> : <AlertCircle />}{metric.source_owner} · {sourceStatus(metric.status)}</small>
            </button>
          ))}
        </div>
      </section>

      <section className="overview-columns">
        <article className="overview-section">
          <div className="section-heading"><div><h2>Source Owner 连接</h2><p>跨模块数字只展示来源和连接状态，详情回到权威服务。</p></div></div>
          <div className="source-list">
            {(overview?.external_sources ?? []).map((source) => (
              <div key={source.key}><span className="source-icon">{source.status === "ready" || source.status === "configured" ? <CheckCircle2 /> : <AlertCircle />}</span><div><strong>{sourceName(source.key)}</strong><code>{source.source_owner}</code></div><span className="source-state">{sourceStatus(source.status)}</span></div>
            ))}
            {!loading && !overview?.external_sources.length && <p className="empty-inline">暂时没有可用的外部事实来源。</p>}
          </div>
        </article>
        <article className="overview-section next-actions">
          <div className="section-heading"><div><h2>工程师闭环入口</h2><p>按实际依赖顺序配置代码资产、模板和持久开发环境。</p></div></div>
          <button onClick={() => onNavigate("repositories")}><span>01</span><div><strong>绑定代码库</strong><small>登记组织范围、默认分支和 Secret Reference</small></div><ArrowUpRight /></button>
          <button onClick={() => onNavigate("blueprints")}><span>02</span><div><strong>发布环境模板</strong><small>冻结资源、模型、工具和持久化策略</small></div><ArrowUpRight /></button>
          <button onClick={() => onNavigate("environments")}><span>03</span><div><strong>创建开发环境</strong><small>可信设备通过 Control 创建稳定 Workspace</small></div><ArrowUpRight /></button>
        </article>
      </section>
      </>}
    </div>
  )
}

function sourceName(key: string) {
  return ({ organizations: "组织", members: "成员", environments: "开发环境", sessions: "编码会话", notifications: "通知", models: "模型", usage: "用量预算", secrets: "密钥", risks: "安全风险", health_issues: "运行异常" } as Record<string, string>)[key] ?? key
}

function sourceStatus(value: string) {
  return ({ ready: "可追溯", configured: "已配置", unavailable: "当前无权或不可用", not_connected: "尚未接入" } as Record<string, string>)[value] ?? value
}
