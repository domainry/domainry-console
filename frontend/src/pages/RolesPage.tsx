import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from "react"
import { Check, KeyRound, Pencil, Plus, Search, ShieldCheck, Trash2, X } from "lucide-react"

import type { IdentitySession } from "@/auth-client"
import { AccessibleDialog } from "@/components/AccessibleDialog"
import { useConfirmation, useTextPrompt } from "@/components/ConfirmationDialog"
import { FailureNotice, SurfaceState } from "@/components/SurfaceState"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { projectClient, type RoleChangeImpact, type SourceRecord } from "@/project-client"

const scopes = ["all", "owner", "org", "org_child", "target_org"]

export function RolesPage({ session }: { session: IdentitySession }) {
  const confirm = useConfirmation()
  const requestText = useTextPrompt()
  const [roles, setRoles] = useState<SourceRecord[]>([])
  const [query, setQuery] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const [editing, setEditing] = useState<SourceRecord | null | undefined>(undefined)
  const [policyRole, setPolicyRole] = useState<SourceRecord | null>(null)
  const canCreate = has(session, "identity.roles.create")
  const canUpdate = has(session, "identity.roles.update")
  const canDelete = has(session, "identity.roles.delete")
  const canReadPolicy = has(session, "identity.permissions.list") && has(session, "identity.role_permissions.list") && has(session, "identity.role_field_permissions.list")

  const load = useCallback(() => {
    setLoading(true); setError(null)
    void projectClient.roles().then(setRoles).catch((cause) => setError(cause)).finally(() => setLoading(false))
  }, [])
  useEffect(load, [load])
  const visible = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase()
    return normalized ? roles.filter((role) => JSON.stringify(role).toLocaleLowerCase().includes(normalized)) : roles
  }, [query, roles])

  async function remove(role: SourceRecord) {
    const reason = await requestText({
      title: `停用角色“${roleLabel(role)}”`,
      description: "业务原因会随这次高风险变更写入 Identity 审计。",
      label: "业务原因",
      placeholder: "说明为什么需要停用该角色",
      confirmLabel: "继续核对影响",
    })
    if (reason === null) return
    if (!await confirm({
      title: "确认停用角色",
      description: "角色会被停用。现有授权影响应先在 Identity 治理详情中确认。",
      confirmLabel: "停用角色",
      tone: "danger",
    })) return
    try {
      await projectClient.identity.roles.remove(String(role.id), reason)
      setNotice("角色已停用"); load()
    } catch (cause) { setError(cause) }
  }

  return <div className="workspace-page">
    <header className="page-heading"><div><p className="page-eyebrow">Identity Authorization Authority</p><h1>角色权限</h1><p>角色定义、Capability、Data Scope 和字段权限由 Identity 版本化发布；Console 不保存第二套 RBAC。</p></div>{canCreate && <Button onClick={() => setEditing(null)}><Plus />新建角色</Button>}</header>
    <div className="owner-strip"><span><Check />权威数据源</span><code>domainry-identity</code><span className="owner-status">并发哈希 · 幂等发布</span></div>
    <div className="table-toolbar"><label className="search-control"><Search /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索角色、Key 或来源" /></label><span className="table-total">共 {visible.length} 条</span></div>
    {notice && <div className="notice success"><Check />{notice}<button aria-label="关闭" onClick={() => setNotice("")}><X /></button></div>}
    {error != null && <FailureNotice cause={error} action={load} actionLabel="重试" />}
    <div className="data-region" aria-busy={loading}>{loading ? <Loading /> : visible.length ? <table className="data-table"><thead><tr><th>角色</th><th>Key</th><th>作用域</th><th>受众</th><th>风险</th><th>来源</th><th>状态</th><th>操作</th></tr></thead><tbody>{visible.map((role) => {
      const definition = record(role.definition)
      return <tr key={String(role.id)}><td data-label="角色"><strong>{roleLabel(role)}</strong><small className="table-description">{String(role.description ?? definition.description ?? "—")}</small></td><td data-label="Key" className="mono">{String(role.key)}</td><td data-label="作用域">{scopeType(role.scope_type)}</td><td data-label="受众">{audience(definition.audience)}</td><td data-label="风险"><span className={`status-label status-${String(definition.risk_level ?? "normal")}`}>{risk(definition.risk_level)}</span></td><td data-label="来源" className="mono">{String(role.source_owner ?? "—")}</td><td data-label="状态"><span className={`status-label status-${String(role.status)}`}>{String(role.status) === "active" ? "启用" : "停用"}</span></td><td data-label="操作" className="row-actions">{canReadPolicy && <Button variant="outline" size="sm" onClick={() => setPolicyRole(role)}><ShieldCheck />权限</Button>}{canUpdate && <Button variant="ghost" size="icon" aria-label="编辑角色" onClick={() => setEditing(role)}><Pencil /></Button>}{canDelete && role.scope_type === "tenant" && role.status === "active" && <Button variant="ghost" size="icon" aria-label="停用角色" onClick={() => void remove(role)}><Trash2 /></Button>}</td></tr>
    })}</tbody></table> : <SurfaceState tone="empty" icon={<ShieldCheck />} title="还没有可管理的角色" description="创建租户角色后再授予精确 Capability 和 Data Scope。" />}</div>
    {editing !== undefined && <RoleEditor role={editing} onClose={() => setEditing(undefined)} onSave={async (input) => {
      if (editing) await projectClient.identity.roles.update(String(editing.id), input)
      else await projectClient.identity.roles.create({ key: input.key, name: input.name, description: input.description, permissions: [], audience: input.audience, assignment_mode: input.assignment_mode, risk_level: input.risk_level }, input.business_reason)
      setEditing(undefined); setNotice("角色定义已发布"); load()
    }} />}
    {policyRole && <RolePolicyDialog role={policyRole} session={session} onClose={() => setPolicyRole(null)} onPublished={() => { setNotice("角色权限已发布"); load() }} />}
  </div>
}

type RoleInput = { key: string; name: string; description: string; audience: string; assignment_mode: string; risk_level: string; business_reason: string }

function RoleEditor({ role, onClose, onSave }: { role: SourceRecord | null; onClose: () => void; onSave: (input: RoleInput) => Promise<void> }) {
  const definition = record(role?.definition)
  const [value, setValue] = useState<RoleInput>({
    key: String(role?.key ?? ""), name: String(definition.name ?? role?.label ?? ""), description: String(definition.description ?? role?.description ?? ""),
    audience: String(definition.audience ?? "user"), assignment_mode: String(definition.assignment_mode ?? "manual"), risk_level: String(definition.risk_level ?? "normal"), business_reason: "",
  })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function submit(event: FormEvent) {
    event.preventDefault(); setSubmitting(true); setError(null)
    try { await onSave(value) } catch (cause) { setError(cause) } finally { setSubmitting(false) }
  }
  return <Dialog title={role ? "编辑角色定义" : "新建租户角色"} onClose={onClose}><form onSubmit={submit}><div className="editor-fields"><label className="form-field"><span>角色 Key<em>必填</em></span><Input required disabled={Boolean(role)} value={value.key} onChange={(event) => setValue({ ...value, key: event.target.value })} /></label><label className="form-field"><span>角色名称<em>必填</em></span><Input required value={value.name} onChange={(event) => setValue({ ...value, name: event.target.value })} /></label><label className="form-field guard-rules"><span>描述</span><textarea value={value.description} onChange={(event) => setValue({ ...value, description: event.target.value })} /></label>{!role && <><label className="form-field"><span>受众</span><select value={value.audience} onChange={(event) => setValue({ ...value, audience: event.target.value })}><option value="user">用户</option><option value="service">服务主体</option><option value="business_profile">业务身份</option><option value="any">任意主体</option></select></label><label className="form-field"><span>分配方式</span><select value={value.assignment_mode} onChange={(event) => setValue({ ...value, assignment_mode: event.target.value })}><option value="manual">管理员分配</option><option value="request_only">申请后分配</option><option value="system_managed">系统管理</option></select></label><label className="form-field"><span>风险等级</span><select value={value.risk_level} onChange={(event) => setValue({ ...value, risk_level: event.target.value })}><option value="normal">普通</option><option value="elevated">较高</option><option value="privileged">特权</option></select></label></>}<label className="form-field"><span>业务原因<em>必填</em></span><Input required value={value.business_reason} onChange={(event) => setValue({ ...value, business_reason: event.target.value })} /></label>{error != null && <FailureNotice cause={error} compact />}</div><footer><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button type="submit" disabled={submitting}>{submitting ? "正在发布…" : "发布定义"}</Button></footer></form></Dialog>
}

function RolePolicyDialog({ role, session, onClose, onPublished }: { role: SourceRecord; session: IdentitySession; onClose: () => void; onPublished: () => void }) {
  const [catalog, setCatalog] = useState<SourceRecord[]>([])
  const [grants, setGrants] = useState<Record<string, string>>({})
  const [fields, setFields] = useState("[]")
  const [schemaHash, setSchemaHash] = useState("")
  const [query, setQuery] = useState("")
  const [reason, setReason] = useState("")
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [impact, setImpact] = useState<RoleChangeImpact | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const canPublishPermissions = has(session, "identity.role_permissions.publish")
  const canPublishFields = has(session, "identity.role_field_permissions.publish")
  const canPreviewImpact = has(session, "identity.roles.impact_preview")
  useEffect(() => {
    let active = true
    void Promise.all([projectClient.identity.roles.catalog(), projectClient.identity.roles.permissions(String(role.id)), projectClient.identity.roles.fieldPermissions(String(role.id))]).then(([nextCatalog, permissionState, fieldState]) => {
      if (!active) return
      const nextGrants: Record<string, string> = {}
      for (const item of permissionState.items) nextGrants[String(item.permission_key)] = String(item.data_scope || "all")
      setCatalog(nextCatalog); setGrants(nextGrants); setFields(JSON.stringify(fieldState.items, null, 2)); setSchemaHash(permissionState.schemaHash)
    }).catch((cause) => active && setError(cause)).finally(() => active && setLoading(false))
    return () => { active = false }
  }, [role.id])
  const visible = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase()
    return catalog.filter((item) => !normalized || JSON.stringify(item).toLocaleLowerCase().includes(normalized))
  }, [catalog, query])

  function fieldPermissionDraft() {
    let parsed: unknown
    try { parsed = JSON.parse(fields) } catch { throw new Error("字段权限必须是合法 JSON") }
    if (!Array.isArray(parsed) || parsed.some((item) => !item || typeof item !== "object" || Array.isArray(item))) throw new Error("字段权限必须是对象数组")
    return parsed as SourceRecord[]
  }

  function roleDraft() {
    const definition = record(role.definition)
    return {
      ...definition,
      key: String(role.key ?? definition.key ?? ""),
      name: String(definition.name ?? role.label ?? role.key ?? ""),
      description: String(definition.description ?? role.description ?? ""),
      permissions: Object.entries(grants).sort(([left], [right]) => left.localeCompare(right)).map(([permission_key, data_scope]) => ({ permission_key, data_scope })),
      field_permissions: fieldPermissionDraft(),
    }
  }

  async function previewImpact() {
    setPreviewing(true); setError(null)
    try { setImpact(await projectClient.identity.roles.impactPreview(String(role.id), roleDraft())) }
    catch (cause) { setError(cause) }
    finally { setPreviewing(false) }
  }

  async function publishPermissions() {
    if (!reason.trim()) { setError("发布权限必须填写业务原因"); return }
    setSubmitting(true); setError(null)
    try {
      const permissions = Object.entries(grants).sort(([left], [right]) => left.localeCompare(right)).map(([permission_key, data_scope]) => ({ permission_key, data_scope }))
      const result = await projectClient.identity.roles.publishPermissions(String(role.id), permissions, reason.trim(), schemaHash)
      setSchemaHash(result.schemaHash); setReason(""); setImpact(null); onPublished()
    } catch (cause) { setError(cause) } finally { setSubmitting(false) }
  }

  async function publishFields() {
    if (!reason.trim()) { setError("发布字段权限必须填写业务原因"); return }
    let parsed: SourceRecord[]
    try { parsed = fieldPermissionDraft() } catch (cause) { setError(cause); return }
    setSubmitting(true); setError(null)
    try {
      const result = await projectClient.identity.roles.publishFieldPermissions(String(role.id), parsed, reason.trim(), schemaHash)
      setSchemaHash(result.schemaHash); setFields(JSON.stringify(result.items, null, 2)); setReason(""); setImpact(null); onPublished()
    } catch (cause) { setError(cause) } finally { setSubmitting(false) }
  }

  return <Dialog title={`${roleLabel(role)} · Capability`} onClose={onClose} wide><div className="role-policy-meta"><span><KeyRound />Schema Hash</span><code>{schemaHash || "读取中"}</code></div><label className="search-control role-permission-search"><Search /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索 Capability、操作或 Permission Key" /></label>{loading ? <Loading /> : <div className="role-policy-layout"><section><div className="section-heading"><div><h3>功能权限与 Data Scope</h3><p>每个操作独立授权；取消勾选即从下一版角色策略移除。</p></div></div><div className="permission-list">{visible.map((permission) => {
    const key = String(permission.permission_key ?? permission.key)
    const action = Array.isArray(permission.action_usages) ? record(permission.action_usages[0]) : {}
    const checked = Object.hasOwn(grants, key)
    return <div className={`permission-row ${checked ? "is-selected" : ""}`} key={key}><label><input type="checkbox" checked={checked} onChange={(event) => { setImpact(null); setGrants((current) => { const next = { ...current }; if (event.target.checked) next[key] = "all"; else delete next[key]; return next }) }} /><span><strong>{String(action.capability_label ?? permission.resource_label ?? permission.label ?? key)}</strong><small>{String(action.operation_label ?? permission.action_label ?? permission.description ?? key)}</small><code>{key}</code></span></label><select aria-label={`${key} Data Scope`} disabled={!checked} value={grants[key] ?? "all"} onChange={(event) => { setImpact(null); setGrants({ ...grants, [key]: event.target.value }) }}>{scopes.map((scope) => <option key={scope} value={scope}>{scopeLabel(scope)}</option>)}</select></div>
  })}</div>{canPublishPermissions && <Button disabled={submitting || !schemaHash} onClick={() => void publishPermissions()}>发布 Capability</Button>}</section><section><div className="section-heading"><div><h3>字段权限</h3><p>直接发布 Identity 的 typed field policy；不支持的字段会由 Source Owner 拒绝。</p></div></div><label className="form-field guard-rules"><span>Field Permission JSON</span><textarea value={fields} onChange={(event) => { setImpact(null); setFields(event.target.value) }} /></label>{canPublishFields && <Button variant="outline" disabled={submitting || !schemaHash} onClick={() => void publishFields()}>发布字段权限</Button>}</section></div>}{canPreviewImpact && <section className="role-impact-preview"><header><div><strong>策略变更影响</strong><span>由 Identity 按当前角色分配、Object Schema 与 Action 风险实时计算，不在浏览器估算。</span></div><Button type="button" variant="outline" disabled={loading || previewing} onClick={() => void previewImpact()}><ShieldCheck />{previewing ? "正在预览…" : impact ? "重新预览" : "预览影响"}</Button></header>{impact && <div className="role-impact-grid"><div><span>受影响用户</span><strong>{impact.affected_user_count}</strong><small>{impact.profile_types.join(" · ") || "没有有效分配"}</small></div><ImpactList title="新增 Permission" values={impact.added_permissions} /><ImpactList title="移除 Permission" values={impact.removed_permissions} /><ImpactList title="高风险 Capability" values={impact.high_risk_capabilities} danger /><ImpactList title="敏感字段" values={impact.sensitive_fields} danger /></div>}</section>}<label className="form-field role-policy-reason"><span>本次发布业务原因<em>必填</em></span><Input value={reason} onChange={(event) => setReason(event.target.value)} /></label>{error != null && <FailureNotice cause={error} compact />}<footer><Button variant="outline" onClick={onClose}>关闭</Button></footer></Dialog>
}

function ImpactList({ title, values, danger = false }: { title: string; values: string[]; danger?: boolean }) {
  return <div className={danger && values.length ? "is-danger" : ""}><span>{title}</span><strong>{values.length}</strong><small title={values.join(" · ")}>{values.length ? values.slice(0, 3).join(" · ") : "无变化"}</small></div>
}

function Dialog({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  return <AccessibleDialog ariaLabel={title} className={`editor-dialog ${wide ? "role-policy-dialog" : ""}`} onClose={onClose}><header><div><p className="page-eyebrow">domainry-identity</p><h2>{title}</h2></div><Button variant="ghost" size="icon" aria-label="关闭对话框" onClick={onClose}><X /></Button></header>{children}</AccessibleDialog>
}

function Loading() { return <SurfaceState tone="loading" title="正在读取角色与权限" /> }
function has(session: IdentitySession, permission: string) { return (session.permissions ?? []).some((value) => value.split(";", 1)[0] === permission) }
function record(value: unknown): SourceRecord { return value && typeof value === "object" && !Array.isArray(value) ? value as SourceRecord : {} }
function roleLabel(role: SourceRecord) { const definition = record(role.definition); return String(role.label ?? definition.name ?? role.key ?? role.id) }
function scopeType(value: unknown) { return ({ global: "全局", tenant: "企业" } as Record<string, string>)[String(value)] ?? String(value ?? "—") }
function audience(value: unknown) { return ({ user: "用户", service: "服务主体", business_profile: "业务身份", any: "任意主体" } as Record<string, string>)[String(value)] ?? String(value ?? "—") }
function risk(value: unknown) { return ({ normal: "普通", elevated: "较高", privileged: "特权" } as Record<string, string>)[String(value)] ?? String(value ?? "普通") }
function scopeLabel(value: string) { return ({ all: "全部数据", owner: "本人所有", org: "当前组织", org_child: "当前组织及下级", target_org: "目标组织" } as Record<string, string>)[value] ?? value }
