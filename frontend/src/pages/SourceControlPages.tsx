import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from "react"
import { Ban, BarChart3, Check, Download, KeyRound, Pencil, Plus, RefreshCw, Search, ShieldCheck, TriangleAlert, WalletCards, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { AccessibleDialog } from "@/components/AccessibleDialog"
import { useConfirmation } from "@/components/ConfirmationDialog"
import { FailureNotice, SurfaceState } from "@/components/SurfaceState"
import { Input } from "@/components/ui/input"
import { projectClient, type Budget, type ModelEntry, type ModelPolicy, type SecretMetadata, type UsageAnalytics, type UsageEvent } from "@/project-client"

type Field = {
  key: string
  label: string
  help?: string
  type?: "text" | "number" | "password" | "select" | "boolean" | "textarea"
  required?: boolean
  options?: Array<{ value: string; label: string }>
}

type ManagedRecord = ModelEntry | ModelPolicy | Budget

type ManagedDescriptor = {
  title: string
  noun: string
  description: string
  sourceOwner: string
  id: (record: ManagedRecord) => string
  fields: Field[]
  initial: (record: ManagedRecord | null) => Record<string, unknown>
  input: (value: Record<string, unknown>, record: ManagedRecord | null) => Record<string, unknown>
  list: () => Promise<{ items: ManagedRecord[]; total: number }>
  create: (input: Record<string, unknown>) => Promise<ManagedRecord>
  update: (id: string, input: Record<string, unknown>) => Promise<ManagedRecord>
  status: (id: string, input: Record<string, unknown>) => Promise<ManagedRecord>
  columns: Array<{ label: string; value: (record: ManagedRecord) => string; mono?: boolean; status?: boolean }>
}

const modelDescriptor: ManagedDescriptor = {
  title: "模型管理",
  noun: "模型",
  description: "维护企业允许使用的模型、能力、成本和可选 Secret Reference。Codex 编程环境使用 ChatGPT 登录，不需要模型 API Key。",
  sourceOwner: "domainry-model",
  id: (record) => (record as ModelEntry).model_id,
  fields: [
    { key: "key", label: "模型 Key", required: true },
    { key: "display_name", label: "显示名称", required: true },
    { key: "provider", label: "模型 Provider", required: true },
    { key: "provider_model", label: "模型 Provider 内的模型名", required: true },
    { key: "protocol", label: "协议", type: "select", required: true, options: [{ value: "openai", label: "OpenAI compatible" }, { value: "anthropic", label: "Anthropic" }, { value: "google", label: "Google" }] },
    { key: "credential_secret_id", label: "凭据 Secret ID", help: "Codex 编程环境留空；只有需要 API 凭证的其他 Agent 才填写。" },
    { key: "context_window", label: "上下文窗口", type: "number", required: true },
    { key: "max_output_tokens", label: "最大输出 Token", type: "number", required: true },
    { key: "input_micros_per_million", label: "百万输入 Token 成本", type: "number", required: true },
    { key: "output_micros_per_million", label: "百万输出 Token 成本", type: "number", required: true },
    { key: "tools", label: "支持工具调用", type: "boolean" },
    { key: "vision", label: "支持视觉输入", type: "boolean" },
    { key: "reasoning", label: "支持推理", type: "boolean" },
  ],
  initial: (record) => {
    const model = record as ModelEntry | null
    return {
      key: model?.key ?? "", display_name: model?.display_name ?? "", provider: model?.provider ?? "",
      provider_model: model?.provider_model ?? "", protocol: model?.protocol ?? "openai",
      credential_secret_id: model?.credential?.secret_id ?? "", context_window: model?.context_window ?? 128000,
      max_output_tokens: model?.max_output_tokens ?? 8192,
      input_micros_per_million: model?.input_micros_per_million ?? 0,
      output_micros_per_million: model?.output_micros_per_million ?? 0,
      tools: model?.capabilities.tools ?? true, vision: model?.capabilities.vision ?? false,
      reasoning: model?.capabilities.reasoning ?? false,
    }
  },
  input: (value, record) => ({
    key: value.key, display_name: value.display_name, provider: value.provider, provider_model: value.provider_model,
    protocol: value.protocol, credential_secret_id: value.credential_secret_id, context_window: value.context_window,
    max_output_tokens: value.max_output_tokens, input_micros_per_million: value.input_micros_per_million,
    output_micros_per_million: value.output_micros_per_million, params: {},
    capabilities: { tools: value.tools, vision: value.vision, reasoning: value.reasoning },
    ...(record ? { expected_version: (record as ModelEntry).version } : {}),
  }),
  list: projectClient.models.list as () => Promise<{ items: ManagedRecord[]; total: number }>,
  create: projectClient.models.create as (input: Record<string, unknown>) => Promise<ManagedRecord>,
  update: projectClient.models.update as (id: string, input: Record<string, unknown>) => Promise<ManagedRecord>,
  status: projectClient.models.status as (id: string, input: Record<string, unknown>) => Promise<ManagedRecord>,
  columns: [
    { label: "模型", value: (record) => (record as ModelEntry).display_name },
    { label: "模型 Provider", value: (record) => `${(record as ModelEntry).provider} / ${(record as ModelEntry).provider_model}`, mono: true },
    { label: "Secret Reference", value: (record) => (record as ModelEntry).credential?.secret_id ?? "ChatGPT 登录", mono: true },
    { label: "上下文", value: (record) => number((record as ModelEntry).context_window) },
    { label: "状态", value: (record) => record.status, status: true },
  ],
}

const modelPolicyDescriptor: ManagedDescriptor = {
  title: "模型访问策略",
  noun: "模型策略",
  description: "按企业、组织、用户、角色或 Workspace 建立模型白名单。没有匹配策略时 Model Route 默认拒绝，不存在隐式全企业放行。",
  sourceOwner: "domainry-model",
  id: (record) => (record as ModelPolicy).policy_id,
  fields: [
    { key: "name", label: "策略名称", required: true },
    { key: "priority", label: "优先级", type: "number", required: true },
    { key: "organization_id", label: "组织 ID" },
    { key: "user_id", label: "用户 ID" },
    { key: "role", label: "职业角色" },
    { key: "workspace_id", label: "Workspace ID" },
    { key: "allowed_model_ids", label: "允许的模型 ID（换行或逗号分隔）", type: "textarea", required: true },
    { key: "preferred_model_ids", label: "优先模型 ID（必须属于允许列表）", type: "textarea" },
    { key: "allowed_providers", label: "允许的 Provider" },
    { key: "allowed_protocols", label: "允许的协议" },
    { key: "maximum_input_micros_per_million", label: "百万输入 Token 最高成本", type: "number" },
    { key: "maximum_output_micros_per_million", label: "百万输出 Token 最高成本", type: "number" },
  ],
  initial: (record) => {
    const policy = record as ModelPolicy | null
    return {
      name: policy?.name ?? "", priority: policy?.priority ?? 0,
      organization_id: policy?.scope.organization_id ?? "", user_id: policy?.scope.user_id ?? "",
      role: policy?.scope.role ?? "", workspace_id: policy?.scope.workspace_id ?? "",
      allowed_model_ids: policy?.allowed_model_ids.join("\n") ?? "",
      preferred_model_ids: policy?.preferred_model_ids?.join("\n") ?? "",
      allowed_providers: policy?.allowed_providers?.join(", ") ?? "",
      allowed_protocols: policy?.allowed_protocols?.join(", ") ?? "",
      maximum_input_micros_per_million: policy?.maximum_input_micros_per_million ?? 0,
      maximum_output_micros_per_million: policy?.maximum_output_micros_per_million ?? 0,
    }
  },
  input: (value, record) => ({
    name: value.name, priority: value.priority,
    scope: {
      organization_id: value.organization_id, user_id: value.user_id,
      role: value.role, workspace_id: value.workspace_id,
    },
    allowed_model_ids: stringList(value.allowed_model_ids),
    preferred_model_ids: stringList(value.preferred_model_ids),
    allowed_providers: stringList(value.allowed_providers),
    allowed_protocols: stringList(value.allowed_protocols),
    maximum_input_micros_per_million: value.maximum_input_micros_per_million,
    maximum_output_micros_per_million: value.maximum_output_micros_per_million,
    ...(record ? { expected_version: (record as ModelPolicy).version } : {}),
  }),
  list: projectClient.modelPolicies.list as () => Promise<{ items: ManagedRecord[]; total: number }>,
  create: projectClient.modelPolicies.create as (input: Record<string, unknown>) => Promise<ManagedRecord>,
  update: projectClient.modelPolicies.update as (id: string, input: Record<string, unknown>) => Promise<ManagedRecord>,
  status: projectClient.modelPolicies.status as (id: string, input: Record<string, unknown>) => Promise<ManagedRecord>,
  columns: [
    { label: "策略", value: (record) => (record as ModelPolicy).name },
    { label: "范围", value: (record) => scopeText((record as ModelPolicy).scope), mono: true },
    { label: "允许模型", value: (record) => (record as ModelPolicy).allowed_model_ids.join("、"), mono: true },
    { label: "优先级", value: (record) => String((record as ModelPolicy).priority) },
    { label: "版本", value: (record) => `v${record.version}` },
    { label: "状态", value: (record) => record.status, status: true },
  ],
}

const budgetDescriptor: ManagedDescriptor = {
  title: "预算额度",
  noun: "预算",
  description: "按企业、组织、用户、角色、Workspace 与模型限制内部成本。硬预算会在业务模型调用前拒绝配额预留。",
  sourceOwner: "domainry-usage",
  id: (record) => (record as Budget).budget_id,
  fields: [
    { key: "name", label: "预算名称", required: true },
    { key: "period", label: "周期", type: "select", required: true, options: [{ value: "monthly", label: "每月" }, { value: "daily", label: "每日" }] },
    { key: "limit_micros", label: "成本上限（micros）", type: "number", required: true },
    { key: "alert_threshold_basis_points", label: "告警阈值（基点）", type: "number", required: true },
    { key: "hard_limit", label: "超额时硬拒绝", type: "boolean" },
    { key: "organization_id", label: "组织 ID" },
    { key: "user_id", label: "用户 ID" },
    { key: "role", label: "职业角色" },
    { key: "workspace_id", label: "Workspace ID" },
    { key: "model_id", label: "模型 ID" },
  ],
  initial: (record) => {
    const budget = record as Budget | null
    return {
      name: budget?.name ?? "", period: budget?.period ?? "monthly", limit_micros: budget?.limit_micros ?? 100000000,
      alert_threshold_basis_points: budget?.alert_threshold_basis_points ?? 8000, hard_limit: budget?.hard_limit ?? true,
      organization_id: budget?.scope.organization_id ?? "", user_id: budget?.scope.user_id ?? "",
      role: budget?.scope.role ?? "", workspace_id: budget?.scope.workspace_id ?? "", model_id: budget?.scope.model_id ?? "",
    }
  },
  input: (value, record) => ({
    name: value.name, period: value.period, limit_micros: value.limit_micros,
    alert_threshold_basis_points: value.alert_threshold_basis_points, hard_limit: value.hard_limit,
    scope: {
      organization_id: value.organization_id, user_id: value.user_id, role: value.role,
      workspace_id: value.workspace_id, model_id: value.model_id,
    },
    ...(record ? { expected_version: (record as Budget).version } : {}),
  }),
  list: projectClient.budgets.list as () => Promise<{ items: ManagedRecord[]; total: number }>,
  create: projectClient.budgets.create as (input: Record<string, unknown>) => Promise<ManagedRecord>,
  update: projectClient.budgets.update as (id: string, input: Record<string, unknown>) => Promise<ManagedRecord>,
  status: projectClient.budgets.status as (id: string, input: Record<string, unknown>) => Promise<ManagedRecord>,
  columns: [
    { label: "预算", value: (record) => (record as Budget).name },
    { label: "范围", value: (record) => scopeText((record as Budget).scope), mono: true },
    { label: "周期", value: (record) => (record as Budget).period === "daily" ? "每日" : "每月" },
    { label: "上限", value: (record) => micros((record as Budget).limit_micros) },
    { label: "策略", value: (record) => (record as Budget).hard_limit ? "硬拒绝" : "仅告警" },
    { label: "状态", value: (record) => record.status, status: true },
  ],
}

export function ModelsPage({ canWrite }: { canWrite: boolean }) {
  const [section, setSection] = useState<"catalog" | "policies">("catalog")
  const navigation = <nav className="guard-tabs" aria-label="模型管理分类">
    <button type="button" className={section === "catalog" ? "is-active" : ""} onClick={() => setSection("catalog")}>模型目录</button>
    <button type="button" className={section === "policies" ? "is-active" : ""} onClick={() => setSection("policies")}>模型白名单</button>
  </nav>
  return <ManagedPage key={section} descriptor={section === "catalog" ? modelDescriptor : modelPolicyDescriptor} canWrite={canWrite} navigation={navigation} />
}

export function BudgetsPage({ canWrite }: { canWrite: boolean }) {
  return <ManagedPage descriptor={budgetDescriptor} canWrite={canWrite} />
}

function ManagedPage({ descriptor, canWrite, navigation }: { descriptor: ManagedDescriptor; canWrite: boolean; navigation?: ReactNode }) {
  const [items, setItems] = useState<ManagedRecord[]>([])
  const [query, setQuery] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const [editing, setEditing] = useState<ManagedRecord | null | undefined>(undefined)

  const load = useCallback(() => {
    setLoading(true)
    setError(null)
    void descriptor.list().then((page) => setItems(page.items)).catch(showError(setError)).finally(() => setLoading(false))
  }, [descriptor])
  useEffect(load, [load])

  const visible = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase()
    return normalized ? items.filter((item) => JSON.stringify(item).toLocaleLowerCase().includes(normalized)) : items
  }, [items, query])

  async function toggle(record: ManagedRecord) {
    setError(null)
    try {
      await descriptor.status(descriptor.id(record), {
        status: record.status === "active" ? "disabled" : "active",
        expected_version: record.version,
      })
      setNotice(`${descriptor.noun}状态已更新`)
      load()
    } catch (cause) {
      setError(cause)
    }
  }

  return <div className="workspace-page">
    <PageHeader title={descriptor.title} description={descriptor.description} onCreate={canWrite ? () => setEditing(null) : undefined} noun={descriptor.noun} />
    <OwnerStrip owner={descriptor.sourceOwner} />
    {navigation}
    <div className="table-toolbar"><label className="search-control"><Search /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`搜索${descriptor.noun}`} /></label><span className="table-total">共 {visible.length} 条</span></div>
    <Notices notice={notice} error={error} onClose={() => setNotice("")} onRetry={load} />
    <div className="data-region" aria-busy={loading}>{loading ? <Loading /> : visible.length ? <table className="data-table"><thead><tr>{descriptor.columns.map((column) => <th key={column.label}>{column.label}</th>)}{canWrite && <th className="actions-column">操作</th>}</tr></thead><tbody>{visible.map((record) => <tr key={descriptor.id(record)}>{descriptor.columns.map((column) => <td key={column.label} data-label={column.label} className={column.mono ? "mono" : ""}>{column.status ? <span className={`status-label status-${record.status}`}>{status(record.status)}</span> : column.value(record)}</td>)}{canWrite && <td data-label="操作" className="row-actions"><Button variant="ghost" size="icon" aria-label="编辑" onClick={() => setEditing(record)}><Pencil /></Button><Button variant="ghost" size="icon" aria-label="切换状态" onClick={() => void toggle(record)}>{record.status === "active" ? <Ban /> : <Check />}</Button></td>}</tr>)}</tbody></table> : <Empty noun={descriptor.noun} onCreate={canWrite ? () => setEditing(null) : undefined} />}</div>
    {canWrite && editing !== undefined && <Editor title={descriptor.noun} fields={descriptor.fields} value={descriptor.initial(editing)} onClose={() => setEditing(undefined)} onSubmit={async (value) => { const input = descriptor.input(value, editing); if (editing) await descriptor.update(descriptor.id(editing), input); else await descriptor.create(input); setEditing(undefined); setNotice(`${descriptor.noun}已保存`); load() }} />}
  </div>
}

export function SecretsPage({ canWrite }: { canWrite: boolean }) {
  const confirm = useConfirmation()
  const [items, setItems] = useState<SecretMetadata[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const [editing, setEditing] = useState<{ mode: "create" | "rotate"; record?: SecretMetadata } | null>(null)
  const load = useCallback(() => { setLoading(true); setError(null); void projectClient.secrets.list().then((page) => setItems(page.items)).catch(showError(setError)).finally(() => setLoading(false)) }, [])
  useEffect(load, [load])

  async function revoke(record: SecretMetadata) {
    if (!await confirm({ title: `吊销密钥“${record.name}”`, description: "密钥及其尚未消费的租约会立即失效。", confirmLabel: "吊销密钥", tone: "danger" })) return
    try {
      await projectClient.secrets.revoke(record.secret_id, { expected_version: record.version, reason: "revoked from Enterprise Console" })
      setNotice("密钥已吊销")
      load()
    } catch (cause) { setError(cause) }
  }

  return <div className="workspace-page">
    <PageHeader title="密钥管理" description="创建、轮换、吊销并查看租约使用事实。列表和详情永远不会返回明文。" noun="密钥" onCreate={canWrite ? () => setEditing({ mode: "create" }) : undefined} />
    <OwnerStrip owner="domainry-secret" />
    <Notices notice={notice} error={error} onClose={() => setNotice("")} onRetry={load} />
    <div className="data-region" aria-busy={loading}>{loading ? <Loading /> : items.length ? <table className="data-table"><thead><tr><th>密钥</th><th>类型</th><th>Secret ID</th><th>密钥版本</th><th>最近轮换</th><th>状态</th>{canWrite && <th>操作</th>}</tr></thead><tbody>{items.map((record) => <tr key={record.secret_id}><td data-label="密钥">{record.name}</td><td data-label="类型">{record.kind}</td><td data-label="Secret ID" className="mono">{record.secret_id}</td><td data-label="密钥版本" className="mono">{record.key_version}</td><td data-label="最近轮换">{date(record.last_rotated_at)}</td><td data-label="状态"><span className={`status-label status-${record.status}`}>{status(record.status)}</span></td>{canWrite && <td data-label="操作" className="row-actions"><Button variant="ghost" size="icon" aria-label="轮换" onClick={() => setEditing({ mode: "rotate", record })}><RefreshCw /></Button><Button variant="ghost" size="icon" aria-label="吊销" disabled={record.status === "revoked"} onClick={() => void revoke(record)}><Ban /></Button></td>}</tr>)}</tbody></table> : <Empty noun="密钥" onCreate={canWrite ? () => setEditing({ mode: "create" }) : undefined} />}</div>
    {canWrite && editing && <Editor title={editing.mode === "create" ? "新建密钥" : `轮换 ${editing.record?.name}`} fields={editing.mode === "create" ? secretCreateFields : [{ key: "value", label: "新密钥值", type: "password", required: true }]} value={editing.mode === "create" ? { name: "", kind: "api_key", scope: "{}", value: "" } : { value: "" }} onClose={() => setEditing(null)} onSubmit={async (value) => { if (editing.mode === "create") await projectClient.secrets.create({ name: value.name, kind: value.kind, scope: parseObject(value.scope), value: value.value }); else await projectClient.secrets.rotate(editing.record!.secret_id, { value: value.value, expected_version: editing.record!.version }); setEditing(null); setNotice(editing.mode === "create" ? "密钥已创建" : "密钥已轮换"); load() }} />}
  </div>
}

const secretCreateFields: Field[] = [
  { key: "name", label: "密钥名称", required: true },
  { key: "kind", label: "类型", type: "select", required: true, help: "私有 HTTPS Git 必须选择 Git HTTPS Basic。", options: [{ value: "api_key", label: "API Key" }, { value: "oauth", label: "OAuth" }, { value: "git_https_basic", label: "Git HTTPS Basic" }, { value: "ssh_key", label: "SSH Key" }, { value: "token", label: "Token" }] },
  { key: "scope", label: "作用域 JSON", type: "textarea", required: true, help: "Git 凭据至少包含 git_host，可选 repository_path，例如 {\"git_host\":\"github.com\",\"repository_path\":\"domainry/domainry-console.git\"}。" },
  { key: "value", label: "密钥值", type: "password", required: true, help: "Git HTTPS Basic 使用 {\"username\":\"x-access-token\",\"password\":\"<token>\"}；创建后不再回显。" },
]

export function UsageLedgerPage() {
  const [items, setItems] = useState<UsageEvent[]>([])
  const [analytics, setAnalytics] = useState<UsageAnalytics | null>(null)
  const [dimension, setDimension] = useState("organization")
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const load = useCallback(() => { setLoading(true); setError(null); void Promise.all([projectClient.usage(200), projectClient.usageAnalytics()]).then(([page, result]) => { setItems(page.items); setAnalytics(result) }).catch(showError(setError)).finally(() => setLoading(false)) }, [])
  useEffect(load, [load])
  async function exportLedger() { if (!analytics) return; setExporting(true); setError(null); try { const file = await projectClient.usageExport(analytics.period_start, analytics.as_of); downloadFile(file.blob, file.filename); setNotice("当前账期的不可变用量账本已导出") } catch (cause) { setError(cause) } finally { setExporting(false) } }
  const allocations = analytics?.allocations.filter((item) => item.dimension === dimension) ?? []
  const maximumDaily = Math.max(1, ...(analytics?.daily.map((item) => item.cost_micros) ?? []))
  return <div className="workspace-page usage-page"><header className="page-heading"><div><p className="page-eyebrow">Usage Intelligence</p><h1>用量与内部结算</h1><p>预测、异常、配额趋势和内部分摊全部由 Usage 的不可变账本计算；这里不处理外部支付、发票或订阅。</p></div><div className="heading-actions"><Button variant="outline" onClick={load} disabled={loading}><RefreshCw />刷新</Button><Button onClick={() => void exportLedger()} disabled={!analytics || exporting}><Download />{exporting ? "正在导出…" : "导出账本"}</Button></div></header><OwnerStrip owner="domainry-usage" /><Notices notice={notice} error={error} onClose={() => setNotice("")} onRetry={load} />{loading ? <Loading /> : analytics ? <>
    <section className="usage-summary"><UsageMetric label="本月已结算" value={micros(analytics.totals.cost_micros)} note={`${number(analytics.totals.event_count)} 次调用`} /><UsageMetric label="月末预测" value={micros(analytics.forecast_cost_micros)} note="按已过时间外推，且包含有效预留下限" /><UsageMetric label="有效预留" value={micros(analytics.totals.reserved_micros)} note="尚未 commit 或 release" /><UsageMetric label="Token" value={number(analytics.totals.input_tokens + analytics.totals.output_tokens)} note={`输入 ${number(analytics.totals.input_tokens)} · 输出 ${number(analytics.totals.output_tokens)}`} /><UsageMetric label="同比前一等长窗口" value={analytics.comparison_available ? basisPoints(analytics.cost_change_basis_points) : "证据不足"} note={analytics.comparison_available ? `前窗 ${micros(analytics.previous_comparable_cost_micros)}` : "前一窗口没有已结算用量"} /></section>
    <div className="usage-grid"><section className="catalog-section usage-trend"><header><div><p className="page-eyebrow">30-day trend</p><h2>成本趋势</h2><p>按 UTC 日历日聚合，不把缺失日伪装成采集失败。</p></div></header><div className="usage-bars">{analytics.daily.map((point) => <div key={point.date} title={`${point.date} · ${micros(point.cost_micros)}`}><span style={{ height: `${Math.max(point.cost_micros ? 4 : 1, point.cost_micros / maximumDaily * 100)}%` }} /><small>{point.date.slice(5)}</small></div>)}</div></section><section className="catalog-section"><header><div><p className="page-eyebrow">Anomalies</p><h2>异常用量</h2><p>日成本尖峰与预算超限均保留可解释证据。</p></div><span className="table-total">{analytics.anomalies.length} 项</span></header><div className="usage-anomalies">{analytics.anomalies.length ? analytics.anomalies.map((item) => <div key={`${item.code}.${item.key}`}><span className={`usage-anomaly-icon is-${item.severity}`}><TriangleAlert /></span><div><strong>{anomalyName(item.code)}</strong><span>{item.dimension} · {item.key}</span><small>{item.evidence}</small></div><em>{micros(item.observed_micros)}</em></div>) : <div className="usage-healthy"><ShieldCheck /><strong>当前没有异常证据</strong><span>Usage 没有检测到成本尖峰或预算越线。</span></div>}</div></section></div>
    <section className="catalog-section"><header><div><p className="page-eyebrow">Budget positions</p><h2>预算与配额趋势</h2><p>已结算、有效预留和周期末预测使用每条预算自己的 Scope 与周期。</p></div><span className="table-total">{analytics.budgets.length} 条有效预算</span></header><div className="data-region">{analytics.budgets.length ? <table className="data-table"><thead><tr><th>预算</th><th>范围</th><th>已用 / 预留</th><th>周期末预测</th><th>上限</th><th>当前 / 预测占比</th><th>预计耗尽</th><th>状态</th></tr></thead><tbody>{analytics.budgets.map((budget) => <tr key={budget.budget_id}><td data-label="预算"><strong>{budget.name}</strong><small className="table-description">{budget.period === "daily" ? "每日" : "每月"} · {budget.hard_limit ? "硬限制" : "仅告警"}</small></td><td data-label="范围" className="mono">{scopeText(budget.scope)}</td><td data-label="已用 / 预留">{micros(budget.used_micros)} / {micros(budget.reserved_micros)}</td><td data-label="周期末预测">{micros(budget.forecast_micros)}</td><td data-label="上限">{micros(budget.limit_micros)}</td><td data-label="当前 / 预测占比">{basisPoints(budget.utilization_basis_points)} / {basisPoints(budget.forecast_utilization_basis_points)}</td><td data-label="预计耗尽">{budget.projected_exhaustion_at ? date(budget.projected_exhaustion_at) : "本周期不耗尽"}</td><td data-label="状态"><span className={`status-label status-${budgetStatusTone(budget.status)}`}>{budgetStatus(budget.status)}</span></td></tr>)}</tbody></table> : <SurfaceState tone="empty" icon={<WalletCards />} title="没有有效预算" description="未配置预算时模型调用不会被额度策略阻断，但用量仍会进入不可变账本。" />}</div></section>
    <section className="catalog-section usage-allocation"><header><div><p className="page-eyebrow">Internal allocation</p><h2>内部成本分摊</h2><p>同一账本分别按组织、用户、角色、Workspace 和模型聚合，不产生外部账单语义。</p></div><div className="guard-tabs">{["organization", "user", "role", "workspace", "model"].map((key) => <button key={key} className={dimension === key ? "is-active" : ""} onClick={() => setDimension(key)}>{dimensionName(key)}</button>)}</div></header><div className="data-region">{allocations.length ? <table className="data-table"><thead><tr><th>{dimensionName(dimension)}</th><th>调用次数</th><th>输入 Token</th><th>输出 Token</th><th>内部成本</th><th>占本月成本</th></tr></thead><tbody>{allocations.map((item) => <tr key={`${item.dimension}.${item.key}`}><td data-label={dimensionName(dimension)} className="mono">{item.key}</td><td data-label="调用次数">{number(item.event_count)}</td><td data-label="输入 Token">{number(item.input_tokens)}</td><td data-label="输出 Token">{number(item.output_tokens)}</td><td data-label="内部成本">{micros(item.cost_micros)}</td><td data-label="占本月成本">{basisPoints(item.share_basis_points)}</td></tr>)}</tbody></table> : <SurfaceState tone="empty" icon={<BarChart3 />} title="没有可分摊用量" description="当前账期尚无该维度的用量事实。" />}</div></section>
    <section className="catalog-section"><header><div><p className="page-eyebrow">Immutable ledger</p><h2>最近账本事实</h2><p>最多显示最近 200 条；完整账期使用 Source Owner CSV 导出。</p></div><span className="table-total">{items.length} 条</span></header><div className="data-region">{items.length ? <table className="data-table"><thead><tr><th>发生时间</th><th>模型</th><th>角色 / Workspace</th><th>输入 Token</th><th>输出 Token</th><th>内部成本</th><th>Run</th></tr></thead><tbody>{items.map((item) => <tr key={item.event_id}><td data-label="发生时间">{date(item.occurred_at)}</td><td data-label="模型" className="mono">{item.scope.model_id ?? "—"}</td><td data-label="范围">{`${item.scope.role ?? "—"} / ${item.scope.workspace_id ?? "—"}`}</td><td data-label="输入 Token">{number(item.input_tokens)}</td><td data-label="输出 Token">{number(item.output_tokens)}</td><td data-label="内部成本">{micros(item.cost_micros)}</td><td data-label="Run" className="mono">{item.run_id ?? "—"}</td></tr>)}</tbody></table> : <SurfaceState tone="empty" icon={<ShieldCheck />} title="还没有用量事实" description="完成第一笔模型调用并提交配额预留后会显示在这里。" />}</div></section>
  </> : null}</div>
}

function UsageMetric({ label, value, note }: { label: string; value: string; note: string }) { return <div><span>{label}</span><strong>{value}</strong><small>{note}</small></div> }

function PageHeader({ title, description, noun, onCreate }: { title: string; description: string; noun: string; onCreate?: () => void }) {
  return <header className="page-heading"><div><p className="page-eyebrow">Enterprise Control Plane</p><h1>{title}</h1><p>{description}</p></div>{onCreate && <Button onClick={onCreate}><Plus />新建{noun}</Button>}</header>
}

function OwnerStrip({ owner }: { owner: string }) {
  return <div className="owner-strip"><span><Check />权威数据源</span><code>{owner}</code><span className="owner-status">服务端代理已连接</span></div>
}

function Notices({ notice, error, onClose, onRetry }: { notice: string; error: unknown; onClose: () => void; onRetry: () => void }) {
  return <>{notice && <div className="notice success"><Check />{notice}<button aria-label="关闭" onClick={onClose}><X /></button></div>}{error != null && <FailureNotice cause={error} action={onRetry} actionLabel="重试" />}</>
}

function Editor({ title, fields, value: initial, onClose, onSubmit }: { title: string; fields: Field[]; value: Record<string, unknown>; onClose: () => void; onSubmit: (value: Record<string, unknown>) => Promise<void> }) {
  const [value, setValue] = useState(initial)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function submit(event: FormEvent) {
    event.preventDefault(); setSubmitting(true); setError(null)
    try { await onSubmit(value) } catch (cause) { setError(cause) } finally { setSubmitting(false) }
  }
  return <AccessibleDialog ariaLabel={title} onClose={onClose}><header><div><p className="page-eyebrow">Source Owner</p><h2>{title}</h2></div><Button variant="ghost" size="icon" aria-label="关闭对话框" onClick={onClose}><X /></Button></header><form onSubmit={submit}><div className="editor-fields">{fields.map((field) => <EditorField key={field.key} field={field} value={value[field.key]} onChange={(next) => setValue((current) => ({ ...current, [field.key]: next }))} />)}</div>{error != null && <FailureNotice cause={error} compact />}<footer><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button type="submit" disabled={submitting}>{submitting ? "正在保存…" : "保存"}</Button></footer></form></AccessibleDialog>
}

function EditorField({ field, value, onChange }: { field: Field; value: unknown; onChange: (value: unknown) => void }) {
  if (field.type === "boolean") return <label className="checkbox-field"><input type="checkbox" checked={value === true} onChange={(event) => onChange(event.target.checked)} /><span><strong>{field.label}</strong><small>策略会显式保存此开关。</small></span></label>
  return <label className="form-field"><span>{field.label}{field.required && <em>必填</em>}</span>{field.type === "select" ? <select required={field.required} value={String(value ?? "")} onChange={(event) => onChange(event.target.value)}>{field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select> : field.type === "textarea" ? <textarea value={String(value ?? "")} required={field.required} onChange={(event) => onChange(event.target.value)} /> : <Input type={field.type === "number" ? "number" : field.type === "password" ? "password" : "text"} value={String(value ?? "")} required={field.required} onChange={(event) => onChange(field.type === "number" ? Number(event.target.value) : event.target.value)} />}{field.help && <small>{field.help}</small>}</label>
}

function Loading() { return <SurfaceState tone="loading" title="正在读取 Source Owner 事实" /> }
function Empty({ noun, onCreate }: { noun: string; onCreate?: () => void }) { return <SurfaceState tone="empty" icon={<KeyRound />} title={`还没有${noun}`} description="创建后将由对应 Source Owner 持有，Console 不复制领域数据。" action={onCreate} actionLabel="创建第一条" /> }
function status(value: string) { return ({ active: "启用", disabled: "停用", revoked: "已吊销" } as Record<string, string>)[value] ?? value }
function number(value: number) { return new Intl.NumberFormat("zh-CN").format(value) }
function micros(value: number) { return `${new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 4 }).format(value / 1_000_000)} 成本单位` }
function basisPoints(value: number) { return `${new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 1 }).format(value / 100)}%` }
function date(value: string) { const parsed = new Date(value); return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" }).format(parsed) }
function scopeText(scope: Budget["scope"] | ModelPolicy["scope"]) { const values = Object.entries(scope).filter(([, value]) => value).map(([key, value]) => `${key}=${value}`); return values.length ? values.join(" · ") : "企业全局" }
function stringList(value: unknown) { return String(value ?? "").split(/[\n,]/).map((item) => item.trim()).filter(Boolean) }
function dimensionName(value: string) { return ({ organization: "组织", user: "用户", role: "角色", workspace: "Workspace", model: "模型" } as Record<string, string>)[value] ?? value }
function anomalyName(value: string) { return value === "daily_cost_spike" ? "日成本尖峰" : value === "budget_exceeded" ? "预算已超限" : value === "budget_forecast_exceeded" ? "预测将超限" : value === "budget_warning" ? "预算达到告警线" : value }
function budgetStatus(value: string) { return ({ normal: "正常", warning: "达到告警线", forecast_exceeded: "预测超限", exceeded: "已超限" } as Record<string, string>)[value] ?? value }
function budgetStatusTone(value: string) { return value === "normal" ? "active" : value === "exceeded" ? "failed" : "pending" }
function downloadFile(blob: Blob, filename: string) { const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click(); URL.revokeObjectURL(url) }
function parseObject(value: unknown) { const parsed = JSON.parse(String(value ?? "{}")); if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") throw new Error("作用域必须是 JSON 对象"); return parsed }
function showError(setter: (value: unknown) => void) { return (cause: unknown) => setter(cause) }
