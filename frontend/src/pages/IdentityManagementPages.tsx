import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from "react"
import { Check, KeyRound, Plus, Search, ShieldCheck, UserCog, UserRound, X } from "lucide-react"

import type { IdentitySession } from "@/auth-client"
import { AccessibleDialog } from "@/components/AccessibleDialog"
import { useConfirmation } from "@/components/ConfirmationDialog"
import { FailureNotice, SurfaceState } from "@/components/SurfaceState"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { projectClient, type SourceRecord } from "@/project-client"

export function ServiceAccountsPage({ session }: { session: IdentitySession }) {
  const confirm = useConfirmation()
  const [items, setItems] = useState<SourceRecord[]>([])
  const [query, setQuery] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const [initialPassword, setInitialPassword] = useState("")
  const [creating, setCreating] = useState(false)
  const [roles, setRoles] = useState<{ member: SourceRecord; assignments: SourceRecord[]; assignable: SourceRecord[]; effective: SourceRecord } | null>(null)
  const [credentialAccount, setCredentialAccount] = useState<SourceRecord | null>(null)
  const canCreate = has(session, "identity.users.create")
  const canDisable = has(session, "identity.users.disable") || has(session, "identity.users.enable")
  const canListRoles = has(session, "identity.user_role_assignments.list") && has(session, "identity.user_role_assignments.assignable_roles") && has(session, "identity.users.effective_access")
  const canAssignRole = has(session, "identity.user_role_assignments.assign")
  const canRevokeRole = has(session, "identity.user_role_assignments.revoke")
  const canListCredentials = has(session, "identity.service_credentials.list")
  const canCreateCredential = has(session, "identity.service_credentials.create")
  const canRotateCredential = has(session, "identity.service_credentials.rotate")
  const canRevokeCredential = has(session, "identity.service_credentials.revoke")
  const load = useCallback(() => {
    setLoading(true); setError(null)
    void projectClient.serviceAccounts().then(setItems).catch((cause) => setError(cause)).finally(() => setLoading(false))
  }, [])
  useEffect(load, [load])
  const scoped = items.filter((record) => record.account_type === "service" || record.account_type === "automation")
  const visible = useMemo(() => search(scoped, query), [scoped, query])
  const noun = "服务账号"

  async function setStatus(record: SourceRecord) {
    try {
      const next = record.status === "active" ? "disabled" : "active"
      if (next === "disabled") {
        const impact = await projectClient.identity.users.disableImpact(String(record.id))
        const warning = impact.sessions_will_be_revoked ? "当前活动会话会立即撤销；业务事实会保留。" : "业务事实会保留。"
        if (!await confirm({ title: `停用“${String(record.name)}”`, description: warning, confirmLabel: "停用账号", tone: "danger" })) return
      }
      await projectClient.identity.users.setStatus(String(record.id), next)
      setNotice(`${noun}已${next === "active" ? "启用" : "停用"}`); load()
    } catch (cause) { setError(cause) }
  }

  async function showRoles(record: SourceRecord) {
    try {
      const [assignments, assignable, effective] = await Promise.all([
        projectClient.identity.users.roleAssignments(String(record.id)),
        projectClient.identity.users.assignableRoles(String(record.id)),
        projectClient.identity.users.effectiveAccess(String(record.id)),
      ])
      setRoles({ member: record, assignments, assignable, effective })
    } catch (cause) { setError(cause) }
  }

  return <div className="workspace-page">
    <PageHeader eyebrow="Identity Account Authority" title="服务账号" description="非人账号仍由 Identity 持有。这里创建明确的 service / automation 主体，不借用员工账号。" action={canCreate ? <Button onClick={() => setCreating(true)}><Plus />新建{noun}</Button> : undefined} />
    <OwnerStrip />
    <Toolbar query={query} setQuery={setQuery} total={visible.length} noun={noun} />
    <Notices notice={notice} error={error} retry={load} close={() => setNotice("")} />
    {initialPassword && <div className="notice success"><KeyRound /><span>一次性初始密码：<code>{initialPassword}</code>。请立即通过独立安全渠道交付给服务负责人，关闭后不会再次显示。</span><button aria-label="关闭初始密码" onClick={() => setInitialPassword("")}><X /></button></div>}
    <div className="data-region" aria-busy={loading}>{loading ? <Loading /> : visible.length ? <table className="data-table"><thead><tr><th>{noun}</th><th>登录标识</th><th>类型</th><th>组织</th><th>状态</th><th>更新时间</th><th>操作</th></tr></thead><tbody>{visible.map((record) => <tr key={String(record.id)}><td data-label={noun}>{String(record.name ?? "—")}</td><td data-label="登录标识">{String(record.email ?? "—")}</td><td data-label="类型">{String(record.account_type ?? "—")}</td><td data-label="组织" className="mono">{String(record.org_id ?? "—")}</td><td data-label="状态"><Status value={String(record.status)} /></td><td data-label="更新时间">{formatDate(record.updated_at)}</td><td data-label="操作" className="row-actions">{canListCredentials && <Button variant="ghost" size="icon" aria-label="服务凭据" onClick={() => setCredentialAccount(record)}><KeyRound /></Button>}{canListRoles && <Button variant="ghost" size="icon" aria-label="角色与权限" onClick={() => void showRoles(record)}><UserCog /></Button>}{canDisable && <Button variant="ghost" size="sm" onClick={() => void setStatus(record)}>{record.status === "active" ? "停用" : "启用"}</Button>}</td></tr>)}</tbody></table> : <Empty icon={<UserRound />} title={`还没有${noun}`} description="创建专用服务主体后再配置最小权限凭据。" action={canCreate ? () => setCreating(true) : undefined} />}</div>
    {creating && <ServiceAccountEditor onClose={() => setCreating(false)} onSubmit={async (value) => {
      const input = { user_id: businessID("user"), locale: "zh-CN", timezone: "Asia/Shanghai", status: "active", ...value }
      const record = await projectClient.identity.users.create(input)
      setCreating(false)
      setInitialPassword(String(record.initial_password ?? "")); setNotice(`${noun}已创建`)
      load()
    }} />}
    {credentialAccount && <ServiceCredentialDialog account={credentialAccount} canCreate={canCreateCredential} canRotate={canRotateCredential} canRevoke={canRevokeCredential} onClose={() => setCredentialAccount(null)} />}
    {roles && <RoleAssignmentDialog state={roles} canAssign={canAssignRole} canRevoke={canRevokeRole} onRefresh={async () => { const id = String(roles.member.id); const [assignments, assignable, effective] = await Promise.all([projectClient.identity.users.roleAssignments(id), projectClient.identity.users.assignableRoles(id), projectClient.identity.users.effectiveAccess(id)]); setRoles({ member: roles.member, assignments, assignable, effective }) }} onClose={() => setRoles(null)} />}
  </div>
}

function ServiceAccountEditor({ onClose, onSubmit }: { onClose: () => void; onSubmit: (value: Record<string, unknown>) => Promise<void> }) {
  const [value, setValue] = useState<Record<string, unknown>>({ name: "", email: "", org_id: "", account_type: "service", worker_no: "" })
  return <Editor title="新建服务账号" submittingLabel="创建" onClose={onClose} onSubmit={() => onSubmit({ ...value, worker_no: optional(value.worker_no) })}><label className="form-field"><span>名称<em>必填</em></span><Input required value={String(value.name)} onChange={(event) => setValue((current) => ({ ...current, name: event.target.value }))} /></label><label className="form-field"><span>邮箱 / 登录标识<em>必填</em></span><Input required type="email" value={String(value.email)} onChange={(event) => setValue((current) => ({ ...current, email: event.target.value }))} /></label><label className="form-field"><span>组织 ID<em>必填</em></span><Input required value={String(value.org_id)} onChange={(event) => setValue((current) => ({ ...current, org_id: event.target.value }))} /></label><label className="form-field"><span>账号类型</span><select value={String(value.account_type)} onChange={(event) => setValue((current) => ({ ...current, account_type: event.target.value }))}><option value="service">Service</option><option value="automation">Automation</option></select></label><label className="form-field"><span>工号</span><Input value={String(value.worker_no)} onChange={(event) => setValue((current) => ({ ...current, worker_no: event.target.value }))} /></label></Editor>
}

function ServiceCredentialDialog({ account, canCreate, canRotate, canRevoke, onClose }: { account: SourceRecord; canCreate: boolean; canRotate: boolean; canRevoke: boolean; onClose: () => void }) {
  const confirm = useConfirmation()
  const userID = String(account.id)
  const [items, setItems] = useState<SourceRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [creating, setCreating] = useState(false)
  const [secret, setSecret] = useState<SourceRecord | null>(null)
  const [form, setForm] = useState({
    label: "",
    applicationKey: userID,
    audiences: "praxis-console",
    grants: "",
    expiresAt: serviceCredentialDefaultExpiry(),
  })
  const load = useCallback(() => {
    setLoading(true); setError(null)
    void projectClient.identity.serviceCredentials.list(userID).then(setItems).catch((cause) => setError(cause)).finally(() => setLoading(false))
  }, [userID])
  useEffect(load, [load])

  async function create(event: FormEvent) {
    event.preventDefault(); setSubmitting(true); setError(null)
    try {
      const grants = parseServiceCredentialGrants(form.grants)
      if (!grants.length) throw new Error("至少填写一条 resource.action Grant")
      const created = await projectClient.identity.serviceCredentials.create(userID, {
        label: form.label.trim(),
        application_key: form.applicationKey.trim(),
        audiences: form.audiences.split(/[\n,]/).map((value) => value.trim()).filter(Boolean),
        grants,
        expires_at: new Date(form.expiresAt).toISOString(),
      })
      setSecret(created); setCreating(false); setForm((current) => ({ ...current, label: "", grants: "" })); load()
    } catch (cause) { setError(cause) } finally { setSubmitting(false) }
  }

  async function rotate(credential: SourceRecord) {
    if (!await confirm({ title: `轮换“${String(credential.label)}”`, description: "旧凭据与其尚未过期的短期服务 Token 会立即失效。", confirmLabel: "轮换凭据", tone: "danger" })) return
    setSubmitting(true); setError(null)
    try { setSecret(await projectClient.identity.serviceCredentials.rotate(userID, String(credential.credential_id))); load() } catch (cause) { setError(cause) } finally { setSubmitting(false) }
  }

  async function revoke(credential: SourceRecord) {
    if (!await confirm({ title: `吊销“${String(credential.label)}”`, description: "凭据会立即失效，而且此操作不会再次显示 Token。", confirmLabel: "吊销凭据", tone: "danger" })) return
    setSubmitting(true); setError(null)
    try { await projectClient.identity.serviceCredentials.revoke(userID, String(credential.credential_id)); load() } catch (cause) { setError(cause) } finally { setSubmitting(false) }
  }

  return <AccessibleDialog ariaLabel={`${String(account.name)} 的服务凭据`} className="editor-dialog effective-access-dialog" onClose={onClose}><header><div><p className="page-eyebrow">Identity Service Credentials</p><h2>{String(account.name)} 的服务凭据</h2></div><Button variant="ghost" size="icon" aria-label="关闭对话框" onClick={onClose}><X /></Button></header><div className="editor-fields"><div className="boundary-note"><ShieldCheck /><span><strong>短期交换凭据</strong><small>这里的 Token 只能按 audience 与 grant 换取 5 分钟服务 Token，不能作为员工登录凭据。Identity 只保存摘要。</small></span></div>{secret && <div className="credential-secret"><span>仅本次显示</span><code>{String(secret.token)}</code><Button type="button" variant="outline" size="sm" onClick={() => void navigator.clipboard.writeText(String(secret.token))}>复制 Token</Button><small>Credential ID：{String(secret.credential_id)}。安全保存后关闭此提示，平台无法找回明文。</small><button type="button" aria-label="关闭 Token" onClick={() => setSecret(null)}><X /></button></div>}{error != null && <FailureNotice cause={error} compact />}{canCreate && !creating && <div className="heading-actions"><Button type="button" variant="outline" onClick={() => setCreating(true)}><Plus />创建凭据</Button><Button type="button" variant="outline" onClick={() => { setForm((current) => ({ ...current, label: "SCIM 目录同步", audiences: "praxis-identity-scim", grants: "identity.scim.provision" })); setCreating(true) }}><KeyRound />SCIM 专用凭据</Button></div>}{creating && <form className="credential-form" onSubmit={create}><label className="form-field"><span>用途名称<em>必填</em></span><Input required value={form.label} onChange={(event) => setForm((current) => ({ ...current, label: event.target.value }))} placeholder="例如：CI 发布机器人" /></label><label className="form-field"><span>Application Key</span><Input readOnly value={form.applicationKey} /></label><label className="form-field"><span>允许 Audience<em>必填</em></span><textarea required rows={2} value={form.audiences} onChange={(event) => setForm((current) => ({ ...current, audiences: event.target.value }))} placeholder="每行或逗号分隔，例如 praxis-console" /></label><label className="form-field"><span>允许 Grant<em>必填</em></span><textarea required rows={3} value={form.grants} onChange={(event) => setForm((current) => ({ ...current, grants: event.target.value }))} placeholder={"每行一条 resource.action\n例如 code.read"} /></label><label className="form-field"><span>到期时间<em>必填</em></span><Input required type="datetime-local" value={form.expiresAt} onChange={(event) => setForm((current) => ({ ...current, expiresAt: event.target.value }))} /></label><div className="heading-actions"><Button type="button" variant="outline" onClick={() => setCreating(false)}>取消</Button><Button type="submit" disabled={submitting}>{submitting ? "正在创建…" : "创建并显示一次 Token"}</Button></div></form>}<div className="data-region" aria-busy={loading}>{loading ? <Loading /> : items.length ? <table className="data-table"><thead><tr><th>用途</th><th>Application</th><th>作用域</th><th>到期</th><th>最后使用</th><th>状态</th><th>操作</th></tr></thead><tbody>{items.map((credential) => <tr key={String(credential.credential_id)}><td data-label="用途">{String(credential.label)}</td><td data-label="Application" className="mono">{String(credential.application_key)}</td><td data-label="作用域"><small>{records(credential.grants).map((grant) => `${String(grant.resource)}.${String(grant.action)}`).join("、")}</small></td><td data-label="到期">{formatDate(credential.expires_at)}</td><td data-label="最后使用">{formatDate(credential.last_used_at)}</td><td data-label="状态"><Status value={String(credential.status)} /></td><td data-label="操作" className="row-actions">{canRotate && credential.status === "active" && <Button type="button" variant="ghost" size="sm" disabled={submitting} onClick={() => void rotate(credential)}>轮换</Button>}{canRevoke && credential.status === "active" && <Button type="button" variant="ghost" size="sm" disabled={submitting} onClick={() => void revoke(credential)}>吊销</Button>}</td></tr>)}</tbody></table> : <Empty icon={<KeyRound />} title="还没有服务凭据" description="创建最小 audience / grant 凭据后，再交付给对应服务。" action={canCreate ? () => setCreating(true) : undefined} />}</div></div><footer><Button onClick={onClose}>关闭</Button></footer></AccessibleDialog>
}

function parseServiceCredentialGrants(value: string) {
  return value.split(/[\n,]/).map((item) => item.trim()).filter(Boolean).map((item) => {
    const separator = item.lastIndexOf(".")
    if (separator <= 0 || separator === item.length - 1) throw new Error(`Grant “${item}” 必须是 resource.action`)
    return { resource: item.slice(0, separator), action: item.slice(separator + 1) }
  })
}

function serviceCredentialDefaultExpiry() {
  const value = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000)
  const local = new Date(value.getTime() - value.getTimezoneOffset() * 60 * 1000)
  return local.toISOString().slice(0, 16)
}

function RoleAssignmentDialog({ state, canAssign, canRevoke, onRefresh, onClose }: { state: { member: SourceRecord; assignments: SourceRecord[]; assignable: SourceRecord[]; effective: SourceRecord }; canAssign: boolean; canRevoke: boolean; onRefresh: () => Promise<void>; onClose: () => void }) {
  const confirm = useConfirmation()
  const assigned = new Set(state.assignments.map((item) => String(item.role_id)))
  const available = state.assignable.filter((role) => !assigned.has(String(role.id)))
  const [roleID, setRoleID] = useState(String(available[0]?.id ?? ""))
  const [reason, setReason] = useState("")
  const [error, setError] = useState<unknown>(null)
  const [submitting, setSubmitting] = useState(false)
  const roleName = (roleIDValue: string) => String(state.assignable.find((role) => role.id === roleIDValue)?.name ?? state.assignable.find((role) => role.id === roleIDValue)?.label ?? roleIDValue)
  useEffect(() => {
    if (!available.some((role) => String(role.id) === roleID)) setRoleID(String(available[0]?.id ?? ""))
  }, [available, roleID])
  async function assign() {
    if (!roleID || !reason.trim()) { setError("请选择角色并填写授权原因"); return }
    setSubmitting(true); setError(null)
    try { await projectClient.identity.users.assignRole(String(state.member.id), roleID, reason.trim()); await onRefresh(); setReason("") } catch (cause) { setError(cause) } finally { setSubmitting(false) }
  }
  async function revoke(roleIDValue: string) {
    if (!await confirm({ title: "撤销角色授权", description: `将从“${String(state.member.name)}”撤销角色“${roleName(roleIDValue)}”。`, confirmLabel: "撤销角色", tone: "danger" })) return
    setSubmitting(true); setError(null)
    try { await projectClient.identity.users.revokeRole(String(state.member.id), roleIDValue); await onRefresh() } catch (cause) { setError(cause) } finally { setSubmitting(false) }
  }
  const revision = String(state.effective.authorization_revision ?? "—")
  const effectivePermissions = records(state.effective.permissions)
  const effectiveFields = records(state.effective.field_access)
  return <AccessibleDialog ariaLabel={`${String(state.member.name)} 的角色与有效权限`} className="editor-dialog effective-access-dialog" onClose={onClose}><header><div><p className="page-eyebrow">Identity Authorization</p><h2>{String(state.member.name)} 的角色与有效权限</h2></div><Button variant="ghost" size="icon" aria-label="关闭对话框" onClick={onClose}><X /></Button></header><div className="editor-fields"><div className="account-context"><span>授权修订</span><strong className="mono">{revision}</strong></div>{state.assignments.length ? state.assignments.map((assignment) => <div className="account-context" key={String(assignment.role_id)}><span>{roleName(String(assignment.role_id))}</span><strong>{String(assignment.status ?? "active")}{canRevoke && <Button variant="ghost" size="sm" disabled={submitting} onClick={() => void revoke(String(assignment.role_id))}>撤销</Button>}</strong></div>) : <div className="account-context"><span>当前角色</span><strong>尚未分配</strong></div>}<section className="effective-access-summary"><div className="section-heading"><div><h3>最终生效 Capability</h3><p>{effectivePermissions.length} 条，由 Identity 合并角色、权限集和约束后计算。</p></div></div><div className="effective-access-list">{effectivePermissions.length ? effectivePermissions.map((permission) => <div key={String(permission.key)}><code>{String(permission.key)}</code><span>{scopeName(permission.data_scope)}</span></div>) : <p>当前没有生效的功能权限。</p>}</div></section><section className="effective-access-summary"><div className="section-heading"><div><h3>最终字段权限</h3><p>{effectiveFields.length} 条字段规则。</p></div></div><div className="effective-access-list">{effectiveFields.length ? effectiveFields.map((field, index) => <div key={`${String(field.object_key)}.${String(field.field_key)}.${index}`}><code>{String(field.object_key)}.{String(field.field_key)}</code><span>{field.read ? "读" : "不可读"} · {field.write ? "写" : "只读"}{field.masked ? " · 脱敏" : ""}</span></div>) : <p>当前没有字段级覆盖。</p>}</div></section>{canAssign && available.length > 0 && <><label className="form-field"><span>新增角色</span><select value={roleID} onChange={(event) => setRoleID(event.target.value)}>{available.map((role) => <option key={String(role.id)} value={String(role.id)}>{String(role.name ?? role.label ?? role.key ?? role.id)}</option>)}</select></label><label className="form-field"><span>授权原因<em>必填</em></span><Input value={reason} onChange={(event) => setReason(event.target.value)} /></label><Button disabled={submitting} onClick={() => void assign()}>{submitting ? "正在授权…" : "分配角色"}</Button></>}{error != null && <FailureNotice cause={error} compact />}</div><footer><Button onClick={onClose}>关闭</Button></footer></AccessibleDialog>
}

function Editor({ title, submittingLabel, children, onClose, onSubmit }: { title: string; submittingLabel: string; children: ReactNode; onClose: () => void; onSubmit: () => Promise<void> }) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function submit(event: FormEvent) { event.preventDefault(); setSubmitting(true); setError(null); try { await onSubmit() } catch (cause) { setError(cause) } finally { setSubmitting(false) } }
  return <AccessibleDialog ariaLabel={title} className="editor-dialog" onClose={onClose}><header><div><p className="page-eyebrow">praxis-identity</p><h2>{title}</h2></div><Button variant="ghost" size="icon" aria-label="关闭对话框" onClick={onClose}><X /></Button></header><form onSubmit={submit}><div className="editor-fields">{children}</div>{error != null && <FailureNotice cause={error} compact />}<footer><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button type="submit" disabled={submitting}>{submitting ? "正在提交…" : submittingLabel}</Button></footer></form></AccessibleDialog>
}

function PageHeader({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) { return <header className="page-heading"><div><p className="page-eyebrow">{eyebrow}</p><h1>{title}</h1><p>{description}</p></div>{action}</header> }
function OwnerStrip() { return <div className="owner-strip"><span><Check />权威数据源</span><code>praxis-identity</code><span className="owner-status">服务端逐请求授权</span></div> }
function Toolbar({ query, setQuery, total, noun }: { query: string; setQuery: (value: string) => void; total: number; noun: string }) { return <div className="table-toolbar"><label className="search-control"><Search /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`搜索${noun}`} /></label><span className="table-total">共 {total} 条</span></div> }
function Notices({ notice, error, retry, close }: { notice: string; error: unknown; retry: () => void; close: () => void }) { return <>{notice && <div className="notice success"><Check />{notice}<button aria-label="关闭" onClick={close}><X /></button></div>}{error != null && <FailureNotice cause={error} action={retry} actionLabel="重试" />}</> }
function Empty({ icon, title, description, action }: { icon: ReactNode; title: string; description: string; action?: () => void }) { return <SurfaceState tone="empty" icon={icon} title={title} description={description} action={action} actionLabel="创建第一条" /> }
function Loading() { return <SurfaceState tone="loading" title="正在读取 Identity 权威事实" /> }
function Status({ value }: { value: string }) { return <span className={`status-label status-${value}`}>{({ active: "启用", disabled: "停用", locked: "锁定" } as Record<string, string>)[value] ?? value}</span> }
function has(session: IdentitySession, permission: string) { return (session.permissions ?? []).some((value) => value.split(";", 1)[0] === permission) }
function search(items: SourceRecord[], query: string) { const normalized = query.trim().toLocaleLowerCase(); return normalized ? items.filter((item) => JSON.stringify(item).toLocaleLowerCase().includes(normalized)) : items }
function optional(value: unknown) { const normalized = String(value ?? "").trim(); return normalized || undefined }
function records(value: unknown): SourceRecord[] { return Array.isArray(value) ? value.filter((item): item is SourceRecord => Boolean(item) && typeof item === "object" && !Array.isArray(item)) : [] }
function scopeName(value: unknown) { return ({ all: "全部数据", owner: "本人所有", org: "当前组织", org_child: "当前组织及下级", target_org: "目标组织" } as Record<string, string>)[String(value)] ?? String(value ?? "未声明") }
function businessID(prefix: string) { return `${prefix}_${crypto.randomUUID().replaceAll("-", "")}` }
function formatDate(value: unknown) { if (!value) return "—"; const parsed = new Date(String(value)); return Number.isNaN(parsed.getTime()) ? String(value) : new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" }).format(parsed) }
