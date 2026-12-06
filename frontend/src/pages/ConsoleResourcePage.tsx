import { FormEvent, useCallback, useEffect, useMemo, useState } from "react"
import { AlertCircle, Check, ChevronLeft, ChevronRight, Pencil, Plus, Search, Trash2, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { AccessibleDialog } from "@/components/AccessibleDialog"
import { useConfirmation } from "@/components/ConfirmationDialog"
import { describeSurfaceFailure, FailureNotice, SurfaceState, type SurfaceFailure } from "@/components/SurfaceState"
import { Input } from "@/components/ui/input"
import {
  projectClient,
  resourceClient,
  type Page,
  type ConsoleRecord,
} from "@/project-client"

type Field = {
  key: string
  label: string
  type?: "text" | "textarea" | "number" | "boolean" | "select"
  required?: boolean
  options?: Array<{ value: string; label: string }>
  defaultValue?: unknown
  mono?: boolean
  immutable?: boolean
  adminOnly?: boolean
}

type Column = {
  key: string
  label: string
  mono?: boolean
  format?: (value: unknown, record: ConsoleRecord) => string
}

type Client = ReturnType<typeof resourceClient>

type Descriptor = {
  eyebrow: string
  title: string
  description: string
  noun: string
  sourceOwner: string
  client: Client
  fields: Field[]
  columns: Column[]
  allowCreate?: boolean
  allowDelete?: boolean
}

const yesNo = (value: unknown) => value === true ? "是" : "否"
const statusLabels: Record<string, string> = {
  active: "启用",
  disabled: "停用",
  trusted: "可信",
  registered: "已登记",
  restricted: "受限",
  revoked: "已撤销",
}
const statusText = (value: unknown) => statusLabels[String(value)] ?? String(value ?? "—")

export const resourceDescriptors: Record<string, Descriptor> = {
  devices: {
    eyebrow: "设备与可信身份",
    title: "设备管理",
    description: "登记 Desktop、Mobile 与 Web 安装，维护所有者和可信级别。撤销后的设备不能继续取得高风险审批资格。",
    noun: "设备",
    sourceOwner: "domainry-console",
    client: projectClient.devices,
    allowCreate: false,
    allowDelete: false,
    fields: [
      { key: "display_name", label: "设备名称", required: true },
      { key: "platform", label: "客户端类型", type: "select", required: true, immutable: true, options: [{ value: "desktop", label: "Desktop" }, { value: "mobile", label: "Mobile" }, { value: "web", label: "Web" }] },
      { key: "installation_id", label: "安装 ID", required: true, mono: true, immutable: true },
      { key: "key_fingerprint", label: "公钥指纹", required: true, mono: true, immutable: true },
      { key: "public_key", label: "设备公钥", type: "textarea", mono: true, immutable: true },
      { key: "trust_level", label: "可信级别", type: "select", adminOnly: true, defaultValue: "registered", options: [{ value: "registered", label: "已登记" }, { value: "trusted", label: "可信" }, { value: "restricted", label: "受限" }, { value: "revoked", label: "已撤销" }] },
    ],
    columns: [
      { key: "display_name", label: "设备" }, { key: "platform", label: "类型" },
      { key: "trust_level", label: "可信状态", format: statusText },
      { key: "key_fingerprint", label: "公钥指纹", mono: true },
      { key: "owner_user_name", label: "所有者" }, { key: "updated_at", label: "更新时间", format: formatDate },
    ],
  },
  "role-modules": {
    eyebrow: "多职业客户端",
    title: "职业模块",
    description: "发布工程师、客服、销售和管理者模块。客户端只加载当前用户有 Capability 的有效 Release。",
    noun: "职业模块 Release",
    sourceOwner: "domainry-console",
    client: projectClient.roleModules,
    fields: [
      { key: "module_key", label: "模块 Key", required: true, mono: true }, { key: "name", label: "名称", required: true },
      { key: "description", label: "说明", type: "textarea" },
      { key: "profession", label: "职业角色", type: "select", required: true, options: [{ value: "engineer", label: "工程师" }, { value: "support", label: "客服" }, { value: "sales", label: "销售" }, { value: "executive", label: "管理者" }] },
      { key: "release_channel", label: "发布通道", type: "select", defaultValue: "stable", options: [{ value: "stable", label: "Stable" }, { value: "beta", label: "Beta" }] },
      { key: "module_version", label: "版本", required: true, mono: true },
      { key: "required_permission_key", label: "所需 Capability", required: true, mono: true },
      { key: "entry_path", label: "入口路径", required: true, mono: true },
      { key: "integrity_sha256", label: "完整性 SHA-256", mono: true },
      { key: "status", label: "状态", type: "select", defaultValue: "active", options: [{ value: "active", label: "启用" }, { value: "disabled", label: "停用" }] },
      { key: "supports_desktop", label: "支持 Desktop", type: "boolean", defaultValue: true },
      { key: "supports_web", label: "支持 Web", type: "boolean", defaultValue: true },
      { key: "supports_mobile", label: "支持 Mobile", type: "boolean", defaultValue: true },
    ],
    columns: [
      { key: "name", label: "模块" }, { key: "profession", label: "职业" }, { key: "module_version", label: "版本", mono: true },
      { key: "release_channel", label: "通道" }, { key: "status", label: "状态", format: statusText }, { key: "updated_at", label: "更新时间", format: formatDate },
    ],
  },
  "client-policies": {
    eyebrow: "客户端治理",
    title: "客户端策略",
    description: "统一限制客户端表面、Runtime 连接位置、更新通道和高风险审批的设备可信要求。",
    noun: "客户端策略",
    sourceOwner: "domainry-console",
    client: projectClient.clientPolicies,
    fields: [
      { key: "policy_key", label: "策略 Key", required: true, mono: true }, { key: "name", label: "名称", required: true },
      { key: "client_surface", label: "客户端范围", type: "select", defaultValue: "all", options: [{ value: "all", label: "全部" }, { value: "desktop", label: "Desktop" }, { value: "mobile", label: "Mobile" }, { value: "web", label: "Web" }] },
      { key: "allow_local_runtime", label: "允许本地 Runtime", type: "boolean", defaultValue: true },
      { key: "allow_cloud_runtime", label: "允许云端 Runtime", type: "boolean", defaultValue: true },
      { key: "allow_enterprise_runtime", label: "允许企业 Runtime", type: "boolean", defaultValue: true },
      { key: "require_trusted_device_for_high_risk", label: "高风险操作必须可信设备", type: "boolean", defaultValue: true },
      { key: "session_idle_minutes", label: "会话空闲时间（分钟）", type: "number", defaultValue: 480 },
      { key: "update_channel", label: "更新通道", type: "select", defaultValue: "stable", options: [{ value: "stable", label: "Stable" }, { value: "beta", label: "Beta" }] },
    ],
    columns: [
      { key: "name", label: "策略" }, { key: "client_surface", label: "客户端范围" },
      { key: "allow_local_runtime", label: "本地", format: yesNo }, { key: "allow_cloud_runtime", label: "云端", format: yesNo },
      { key: "require_trusted_device_for_high_risk", label: "可信审批", format: yesNo }, { key: "updated_at", label: "更新时间", format: formatDate },
    ],
  },
  "enterprise-settings": {
    eyebrow: "企业控制面",
    title: "企业设置",
    description: "维护 Console 自有的企业展示、默认语言、时区与客户端入口策略；身份和组织事实仍由 Identity 拥有。",
    noun: "企业设置",
    sourceOwner: "domainry-console",
    client: projectClient.enterpriseSettings,
    fields: [
      { key: "setting_key", label: "设置 Key", required: true, mono: true, defaultValue: "default" },
      { key: "enterprise_name", label: "企业名称", required: true },
      { key: "default_locale", label: "默认语言", type: "select", defaultValue: "zh-CN", options: [{ value: "zh-CN", label: "简体中文" }, { value: "en", label: "English" }] },
      { key: "time_zone", label: "时区", defaultValue: "Asia/Shanghai" },
      { key: "default_role_module", label: "默认职业模块", mono: true },
      { key: "status", label: "状态", type: "select", defaultValue: "active", options: [{ value: "active", label: "启用" }, { value: "disabled", label: "停用" }] },
    ],
    columns: [
      { key: "enterprise_name", label: "企业" }, { key: "default_locale", label: "默认语言" }, { key: "time_zone", label: "时区" },
      { key: "default_role_module", label: "默认模块", mono: true }, { key: "status", label: "状态", format: statusText }, { key: "updated_at", label: "更新时间", format: formatDate },
    ],
  },
  "asset-bindings": {
    eyebrow: "跨模块资产目录",
    title: "资产绑定",
    description: "只保存 source-owned 资产与组织、角色、项目或 Environment 的绑定关系，不复制资产本体和执行状态。",
    noun: "资产绑定",
    sourceOwner: "domainry-console",
    client: projectClient.assetBindings,
    fields: [
      { key: "binding_key", label: "绑定 Key", required: true, mono: true },
      { key: "asset_type", label: "资产类型", type: "select", required: true, options: ["repository", "knowledge", "skill", "plugin", "mcp_server", "secret", "model", "integration", "automation", "environment_blueprint"].map((value) => ({ value, label: value })) },
      { key: "source_owner", label: "Source Owner", required: true, mono: true }, { key: "resource_id", label: "资源 ID", required: true, mono: true },
      { key: "organization_id", label: "组织 ID", mono: true }, { key: "role_key", label: "角色 Key", mono: true },
      { key: "project_key", label: "项目 Key", mono: true }, { key: "environment_id", label: "Environment ID", mono: true },
      { key: "status", label: "状态", type: "select", defaultValue: "active", options: [{ value: "active", label: "启用" }, { value: "disabled", label: "停用" }] },
    ],
    columns: [
      { key: "asset_type", label: "类型" }, { key: "source_owner", label: "Source Owner", mono: true }, { key: "resource_id", label: "资源 ID", mono: true },
      { key: "organization_id", label: "组织", mono: true }, { key: "role_key", label: "角色", mono: true }, { key: "status", label: "状态", format: statusText },
    ],
  },
  "code-message-bindings": {
    eyebrow: "编码消息最小权限",
    title: "服务投递授权",
    description: "只允许指定 Identity 服务账号以固定来源向一个 Workspace 投递消息。未命中启用绑定的 Agent、Automation 或 Integration 请求会被拒绝。",
    noun: "服务投递授权",
    sourceOwner: "domainry-console",
    client: projectClient.codeMessageBindings,
    fields: [
      { key: "service_subject_id", label: "服务主体 ID", required: true, mono: true, immutable: true },
      { key: "source", label: "消息来源", type: "select", required: true, immutable: true, options: [{ value: "agent", label: "Agent" }, { value: "automation", label: "Automation" }, { value: "integration", label: "Integration" }] },
      { key: "workspace_id", label: "Workspace ID", required: true, mono: true, immutable: true },
      { key: "status", label: "状态", type: "select", defaultValue: "active", options: [{ value: "active", label: "启用" }, { value: "disabled", label: "停用" }] },
    ],
    columns: [
      { key: "service_subject_id", label: "服务主体", mono: true }, { key: "source", label: "来源" },
      { key: "workspace_id", label: "Workspace", mono: true }, { key: "status", label: "状态", format: statusText },
      { key: "updated_at", label: "更新时间", format: formatDate },
    ],
  },
}

export function ConsoleResourcePage({ resourceKey, canWrite, canAdminister = false }: { resourceKey: string; canWrite: boolean; canAdminister?: boolean }) {
  const confirm = useConfirmation()
  const descriptor = resourceDescriptors[resourceKey]
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState("")
  const [query, setQuery] = useState("")
  const [result, setResult] = useState<Page<ConsoleRecord> | null>(null)
  const [loading, setLoading] = useState(true)
  const [failure, setFailure] = useState<SurfaceFailure | null>(null)
  const [notice, setNotice] = useState("")
  const [editing, setEditing] = useState<ConsoleRecord | null | undefined>(undefined)

  const load = useCallback(() => {
    setLoading(true)
    setFailure(null)
    void descriptor.client.list(page, 20, query)
      .then(setResult)
      .catch((cause) => setFailure(describeSurfaceFailure(cause, "无法读取数据")))
      .finally(() => setLoading(false))
  }, [descriptor, page, query])

  useEffect(load, [load])

  if (!descriptor) return null

  function submitSearch(event: FormEvent) {
    event.preventDefault()
    setPage(1)
    setQuery(search.trim())
  }

  async function remove(record: ConsoleRecord) {
    const name = String(record.name ?? record.display_name ?? record.binding_key ?? record.id)
    if (!await confirm({ title: `删除${descriptor.noun}`, description: `“${name}”将被删除，此操作会写入审计记录。`, confirmLabel: "确认删除", tone: "danger" })) return
    setFailure(null)
    try {
      await descriptor.client.remove(record)
      setNotice(`${descriptor.noun}已删除`)
      load()
    } catch (cause) {
      setFailure(describeSurfaceFailure(cause, "删除失败"))
    }
  }

  return (
    <div className="workspace-page">
      <header className="page-heading">
        <div>
          <p className="page-eyebrow">{descriptor.eyebrow}</p>
          <h1>{descriptor.title}</h1>
          <p>{descriptor.description}</p>
        </div>
        {canWrite && descriptor.allowCreate !== false && <Button onClick={() => setEditing(null)}><Plus />新建{descriptor.noun}</Button>}
      </header>

      <div className="owner-strip">
        <span><Check aria-hidden="true" />权威数据源</span>
        <code>{descriptor.sourceOwner}</code>
        <span className="owner-status">已连接</span>
      </div>

      <form className="table-toolbar" onSubmit={submitSearch}>
        <label className="search-control">
          <Search aria-hidden="true" />
          <span className="sr-only">搜索{descriptor.title}</span>
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`搜索${descriptor.noun}`} />
        </label>
        <Button type="submit" variant="outline">搜索</Button>
        <span className="table-total">{result ? `共 ${result.total} 条` : "正在读取"}</span>
      </form>

      {notice && <div className="notice success" role="status"><Check />{notice}<button aria-label="关闭成功提示" onClick={() => setNotice("")}><X /></button></div>}
      {failure && result && <div className={`notice ${failure.tone === "conflict" ? "warning" : "danger"}`} role="alert"><AlertCircle /><span><strong>{failure.title}</strong> · {failure.description}</span><Button variant="outline" size="sm" onClick={load}>重试</Button></div>}

      <div className="data-region" aria-busy={loading}>
        {loading ? <SurfaceState tone="loading" title={`正在读取${descriptor.title}`} description={`数据来自 ${descriptor.sourceOwner}`} /> : failure && !result ? <SurfaceState tone={failure.tone} title={failure.title} description={failure.description} action={load} actionLabel="重试" /> : result?.items.length ? (
          <table className="data-table">
            <thead><tr>{descriptor.columns.map((column) => <th key={column.key}>{column.label}</th>)}{canWrite && <th className="actions-column">操作</th>}</tr></thead>
            <tbody>{result.items.map((record) => (
              <tr key={record.id}>
                {descriptor.columns.map((column) => {
                  const text = column.format ? column.format(record[column.key], record) : String(record[column.key] ?? "—")
                  const status = column.key === "status" || column.key === "trust_level"
                  return <td key={column.key} data-label={column.label} className={column.mono ? "mono" : ""}>{status ? <span className={`status-label status-${String(record[column.key])}`}>{text}</span> : text}</td>
                })}
                {canWrite && <td data-label="操作" className="row-actions"><Button variant="ghost" size="icon" aria-label={`编辑${descriptor.noun}`} onClick={() => setEditing(record)}><Pencil /></Button>{descriptor.allowDelete !== false && <Button variant="ghost" size="icon" aria-label={`删除${descriptor.noun}`} onClick={() => void remove(record)}><Trash2 /></Button>}</td>}
              </tr>
            ))}</tbody>
          </table>
        ) : (
          <SurfaceState tone="empty" title={`还没有${descriptor.noun}`} description={descriptor.allowCreate === false ? "请先在对应客户端完成设备密钥生成与自注册。" : "创建后会显示在这里，所有变更都通过服务端权限与审计边界。"} action={canWrite && descriptor.allowCreate !== false ? () => setEditing(null) : undefined} actionLabel="创建第一条" />
        )}
      </div>

      {result && result.total > result.page_size && (
        <nav className="pagination" aria-label="分页">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}><ChevronLeft />上一页</Button>
          <span>第 {page} 页</span>
          <Button variant="outline" size="sm" disabled={!result.has_next} onClick={() => setPage((value) => value + 1)}>下一页<ChevronRight /></Button>
        </nav>
      )}

      {editing !== undefined && (
        <ResourceEditor descriptor={descriptor} record={editing} canAdminister={canAdminister} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); setNotice(`${descriptor.noun}已保存`); load() }} />
      )}
    </div>
  )
}

function ResourceEditor({ descriptor, record, canAdminister, onClose, onSaved }: { descriptor: Descriptor; record: ConsoleRecord | null; canAdminister: boolean; onClose: () => void; onSaved: () => void }) {
  const fields = useMemo(() => descriptor.fields.filter((field) => !field.adminOnly || canAdminister), [canAdminister, descriptor])
  const initial = useMemo(() => Object.fromEntries(fields.map((field) => [field.key, record?.[field.key] ?? field.defaultValue ?? (field.type === "boolean" ? false : field.type === "select" ? field.options?.[0]?.value ?? "" : "")])), [fields, record])
  const [value, setValue] = useState<Record<string, unknown>>(initial)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      if (record) {
        const input = Object.fromEntries(fields.filter((field) => !field.immutable).map((field) => [field.key, value[field.key]]))
        await descriptor.client.update(record, input)
      }
      else await descriptor.client.create(value)
      onSaved()
    } catch (cause) {
      setError(cause)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AccessibleDialog ariaLabel={`${record ? "编辑" : "新建"}${descriptor.noun}`} onClose={onClose}>
        <header><div><p className="page-eyebrow">{record ? "编辑" : "新建"}</p><h2 id="editor-title">{descriptor.noun}</h2></div><Button variant="ghost" size="icon" aria-label="关闭" onClick={onClose}><X /></Button></header>
        <form onSubmit={submit}>
          <div className="editor-fields">
            {fields.map((field) => <EditorField key={field.key} field={field} value={value[field.key]} disabled={record != null && field.immutable === true} onChange={(next) => setValue((current) => ({ ...current, [field.key]: next }))} />)}
          </div>
          {error != null && <FailureNotice cause={error} compact />}
          <footer><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button type="submit" disabled={submitting}>{submitting ? "正在保存…" : "保存"}</Button></footer>
        </form>
    </AccessibleDialog>
  )
}

function EditorField({ field, value, disabled = false, onChange }: { field: Field; value: unknown; disabled?: boolean; onChange: (value: unknown) => void }) {
  if (field.type === "boolean") return <label className="checkbox-field"><input type="checkbox" checked={value === true} disabled={disabled} onChange={(event) => onChange(event.target.checked)} /><span><strong>{field.label}</strong><small>关闭后策略将明确记录为不允许。</small></span></label>
  return <label className="form-field"><span>{field.label}{field.required && <em>必填</em>}</span>{field.type === "select" ? <select value={String(value ?? "")} required={field.required} disabled={disabled} onChange={(event) => onChange(event.target.value)}>{!field.required && <option value="">未设置</option>}{field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select> : field.type === "textarea" ? <textarea className={field.mono ? "mono" : ""} value={String(value ?? "")} required={field.required} disabled={disabled} onChange={(event) => onChange(event.target.value)} /> : <Input className={field.mono ? "mono" : ""} type={field.type === "number" ? "number" : "text"} value={String(value ?? "")} required={field.required} disabled={disabled} onChange={(event) => onChange(field.type === "number" ? (event.target.value === "" ? "" : Number(event.target.value)) : event.target.value)} />}</label>
}

function formatDate(value: unknown) {
  if (!value) return "—"
  const date = new Date(String(value))
  return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" }).format(date)
}
