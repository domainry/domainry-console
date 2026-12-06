import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react"
import { Boxes, Check, Database, ExternalLink, GitBranch, Link, Pause, Play, Plus, Power, Search, X } from "lucide-react"

import type { IdentitySession } from "@/auth-client"
import { AccessibleDialog } from "@/components/AccessibleDialog"
import { FailureNotice, SurfaceState } from "@/components/SurfaceState"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  projectClient,
  type CodeNodeSummary,
  type Environment,
  type EnvironmentBlueprint,
  type GitProviderConnection,
  type ConsoleRecord,
  type RepositoryBinding,
  type SessionIndex,
  type WorkspaceConnection,
} from "@/project-client"

type CatalogRecord = RepositoryBinding | EnvironmentBlueprint | Environment | SessionIndex

type Field = {
  key: string
  label: string
  type?: "text" | "number" | "select"
  required?: boolean
  options?: Array<{ value: string; label: string }>
  help?: string
}

type Descriptor<T extends CatalogRecord> = {
  eyebrow: string
  title: string
  noun: string
  description: string
  icon: typeof GitBranch
  id: (record: T) => string
  list: () => Promise<{ items: T[] }>
  create?: (value: Record<string, unknown>) => Promise<T>
  fields?: Field[]
  initial?: () => Record<string, unknown>
  input?: (value: Record<string, unknown>) => Record<string, unknown>
  columns: Array<{ label: string; value: (record: T) => string; mono?: boolean; status?: boolean }>
}

const blueprintDescriptor: Descriptor<EnvironmentBlueprint> = {
  eyebrow: "Immutable Environment Catalog",
  title: "环境模板",
  noun: "环境模板版本",
  description: "发布不可变环境模板版本。模板冻结现成外部 Coding Agent、执行模式、资源、模型与工具需求；Domainry 不实现 Coding Agent。",
  icon: Boxes,
  id: (record) => `${record.environmentBlueprintId}@${record.version}`,
  list: projectClient.code.blueprints.list,
  create: projectClient.code.blueprints.create,
  fields: [
    { key: "displayName", label: "模板名称", required: true },
    { key: "blueprintId", label: "模板 ID", help: "留空会自动生成；发布新版本时填写已有模板 ID。" },
    { key: "version", label: "版本", type: "number", required: true },
    { key: "organizationId", label: "组织 ID", required: true },
    { key: "repositoryBindingId", label: "代码库绑定 ID", required: true },
    { key: "cpuMillis", label: "CPU（millicores）", type: "number", required: true },
    { key: "memoryMiB", label: "内存（MiB）", type: "number", required: true },
    { key: "workspaceDiskGiB", label: "Workspace 磁盘（GiB）", type: "number", required: true },
    { key: "pidsLimit", label: "进程数上限", type: "number", required: true },
    { key: "codingAgentProvider", label: "Coding Agent Provider", type: "select", required: true, options: [
      { value: "codex-acp", label: "Codex（ACP）" },
      { value: "claude-acp", label: "Claude Code（ACP）" },
      { value: "copilot-acp", label: "GitHub Copilot（ACP）" },
      { value: "amp-acp", label: "Amp（ACP）" },
      { value: "pi-acp", label: "Pi（ACP）" },
    ] },
    { key: "codingAgentMode", label: "Agent 执行模式", type: "select", required: true, options: [
      { value: "approve", label: "每次工具调用审批" },
      { value: "smart_approve", label: "敏感工具审批" },
      { value: "auto", label: "自动执行" },
    ] },
    { key: "requestedModelId", label: "默认模型 ID" },
    { key: "toolIds", label: "工具 ID", help: "多个工具用英文逗号分隔。" },
    { key: "autoSleepAfterSeconds", label: "自动休眠秒数", type: "number", help: "留空表示不自动休眠。" },
  ],
  initial: () => ({ displayName: "", blueprintId: "", version: 1, organizationId: "", repositoryBindingId: "", cpuMillis: 2000, memoryMiB: 4096, workspaceDiskGiB: 20, pidsLimit: 512, codingAgentProvider: "codex-acp", codingAgentMode: "smart_approve", requestedModelId: "", toolIds: "", autoSleepAfterSeconds: 1800 }),
  input: (value) => ({
    environmentBlueprintId: optional(value.blueprintId) ?? identity("blueprint"), version: value.version,
    tenantId: "", organizationId: value.organizationId, displayName: value.displayName,
    repositoryBindingId: value.repositoryBindingId,
    resources: {
      cpuMillis: value.cpuMillis,
      memoryBytes: mebibytes(value.memoryMiB),
      workspaceDiskBytes: gibibytes(value.workspaceDiskGiB),
      pidsLimit: value.pidsLimit,
    },
    codingAgentProvider: value.codingAgentProvider, codingAgentMode: value.codingAgentMode,
    requestedModelId: optional(value.requestedModelId), toolIds: list(value.toolIds),
    networkPolicy: "runtime_default", persistencePolicy: "persistent_workspace",
    autoSleepAfterSeconds: optionalNumber(value.autoSleepAfterSeconds), createdByUserId: "",
  }),
  columns: [
    { label: "模板", value: (record) => record.displayName },
    { label: "版本", value: (record) => `v${record.version}` },
    { label: "代码库绑定", value: (record) => record.repositoryBindingId, mono: true },
    { label: "资源", value: (record) => `${record.runtime.resources.cpuMillis}m · ${bytes(record.runtime.resources.memoryBytes)} · ${bytes(record.runtime.resources.workspaceDiskBytes)}` },
    { label: "Coding Agent", value: (record) => `${record.codingAgentProvider} · ${record.codingAgentMode}`, mono: true },
    { label: "默认模型", value: (record) => record.requestedModelId ?? "未指定", mono: true },
    { label: "创建人", value: (record) => record.createdByUserId, mono: true },
  ],
}

export function RepositoriesPage() {
  const [connections, setConnections] = useState<GitProviderConnection[]>([])
  const [repositories, setRepositories] = useState<RepositoryBinding[]>([])
  const [query, setQuery] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const [editor, setEditor] = useState<"connection" | "repository" | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    setError(null)
    void Promise.all([
      projectClient.code.gitProviderConnections.list(),
      projectClient.code.repositories.list(),
    ]).then(([connectionResult, repositoryResult]) => {
      setConnections(connectionResult.items)
      setRepositories(repositoryResult.items)
    }).catch((cause) => setError(cause)).finally(() => setLoading(false))
  }, [])

  useEffect(load, [load])
  const visibleRepositories = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase()
    return normalized ? repositories.filter((item) => JSON.stringify(item).toLocaleLowerCase().includes(normalized)) : repositories
  }, [query, repositories])
  const connectionNames = useMemo(() => new Map(connections.map((item) => [item.gitProviderConnectionId, item.displayName])), [connections])
  const connectionFields: Field[] = [
    { key: "displayName", label: "连接名称", required: true },
    { key: "organizationId", label: "组织 ID", required: true },
    { key: "provider", label: "代码托管平台", type: "select", required: true, options: [{ value: "github", label: "GitHub" }, { value: "gitlab", label: "GitLab" }, { value: "gitea", label: "Gitea" }, { value: "generic", label: "通用 Git" }] },
    { key: "endpoint", label: "Provider Endpoint", required: true, help: "必须是不含用户名、密码或 Token 的 HTTPS 地址。" },
    { key: "credentialSecretId", label: "凭据 Secret ID", help: "留空表示公开仓库；私有仓库引用 kind=git_https_basic 且 scope.git_host 与 Clone URL 一致的 Secret。" },
  ]
  const repositoryFields: Field[] = [
    { key: "displayName", label: "显示名称", required: true },
    { key: "organizationId", label: "组织 ID", required: true, help: "必须与 Provider Connection 属于同一组织范围。" },
    { key: "gitProviderConnectionId", label: "Provider Connection", type: "select", required: true, options: [{ value: "", label: "请选择连接" }, ...connections.filter((item) => item.status === "active").map((item) => ({ value: item.gitProviderConnectionId, label: `${item.displayName} · ${item.provider}` }))] },
    { key: "repositoryPath", label: "仓库路径", required: true, help: "例如 domainry/domainry-console。" },
    { key: "cloneUrl", label: "Clone URL", required: true, help: "必须是不含用户名、密码、Token、Query 或 Fragment 的 HTTP(S) URL；使用凭据时必须为 HTTPS 且与 Provider Endpoint 同源。" },
    { key: "defaultBranch", label: "默认分支", required: true },
    { key: "maxEnvironmentsPerUser", label: "每用户环境上限", type: "number", required: true, help: "Control 会在创建环境的数据库事务中强制执行，范围 1–100。" },
  ]

  async function createConnection(value: Record<string, unknown>) {
    await projectClient.code.gitProviderConnections.create({
      gitProviderConnectionId: identity("git_connection"),
      tenantId: "",
      organizationId: value.organizationId,
      displayName: value.displayName,
      provider: value.provider,
      endpoint: value.endpoint,
      credentialSecretId: optional(value.credentialSecretId),
    })
    setEditor(null)
    setNotice("Git Provider Connection 已创建")
    load()
  }

  async function createRepository(value: Record<string, unknown>) {
    await projectClient.code.repositories.create({
      repositoryBindingId: identity("repository"),
      tenantId: "",
      organizationId: value.organizationId,
      displayName: value.displayName,
      gitProviderConnectionId: value.gitProviderConnectionId,
      repositoryPath: value.repositoryPath,
      cloneUrl: value.cloneUrl,
      defaultBranch: value.defaultBranch,
      workspacePolicy: { maxEnvironmentsPerUser: value.maxEnvironmentsPerUser },
    })
    setEditor(null)
    setNotice("代码库绑定已创建")
    load()
  }

  return <div className="workspace-page">
    <header className="page-heading"><div><p className="page-eyebrow">Engineering Assets</p><h1>代码库连接</h1><p>先登记组织级 Git Provider Connection，再绑定代码库、默认分支和每用户环境上限。私有仓库凭据由 Node 通过一次性 Secret Lease 使用，浏览器、Control 和 Workspace Volume 都拿不到明文。</p></div><Button onClick={() => setEditor("repository")} disabled={!connections.some((item) => item.status === "active")}><Plus />绑定代码库</Button></header>
    <div className="owner-strip"><span><Check />权威数据源</span><code>domainry-code-control</code><span className="owner-status">Console 签名代理已连接</span></div>
    {notice && <div className="notice success"><Check />{notice}<button aria-label="关闭" onClick={() => setNotice("")}><X /></button></div>}
    {error != null && <FailureNotice cause={error} action={load} actionLabel="重试" />}

    <section className="catalog-section">
      <header><div><p className="page-eyebrow">Provider Connections</p><h2>Git Provider 连接</h2><p>连接复用统一的 Provider 入口和 Secret 引用，可作为后续停用与凭据轮换的边界。</p></div><Button variant="outline" onClick={() => setEditor("connection")}><Plus />新建连接</Button></header>
      <div className="data-region" aria-busy={loading}>{loading ? <Loading /> : connections.length ? <table className="data-table"><thead><tr><th>连接</th><th>Provider</th><th>组织</th><th>Endpoint</th><th>凭据</th><th>状态</th></tr></thead><tbody>{connections.map((connection) => <tr key={connection.gitProviderConnectionId}><td data-label="连接">{connection.displayName}</td><td data-label="Provider">{connection.provider}</td><td data-label="组织" className="mono">{connection.organizationId}</td><td data-label="Endpoint" className="mono">{connection.endpoint}</td><td data-label="凭据" className="mono">{connection.credentialSecretId ?? "公开访问"}</td><td data-label="状态"><span className={`status-label status-${connection.status}`}>{connection.status === "active" ? "启用" : "停用"}</span></td></tr>)}</tbody></table> : <SurfaceState tone="empty" icon={<GitBranch />} title="还没有 Git Provider 连接" description="先创建连接，再登记代码库。" action={() => setEditor("connection")} actionLabel="创建第一条" />}</div>
    </section>

    <section className="catalog-section">
      <header><div><p className="page-eyebrow">Repository Bindings</p><h2>代码库绑定</h2><p>绑定仓库路径、Clone URL、默认分支和 Workspace 创建策略。</p></div></header>
      <div className="table-toolbar"><label className="search-control"><Search /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索代码库绑定" /></label><span className="table-total">共 {visibleRepositories.length} 条</span></div>
      <div className="data-region" aria-busy={loading}>{loading ? <Loading /> : visibleRepositories.length ? <table className="data-table"><thead><tr><th>代码库</th><th>Provider Connection</th><th>仓库路径</th><th>默认分支</th><th>每用户环境上限</th></tr></thead><tbody>{visibleRepositories.map((repository) => <tr key={repository.repositoryBindingId}><td data-label="代码库">{repository.displayName}</td><td data-label="Provider Connection">{connectionNames.get(repository.gitProviderConnectionId) ?? repository.gitProviderConnectionId}</td><td data-label="仓库路径" className="mono">{repository.repositoryPath}</td><td data-label="默认分支" className="mono">{repository.defaultBranch}</td><td data-label="每用户环境上限">{repository.workspacePolicy.maxEnvironmentsPerUser}</td></tr>)}</tbody></table> : <SurfaceState tone="empty" icon={<GitBranch />} title="还没有代码库绑定" description={connections.length ? "绑定第一条代码库后会显示在这里。" : "必须先创建 Git Provider 连接。"} action={connections.some((item) => item.status === "active") ? () => setEditor("repository") : undefined} actionLabel="绑定第一条" />}</div>
    </section>

    {editor === "connection" && <CatalogEditor title="新建 Git Provider 连接" fields={connectionFields} initial={{ displayName: "", organizationId: "", provider: "github", endpoint: "https://github.com", credentialSecretId: "" }} onClose={() => setEditor(null)} onSubmit={createConnection} />}
    {editor === "repository" && <CatalogEditor title="绑定代码库" fields={repositoryFields} initial={{ displayName: "", organizationId: "", gitProviderConnectionId: "", repositoryPath: "", cloneUrl: "", defaultBranch: "main", maxEnvironmentsPerUser: 3 }} onClose={() => setEditor(null)} onSubmit={createRepository} />}
  </div>
}
export function BlueprintsPage() { return <CatalogPage descriptor={blueprintDescriptor} /> }
export function EnvironmentsPage() {
  const [environments, setEnvironments] = useState<Environment[]>([])
  const [blueprints, setBlueprints] = useState<EnvironmentBlueprint[]>([])
  const [nodes, setNodes] = useState<CodeNodeSummary[]>([])
  const [query, setQuery] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const [creating, setCreating] = useState(false)
  const [busyWorkspaceId, setBusyWorkspaceId] = useState("")
  const [connection, setConnection] = useState<WorkspaceConnection | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    setError(null)
    void Promise.all([
      projectClient.code.environments.list(),
      projectClient.code.blueprints.list(),
      projectClient.code.nodes.list(),
    ]).then(([environmentResult, blueprintResult, nodeResult]) => {
      setEnvironments(environmentResult.items)
      setBlueprints(blueprintResult.items)
      setNodes(nodeResult.items)
    }).catch((cause) => setError(cause)).finally(() => setLoading(false))
  }, [])

  useEffect(load, [load])
  const visible = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase()
    return normalized ? environments.filter((item) => JSON.stringify(item).toLocaleLowerCase().includes(normalized)) : environments
  }, [environments, query])
  const nodeById = useMemo(() => new Map(nodes.map((node) => [node.nodeId, node])), [nodes])
  const createFields: Field[] = [
    { key: "displayName", label: "环境名称", required: true },
    { key: "blueprintRef", label: "环境模板", type: "select", required: true, options: [{ value: "", label: "请选择模板" }, ...blueprints.map((item) => ({ value: `${item.environmentBlueprintId}@${item.version}`, label: `${item.displayName} · v${item.version} · ${item.organizationId}` }))] },
    { key: "budgetId", label: "预算 ID", help: "留空时使用模型与用量策略解析出的默认预算。" },
    { key: "preferredNodeId", label: "首选 Node", type: "select", options: [{ value: "", label: "自动调度" }, ...nodes.filter((node) => node.status === "online" || node.status === "busy").map((node) => ({ value: node.nodeId, label: `${node.displayName} · ${nodePlacement(node)}` }))] },
  ]

  async function createEnvironment(value: Record<string, unknown>) {
    const [environmentBlueprintId, rawVersion] = String(value.blueprintRef).split("@")
    const blueprint = blueprints.find((item) => item.environmentBlueprintId === environmentBlueprintId && item.version === Number(rawVersion))
    if (!blueprint) throw new Error("所选环境模板不存在或已不可用")
    await projectClient.code.environments.create({
      environmentId: identity("environment"),
      tenantId: "",
      organizationId: blueprint.organizationId,
      ownerUserId: "",
      ownerRole: "",
      displayName: value.displayName,
      environmentBlueprintId,
      blueprintVersion: Number(rawVersion),
      budgetId: optional(value.budgetId),
      preferredNodeId: optional(value.preferredNodeId),
    })
    setCreating(false)
    setNotice("Environment 与稳定 Workspace 已创建")
    load()
  }

  async function command(environment: Environment, operation: "start" | "stop" | "sleep" | "resume") {
    setBusyWorkspaceId(environment.workspaceId)
    setError(null)
    try {
      const result = await projectClient.code.workspaces.command({
        command: operation,
        params: { commandId: identity(`workspace_${operation}`), workspaceId: environment.workspaceId },
      })
      if (result.result === "rejected") throw new Error(result.data.message)
      setNotice(`${environment.displayName}：${workspaceOperation(operation)} 已提交`)
      load()
    } catch (cause) {
      setError(cause)
    } finally {
      setBusyWorkspaceId("")
    }
  }

  async function inspectConnection(environment: Environment) {
    setBusyWorkspaceId(environment.workspaceId)
    setError(null)
    try {
      setConnection(await projectClient.code.workspaces.connection(environment.workspaceId))
    } catch (cause) {
      setError(cause)
    } finally {
      setBusyWorkspaceId("")
    }
  }

  return <div className="workspace-page">
    <header className="page-heading"><div><p className="page-eyebrow">Persistent Coding Workspaces</p><h1>环境管理</h1><p>Environment 是企业授权与策略边界，Workspace 是稳定的逻辑开发电脑，Runtime 是可销毁的运行实例。</p></div><Button onClick={() => setCreating(true)} disabled={!blueprints.length}><Plus />新建环境</Button></header>
    <div className="owner-strip"><span><Check />权威数据源</span><code>domainry-code-control</code><span className="owner-status">{nodes.filter((node) => node.status === "online" || node.status === "busy").length} 个可调度 Node</span></div>
    {notice && <div className="notice success"><Check />{notice}<button aria-label="关闭" onClick={() => setNotice("")}><X /></button></div>}
    {error != null && <FailureNotice cause={error} action={load} actionLabel="重试" />}
    <div className="table-toolbar"><label className="search-control"><Search /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索环境、Workspace 或 Node" /></label><span className="table-total">共 {visible.length} 条</span></div>
    <div className="data-region" aria-busy={loading}>{loading ? <Loading /> : visible.length ? <table className="data-table environment-table"><thead><tr><th>环境</th><th>Workspace / Runtime</th><th>Node 健康</th><th>状态</th><th className="actions-column">操作</th></tr></thead><tbody>{visible.map((environment) => {
      const node = environment.assignedNodeId ? nodeById.get(environment.assignedNodeId) : undefined
      const busy = busyWorkspaceId === environment.workspaceId
      return <tr key={environment.environmentId}>
        <td data-label="环境"><strong>{environment.displayName}</strong><span className="table-description">{environment.environmentBlueprintId}@{environment.blueprintVersion} · {environment.ownerUserId}</span></td>
        <td data-label="Workspace / Runtime" className="mono">{environment.workspaceId}<span className="table-description">{environment.activeRuntimeId ?? "Runtime 尚未创建"}</span></td>
        <td data-label="Node 健康">{node ? <><span className={`status-label status-${node.status}`}>{node.displayName} · {nodeStatus(node.status)}</span><span className="table-description">{nodePlacement(node)} · 心跳 {relativeTime(node.lastSeenAt)}</span></> : <span className="empty-inline">等待调度</span>}</td>
        <td data-label="状态"><span className={`status-label status-${environment.workspaceStatus}`}>{workspaceStatus(environment.workspaceStatus)}</span></td>
        <td data-label="操作" className="actions-column"><div className="row-actions environment-actions">
          {canStart(environment.workspaceStatus) && <Button variant="ghost" size="sm" disabled={busy} onClick={() => void command(environment, environment.workspaceStatus === "sleeping" ? "resume" : "start")}><Play />{environment.workspaceStatus === "sleeping" ? "恢复" : "启动"}</Button>}
          {environment.workspaceStatus === "ready" && <Button variant="ghost" size="sm" disabled={busy} onClick={() => void command(environment, "sleep")}><Pause />休眠</Button>}
          {canStop(environment.workspaceStatus) && <Button variant="ghost" size="sm" disabled={busy} onClick={() => void command(environment, "stop")}><Power />停止</Button>}
          {environment.workspaceStatus === "ready" && <Button variant="ghost" size="sm" disabled={busy} onClick={() => void inspectConnection(environment)}><Link />连接</Button>}
        </div></td>
      </tr>
    })}</tbody></table> : <SurfaceState tone="empty" icon={<Database />} title="还没有开发环境" description={blueprints.length ? "从不可变模板创建第一台逻辑开发电脑。" : "必须先发布环境模板。"} action={blueprints.length > 0 ? () => setCreating(true) : undefined} actionLabel="创建第一条" />}</div>

    {creating && <CatalogEditor title="新建开发环境" fields={createFields} initial={{ displayName: "", blueprintRef: "", budgetId: "", preferredNodeId: "" }} onClose={() => setCreating(false)} onSubmit={createEnvironment} />}
    {connection && <AccessibleDialog ariaLabel="Workspace 连接详情" className="connection-dialog" onClose={() => setConnection(null)}><header><div><p className="page-eyebrow">Short-lived Runtime Route</p><h2>Workspace 连接详情</h2></div><Button variant="ghost" size="icon" aria-label="关闭对话框" onClick={() => setConnection(null)}><X /></Button></header><div className="connection-facts"><span>Workspace</span><code>{connection.workspaceId}</code><span>Runtime</span><code>{connection.runtimeId}</code><span>Node</span><code>{connection.nodeId}</code><span>Endpoint</span><code>{connection.endpoint}</code><span>访问票据</span><strong>{relativeTime(connection.access.expiresAt)}到期 · Token 不在界面显示</strong><span>Relay</span><strong>{connection.relay ? `已签发 · ${connection.relay.endpoint}` : "未签发，使用直连"}</strong></div><footer><Button onClick={() => setConnection(null)}>关闭</Button></footer></AccessibleDialog>}
  </div>
}
export function SessionsPage({ session }: { session: IdentitySession }) {
  const [sessions, setSessions] = useState<SessionIndex[]>([])
  const [roleModules, setRoleModules] = useState<ConsoleRecord[]>([])
  const [query, setQuery] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)

  const load = useCallback(() => {
    setLoading(true)
    setError(null)
    void Promise.all([
      projectClient.code.sessions.list(),
      projectClient.roleModules.list(1, 100, "engineer"),
    ]).then(([sessionResult, moduleResult]) => {
      setSessions(sessionResult.items)
      setRoleModules(moduleResult.items)
    }).catch((cause) => setError(cause)).finally(() => setLoading(false))
  }, [])

  useEffect(load, [load])
  const visible = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase()
    return normalized ? sessions.filter((item) => JSON.stringify(item).toLocaleLowerCase().includes(normalized)) : sessions
  }, [query, sessions])
  const engineerModule = roleModules.find((record) => roleModuleAvailable(record, session))

  return <div className="workspace-page">
    <header className="page-heading"><div><p className="page-eyebrow">Conversation Index</p><h1>会话管理</h1><p>这里仅展示跨端 Session/Run 索引和用量引用；消息正文、事件流、代码与 Diff 仍由 Workspace Runtime 持有。</p></div></header>
    <div className="owner-strip"><span><Check />权威数据源</span><code>domainry-code-control</code><span className="owner-status">{engineerModule ? `正文入口：${String(engineerModule.name)}` : "未发布可用工程师模块"}</span></div>
    {error != null && <FailureNotice cause={error} action={load} actionLabel="重试" />}
    <div className="table-toolbar"><label className="search-control"><Search /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索 Session、Run、Workspace 或所有者" /></label><span className="table-total">共 {visible.length} 条</span></div>
    <div className="data-region" aria-busy={loading}>{loading ? <Loading /> : visible.length ? <table className="data-table session-table"><thead><tr><th>Session / Run</th><th>状态</th><th>Workspace / Environment</th><th>所有者</th><th>用量引用</th><th>更新时间</th><th className="actions-column">正文</th></tr></thead><tbody>{visible.map((item) => {
      const href = engineerModule ? roleModuleSessionURL(engineerModule, item) : ""
      return <tr key={item.sessionId}>
        <td data-label="Session / Run" className="mono">{item.sessionId}<span className="table-description">{item.lastRunId ?? "尚无 Run"}</span></td>
        <td data-label="状态"><span className={`status-label status-${item.status}`}>{sessionStatus(item.status)}</span></td>
        <td data-label="Workspace / Environment" className="mono">{item.workspaceId}<span className="table-description">{item.environmentId ?? "未关联 Environment"}</span></td>
        <td data-label="所有者">{item.ownerUserId}<span className="table-description">{item.ownerRole}</span></td>
        <td data-label="用量引用" className="mono">{item.usageReference ?? "尚无用量引用"}</td>
        <td data-label="更新时间">{item.lastRunAt ? date(item.lastRunAt) : date(item.updatedAt)}</td>
        <td data-label="正文" className="actions-column">{href ? <Button variant="outline" size="sm" asChild><a href={href} target="_blank" rel="noreferrer"><ExternalLink />打开工程师模块</a></Button> : <span className="empty-inline">无授权入口</span>}</td>
      </tr>
    })}</tbody></table> : <SurfaceState tone="empty" icon={<Database />} title="还没有编码会话" description="工程师客户端创建 Session 后，索引会自动出现在这里。" />}</div>
  </div>
}

function CatalogPage<T extends CatalogRecord>({ descriptor }: { descriptor: Descriptor<T> }) {
  const [items, setItems] = useState<T[]>([])
  const [query, setQuery] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const [creating, setCreating] = useState(false)
  const Icon = descriptor.icon
  const load = useCallback(() => {
    setLoading(true); setError(null)
    void descriptor.list().then((result) => setItems(result.items)).catch((cause) => setError(cause)).finally(() => setLoading(false))
  }, [descriptor])
  useEffect(load, [load])
  const visible = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase()
    return normalized ? items.filter((item) => JSON.stringify(item).toLocaleLowerCase().includes(normalized)) : items
  }, [items, query])

  return <div className="workspace-page">
    <header className="page-heading"><div><p className="page-eyebrow">{descriptor.eyebrow}</p><h1>{descriptor.title}</h1><p>{descriptor.description}</p></div>{descriptor.create && <Button onClick={() => setCreating(true)}><Plus />新建{descriptor.noun}</Button>}</header>
    <div className="owner-strip"><span><Check />权威数据源</span><code>domainry-code-control</code><span className="owner-status">Console 签名代理已连接</span></div>
    <div className="table-toolbar"><label className="search-control"><Search /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`搜索${descriptor.noun}`} /></label><span className="table-total">共 {visible.length} 条</span></div>
    {notice && <div className="notice success"><Check />{notice}<button aria-label="关闭" onClick={() => setNotice("")}><X /></button></div>}
    {error != null && <FailureNotice cause={error} action={load} actionLabel="重试" />}
    <div className="data-region" aria-busy={loading}>{loading ? <Loading /> : visible.length ? <table className="data-table"><thead><tr>{descriptor.columns.map((column) => <th key={column.label}>{column.label}</th>)}</tr></thead><tbody>{visible.map((record) => <tr key={descriptor.id(record)}>{descriptor.columns.map((column) => <td key={column.label} data-label={column.label} className={column.mono ? "mono" : ""}>{column.status ? <span className={`status-label status-${rawStatus(record)}`}>{column.value(record)}</span> : column.value(record)}</td>)}</tr>)}</tbody></table> : <SurfaceState tone="empty" icon={<Icon />} title={`还没有${descriptor.noun}`} description={descriptor.create ? "创建第一条记录后会显示在这里。" : "客户端创建会话后，索引会自动出现在这里。"} action={descriptor.create ? () => setCreating(true) : undefined} actionLabel="创建第一条" />}</div>
    {creating && descriptor.create && descriptor.fields && descriptor.initial && descriptor.input && <CatalogEditor title={`新建${descriptor.noun}`} fields={descriptor.fields} initial={descriptor.initial()} onClose={() => setCreating(false)} onSubmit={async (value) => { await descriptor.create!(descriptor.input!(value)); setCreating(false); setNotice(`${descriptor.noun}已创建`); load() }} />}
  </div>
}

function CatalogEditor({ title, fields, initial, onClose, onSubmit }: { title: string; fields: Field[]; initial: Record<string, unknown>; onClose: () => void; onSubmit: (value: Record<string, unknown>) => Promise<void> }) {
  const [value, setValue] = useState(initial)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function submit(event: FormEvent) {
    event.preventDefault(); setSubmitting(true); setError(null)
    try { await onSubmit(value) } catch (cause) { setError(cause) } finally { setSubmitting(false) }
  }
  return <AccessibleDialog ariaLabel={title} onClose={onClose}><header><div><p className="page-eyebrow">domainry-code-control</p><h2>{title}</h2></div><Button variant="ghost" size="icon" aria-label="关闭对话框" onClick={onClose}><X /></Button></header><form onSubmit={submit}><div className="editor-fields">{fields.map((field) => <label className="form-field" key={field.key}><span>{field.label}{field.required && <em>必填</em>}</span>{field.type === "select" ? <select required={field.required} value={String(value[field.key] ?? "")} onChange={(event) => setValue((current) => ({ ...current, [field.key]: event.target.value }))}>{field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select> : <Input required={field.required} type={field.type === "number" ? "number" : "text"} value={String(value[field.key] ?? "")} onChange={(event) => setValue((current) => ({ ...current, [field.key]: field.type === "number" ? (event.target.value === "" ? "" : Number(event.target.value)) : event.target.value }))} />}{field.help && <small>{field.help}</small>}</label>)}</div>{error != null && <FailureNotice cause={error} compact />}<footer><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button type="submit" disabled={submitting}>{submitting ? "正在创建…" : "创建"}</Button></footer></form></AccessibleDialog>
}

function identity(prefix: string) { return `${prefix}_${crypto.randomUUID()}` }
function optional(value: unknown) { const text = String(value ?? "").trim(); return text || undefined }
function optionalNumber(value: unknown) { return value === "" || value == null ? undefined : Number(value) }
function list(value: unknown) { return String(value ?? "").split(",").map((item) => item.trim()).filter(Boolean) }
function mebibytes(value: unknown) { return Math.round(Number(value) * 1024 * 1024) }
function gibibytes(value: unknown) { return Math.round(Number(value) * 1024 * 1024 * 1024) }
function bytes(value: number) { return value >= 1024 ** 3 ? `${new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 1 }).format(value / 1024 ** 3)} GiB` : `${new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 }).format(value / 1024 ** 2)} MiB` }
function date(value: number) { return new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) }
function workspaceStatus(value: string) { return ({ pending: "等待调度", starting: "正在启动", ready: "可用", stopping: "正在停止", stopped: "已停止", sleeping: "休眠", unavailable: "不可用", failed: "失败", deleting: "正在删除" } as Record<string, string>)[value] ?? value }
function workspaceOperation(value: string) { return ({ start: "启动", stop: "停止", sleep: "休眠", resume: "恢复" } as Record<string, string>)[value] ?? value }
function canStart(status: string) { return ["pending", "stopped", "sleeping", "unavailable", "failed"].includes(status) }
function canStop(status: string) { return ["starting", "ready", "unavailable"].includes(status) }
function nodeStatus(value: string) { return ({ online: "在线", busy: "繁忙", sleeping: "休眠", offline: "离线" } as Record<string, string>)[value] ?? value }
function nodePlacement(node: CodeNodeSummary) {
  if (node.placement.kind === "local") return "本地节点"
  if (node.placement.kind === "cloud") return `${node.placement.provider} · ${node.placement.region}`
  return `${node.placement.siteId} · ${node.placement.networkZone}`
}
function roleModuleAvailable(record: ConsoleRecord, session: IdentitySession) {
  const required = String(record.required_permission_key ?? "").trim()
  const permissions = new Set((session.permissions ?? []).map((value) => value.split(";", 1)[0]))
  return record.module_key === "engineer"
    && record.profession === "engineer"
    && record.status === "active"
    && record.supports_web === true
    && Boolean(String(record.entry_path ?? "").trim())
    && permissions.has(required)
}
function roleModuleSessionURL(record: ConsoleRecord, session: SessionIndex) {
  const url = new URL(String(record.entry_path), window.location.origin)
  url.searchParams.set("workspaceId", session.workspaceId)
  url.searchParams.set("sessionId", session.sessionId)
  return url.toString()
}
function relativeTime(value: number) {
  const seconds = Math.round((value - Date.now()) / 1000)
  const formatter = new Intl.RelativeTimeFormat("zh-CN", { numeric: "auto" })
  if (Math.abs(seconds) < 60) return formatter.format(seconds, "second")
  const minutes = Math.round(seconds / 60)
  if (Math.abs(minutes) < 60) return formatter.format(minutes, "minute")
  const hours = Math.round(minutes / 60)
  if (Math.abs(hours) < 24) return formatter.format(hours, "hour")
  return formatter.format(Math.round(hours / 24), "day")
}
function sessionStatus(value: string) { return ({ active: "活跃", idle: "空闲", closed: "已关闭", failed: "失败" } as Record<string, string>)[value] ?? value }
function rawStatus(record: CatalogRecord) { return "workspaceStatus" in record ? record.workspaceStatus : "status" in record ? record.status : "active" }
function Loading() { return <SurfaceState tone="loading" title="正在读取 Code Control 权威事实" /> }
