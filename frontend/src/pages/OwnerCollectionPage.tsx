import { FormEvent, useCallback, useEffect, useMemo, useState } from "react"
import { CheckCircle2, Search } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { projectClient, type CursorPage, type SourceRecord } from "@/project-client"
import { NotificationPushPanel } from "@/components/NotificationPushPanel"
import { describeSurfaceFailure, FailureNotice, SurfaceState, type SurfaceFailure } from "@/components/SurfaceState"

type Column = {
  key: string
  label: string
  mono?: boolean
  format?: (value: unknown, row: SourceRecord) => string
}

type Descriptor = {
  eyebrow: string
  title: string
  description: string
  sourceOwner: string
  columns: Column[]
  load: (query: string) => Promise<SourceRecord[] | CursorPage<SourceRecord>>
  filter?: (row: SourceRecord) => boolean
}

const formatDate = (value: unknown) => {
  if (!value) return "—"
  const date = new Date(String(value))
  return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" }).format(date)
}

const sourceDescriptors: Record<string, Descriptor> = {
  organizations: {
    eyebrow: "组织与权限",
    title: "组织管理",
    description: "组织树和范围策略直接来自 Identity；Console 不保存第二份组织表。",
    sourceOwner: "domainry-identity",
    load: () => projectClient.organizations(),
    columns: [
      { key: "name", label: "组织" }, { key: "code", label: "代码", mono: true },
      { key: "node_type", label: "类型" }, { key: "path", label: "层级路径", mono: true }, { key: "status", label: "状态" },
    ],
  },
  members: {
    eyebrow: "组织与权限",
    title: "用户管理",
    description: "账号、归属组织和状态由 Identity 按当前用户的 Data Scope 返回。",
    sourceOwner: "domainry-identity",
    load: () => projectClient.members(),
    filter: (row) => String(row.account_type) !== "service" && String(row.account_type) !== "automation",
    columns: [
      { key: "name", label: "用户" }, { key: "email", label: "邮箱" }, { key: "worker_type", label: "人员类型" },
      { key: "org_id", label: "组织", mono: true }, { key: "status", label: "状态" }, { key: "updated_at", label: "更新时间", format: formatDate },
    ],
  },
  "service-users": {
    eyebrow: "组织与权限",
    title: "服务账号",
    description: "服务账号和自动化账号仍属于 Identity，Console 只呈现已授权的管理视图。",
    sourceOwner: "domainry-identity",
    load: () => projectClient.members(),
    filter: (row) => String(row.account_type) === "service" || String(row.account_type) === "automation",
    columns: [
      { key: "name", label: "账号" }, { key: "email", label: "登录标识" }, { key: "account_type", label: "账号类型" },
      { key: "org_id", label: "组织", mono: true }, { key: "status", label: "状态" }, { key: "updated_at", label: "更新时间", format: formatDate },
    ],
  },
  roles: {
    eyebrow: "组织与权限",
    title: "角色权限",
    description: "角色定义、Capability 和 Data Scope 归 Identity；前端菜单只做展示收敛，后端仍逐请求鉴权。",
    sourceOwner: "domainry-identity",
    load: () => projectClient.roles(),
    columns: [
      { key: "label", label: "角色" }, { key: "key", label: "Key", mono: true }, { key: "scope_type", label: "作用域" },
      { key: "source_owner", label: "定义来源", mono: true }, { key: "status", label: "状态" },
    ],
  },
  notifications: {
    eyebrow: "资源与消费",
    title: "通知中心",
    description: "当前用户收件箱直接读取 Notification，不在 Console 缓存消息正文。",
    sourceOwner: "domainry-notification",
    load: projectClient.notifications,
    columns: [
      { key: "title", label: "通知" }, { key: "source", label: "来源" }, { key: "category", label: "类别" },
      { key: "severity", label: "级别" }, { key: "action_state", label: "处理状态" }, { key: "last_occurred_at", label: "发生时间", format: formatDate },
    ],
  },
  audit: {
    eyebrow: "安全与治理",
    title: "审计日志",
    description: "不可变治理事件直接来自 Audit；Console 不跨库读取或复制审计表。",
    sourceOwner: "domainry-audit",
    load: projectClient.audit,
    columns: [
      { key: "event", label: "事件" }, { key: "actor_id", label: "操作者", mono: true }, { key: "object_key", label: "对象" },
      { key: "record_id", label: "记录", mono: true }, { key: "result", label: "结果" }, { key: "created_at", label: "时间", format: formatDate },
    ],
  },
}

export function OwnerCollectionPage({ pageKey, permissions = [] }: { pageKey: string; permissions?: string[] }) {
  const descriptor = sourceDescriptors[pageKey]
  const [rows, setRows] = useState<SourceRecord[]>([])
  const [search, setSearch] = useState("")
  const [query, setQuery] = useState("")
  const [loading, setLoading] = useState(true)
  const [failure, setFailure] = useState<SurfaceFailure | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    setFailure(null)
    void descriptor.load(query)
      .then((value) => setRows(Array.isArray(value) ? value : value.items ?? []))
      .catch((cause) => setFailure(describeSurfaceFailure(cause, "无法读取权威数据源")))
      .finally(() => setLoading(false))
  }, [descriptor, query])

  useEffect(load, [load])

  const visibleRows = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase()
    return rows
      .filter((row) => descriptor.filter?.(row) ?? true)
      .filter((row) => !normalized || Object.values(row).some((value) => String(value ?? "").toLocaleLowerCase().includes(normalized)))
  }, [descriptor, query, rows])

  function submitSearch(event: FormEvent) {
    event.preventDefault()
    setQuery(search.trim())
  }

  return (
    <div className="workspace-page">
      <header className="page-heading"><div><p className="page-eyebrow">{descriptor.eyebrow}</p><h1>{descriptor.title}</h1><p>{descriptor.description}</p></div></header>
      <div className="owner-strip"><span><CheckCircle2 />权威数据源</span><code>{descriptor.sourceOwner}</code><span className="owner-status">直连读取</span></div>
      {pageKey === "notifications" && <NotificationPushPanel permissions={permissions} />}
      <form className="table-toolbar" onSubmit={submitSearch}>
        <label className="search-control"><Search /><span className="sr-only">搜索{descriptor.title}</span><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`搜索${descriptor.title}`} /></label>
        <Button type="submit" variant="outline">搜索</Button><span className="table-total">共 {visibleRows.length} 条</span>
      </form>
      <div className="data-region" aria-busy={loading}>
        {loading ? <SurfaceState tone="loading" title={`正在读取${descriptor.title}`} description={`数据来自 ${descriptor.sourceOwner}`} /> : failure ? <SurfaceState tone={failure.tone} title={failure.title} description={failure.description} action={load} actionLabel="重试" /> : visibleRows.length ? (
          <table className="data-table"><thead><tr>{descriptor.columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead><tbody>{visibleRows.map((row, index) => (
            <tr key={String(row.id ?? row.user_id ?? row.role_id ?? row.organization_unit_id ?? row.item_id ?? row.audit_event_id ?? index)}>{descriptor.columns.map((column) => <td key={column.key} data-label={column.label} className={column.mono ? "mono" : ""}>{column.format ? column.format(row[column.key], row) : String(row[column.key] ?? "—")}</td>)}</tr>
          ))}</tbody></table>
        ) : <SurfaceState tone="empty" title="没有符合条件的数据" description={`数据仍由 ${descriptor.sourceOwner} 持有；调整搜索条件后重试。`} />}
      </div>
    </div>
  )
}

export function sourcePageExists(pageKey: string) {
  return pageKey in sourceDescriptors
}
