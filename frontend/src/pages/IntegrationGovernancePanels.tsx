import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from "react"
import { AlertCircle, Check, Copy, ExternalLink, KeyRound, Link2, Pencil, Plus, RefreshCw, ShieldCheck, Webhook, X } from "lucide-react"

import type { IdentitySession } from "@/auth-client"
import { AccessibleDialog } from "@/components/AccessibleDialog"
import { useConfirmation } from "@/components/ConfirmationDialog"
import { FailureNotice, SurfaceState } from "@/components/SurfaceState"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  projectClient,
  type IntegrationAPIKey,
  type IntegrationAPIKeyCredential,
  type IntegrationExternalIdentity,
  type IntegrationOAuthApplication,
  type IntegrationOAuthAuthorizationOption,
  type IntegrationWebhookSubscription,
  type SourceRecord,
} from "@/project-client"

export function IntegrationOAuthPanel({ session }: { session: IdentitySession }) {
  const canListApplications = has(session, "integration.oauth_applications.list")
  const canUpsertApplication = has(session, "integration.oauth_applications.upsert")
  const canListOptions = has(session, "integration.oauth_authorizations.options")
  const canStartAuthorization = has(session, "integration.oauth_authorizations.start")
  const [applications, setApplications] = useState<IntegrationOAuthApplication[]>([])
  const [options, setOptions] = useState<IntegrationOAuthAuthorizationOption[]>([])
  const [editing, setEditing] = useState<IntegrationOAuthApplication | null | undefined>(undefined)
  const [authorizing, setAuthorizing] = useState<IntegrationOAuthAuthorizationOption | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")

  const load = useCallback(() => {
    setLoading(true); setError(null)
    void Promise.all([
      canListApplications ? projectClient.integration.oauthApplications().then((value) => setApplications(value.applications)) : Promise.resolve(),
      canListOptions ? projectClient.integration.oauthAuthorizationOptions().then((value) => setOptions(value.options)) : Promise.resolve(),
    ]).catch((cause) => setError(cause)).finally(() => setLoading(false))
  }, [canListApplications, canListOptions])

  useEffect(load, [load])

  return <div className="integration-governance-stack">
    {notice && <Notice tone="success" onClose={() => setNotice("")}>{notice}</Notice>}
    {error != null && <FailureNotice cause={error} />}
    {canListApplications && <section className="catalog-section"><header><div><p className="page-eyebrow">OAuth Applications</p><h2>企业 OAuth 应用</h2><p>Integration 加密保存 Client Secret；浏览器只提交写入值，不会读取已有密钥。</p></div>{canUpsertApplication && <Button onClick={() => setEditing(null)}><Plus />新建应用</Button>}</header><div className="data-region" aria-busy={loading}>{loading ? <Loading /> : applications.length ? <table className="data-table"><thead><tr><th>应用</th><th>Connector / Provider</th><th>Client ID</th><th>回调地址</th><th>密钥</th><th>状态</th><th className="actions-column">操作</th></tr></thead><tbody>{applications.map((application) => <tr key={application.key}><td data-label="应用"><strong>{application.name}</strong><small className="table-description">{application.key}</small></td><td data-label="Connector / Provider"><code>{application.connector_key}</code><small className="table-description">{application.provider_key}</small></td><td data-label="Client ID" className="mono">{application.client_id}</td><td data-label="回调地址" className="integration-uri">{application.redirect_uri}</td><td data-label="密钥"><span className={`status-label status-${application.configured ? "active" : "pending"}`}>{application.configured ? "已配置" : "未配置"}</span></td><td data-label="状态"><span className={`status-label status-${application.enabled ? "active" : "disabled"}`}>{application.enabled ? "启用" : "停用"}</span></td><td data-label="操作" className="row-actions">{canUpsertApplication && <Button size="icon" variant="ghost" aria-label="编辑 OAuth 应用" onClick={() => setEditing(application)}><Pencil /></Button>}</td></tr>)}</tbody></table> : <Empty icon={<Link2 />} title="还没有 OAuth 应用" detail="先在 Google Cloud 或 Microsoft Entra 创建客户端，再把应用配置录入 Integration。" />}</div></section>}
    {canListOptions && <section className="catalog-section"><header><div><p className="page-eyebrow">Account Authorization</p><h2>账号授权</h2><p>授权使用 PKCE 和一次性 state。Provider Code 只由当前页面转交 Integration，不进入日志或会话。</p></div></header><div className="integration-card-grid">{loading ? <Loading /> : options.length ? options.map((option) => <article className="integration-option-card" key={option.key}><span><ShieldCheck /></span><div><strong>{option.name}</strong><small>{option.connector_key} · {option.provider_key}</small><p>{option.scopes.join(" · ") || "Provider 默认 Scope"}</p></div>{canStartAuthorization && <Button variant="outline" onClick={() => setAuthorizing(option)}><ExternalLink />授权账号</Button>}</article>) : <Empty icon={<ShieldCheck />} title="没有可授权应用" detail="只有启用且 Provider 已装载的 OAuth 应用才会出现在这里。" />}</div></section>}
    {editing !== undefined && <OAuthApplicationEditor value={editing} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); setNotice("OAuth 应用已保存"); load() }} />}
    {authorizing && <OAuthAuthorizationDialog option={authorizing} onClose={() => setAuthorizing(null)} />}
  </div>
}

export function IntegrationWebhookPanel({ session }: { session: IdentitySession }) {
  const confirm = useConfirmation()
  const canWrite = has(session, "integration.webhook_subscriptions.upsert")
  const canDisable = has(session, "integration.webhook_subscriptions.disable")
  const canDelete = has(session, "integration.webhook_subscriptions.delete")
  const [values, setValues] = useState<IntegrationWebhookSubscription[]>([])
  const [editing, setEditing] = useState<IntegrationWebhookSubscription | null | undefined>(undefined)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const load = useCallback(() => { setLoading(true); setError(null); void projectClient.integration.webhookSubscriptions().then((value) => setValues(value.subscriptions)).catch((cause) => setError(cause)).finally(() => setLoading(false)) }, [])
  useEffect(load, [load])
  async function disable(value: IntegrationWebhookSubscription) { if (!await confirm({ title: "停用 Webhook Subscription", description: `“${value.name || value.key}”将停止接收新的 Webhook 事件。`, confirmLabel: "停用订阅", tone: "danger" })) return; try { await projectClient.integration.disableWebhookSubscription(value.key); setNotice("Webhook Subscription 已停用"); load() } catch (cause) { setError(cause) } }
  async function remove(value: IntegrationWebhookSubscription) { if (!await confirm({ title: "删除 Webhook Subscription", description: `将删除“${value.name || value.key}”的订阅配置；已接收事件仍会保留。`, confirmLabel: "删除订阅", tone: "danger" })) return; try { await projectClient.integration.deleteWebhookSubscription(value.key); setNotice("Webhook Subscription 已删除"); load() } catch (cause) { setError(cause) } }
  return <section className="catalog-section integration-governance-stack"><header><div><p className="page-eyebrow">Webhook Subscriptions</p><h2>Webhook 订阅</h2><p>订阅只声明允许的 Connector、连接与事件类型；签名验证和入站去重仍由 Integration 执行。</p></div>{canWrite && <Button onClick={() => setEditing(null)}><Plus />新建订阅</Button>}</header>{notice && <Notice tone="success" onClose={() => setNotice("")}>{notice}</Notice>}{error != null && <FailureNotice cause={error} />}<div className="data-region" aria-busy={loading}>{loading ? <Loading /> : values.length ? <table className="data-table"><thead><tr><th>订阅</th><th>Connector</th><th>连接</th><th>事件类型</th><th>状态</th><th>更新时间</th><th className="actions-column">操作</th></tr></thead><tbody>{values.map((value) => <tr key={value.key}><td data-label="订阅"><strong>{value.name || value.key}</strong><small className="table-description">{value.key}</small></td><td data-label="Connector" className="mono">{value.connector_key}</td><td data-label="连接" className="mono">{value.connection_key}</td><td data-label="事件类型">{value.event_types?.join(", ") || "全部已声明事件"}</td><td data-label="状态"><span className={`status-label status-${value.status}`}>{statusLabel(value.status)}</span></td><td data-label="更新时间">{formatDate(value.updated_at)}</td><td data-label="操作" className="row-actions integration-actions">{canWrite && <Button size="icon" variant="ghost" aria-label="编辑 Webhook Subscription" onClick={() => setEditing(value)}><Pencil /></Button>}{canDisable && value.status === "active" && <Button size="sm" variant="ghost" onClick={() => void disable(value)}>停用</Button>}{canDelete && <Button size="sm" variant="ghost" onClick={() => void remove(value)}>删除</Button>}</td></tr>)}</tbody></table> : <Empty icon={<Webhook />} title="还没有 Webhook Subscription" detail="创建订阅后，Integration 才会把已验证事件投递给对应连接。" />}</div>{editing !== undefined && <WebhookEditor value={editing} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); setNotice("Webhook Subscription 已保存"); load() }} />}</section>
}

export function IntegrationExternalIdentityPanel({ session }: { session: IdentitySession }) {
  const confirm = useConfirmation()
  const canWrite = has(session, "integration.external_identities.upsert")
  const canDisable = has(session, "integration.external_identities.disable")
  const canResolve = has(session, "integration.external_identities.resolve")
  const [values, setValues] = useState<IntegrationExternalIdentity[]>([])
  const [editing, setEditing] = useState<IntegrationExternalIdentity | null | undefined>(undefined)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const load = useCallback(() => { setLoading(true); setError(null); void projectClient.integration.externalIdentities().then((value) => setValues(value.identities)).catch((cause) => setError(cause)).finally(() => setLoading(false)) }, [])
  useEffect(load, [load])
  async function disable(value: IntegrationExternalIdentity) { if (!await confirm({ title: "停用外部身份映射", description: `${value.provider}/${value.external_subject} 将不能再解析为内部 Actor。`, confirmLabel: "停用映射", tone: "danger" })) return; try { await projectClient.integration.disableExternalIdentity(value.key); setNotice("外部身份映射已停用"); load() } catch (cause) { setError(cause) } }
  async function resolve(value: IntegrationExternalIdentity) { try { const resolved = await projectClient.integration.resolveExternalIdentity(value.provider, value.external_subject); setNotice(`解析成功：${resolved.actor_id} · ${resolved.role_key}`); load() } catch (cause) { setError(cause) } }
  return <section className="catalog-section integration-governance-stack"><header><div><p className="page-eyebrow">External Identity</p><h2>外部身份映射</h2><p>Provider Subject 映射到稳定的 Identity Actor 与 Role；不信任显示名称、邮箱或 Webhook 自报用户。</p></div>{canWrite && <Button onClick={() => setEditing(null)}><Plus />新建映射</Button>}</header>{notice && <Notice tone="success" onClose={() => setNotice("")}>{notice}</Notice>}{error != null && <FailureNotice cause={error} />}<div className="data-region" aria-busy={loading}>{loading ? <Loading /> : values.length ? <table className="data-table"><thead><tr><th>外部身份</th><th>类型</th><th>内部 Actor</th><th>角色</th><th>状态</th><th>最近解析</th><th className="actions-column">操作</th></tr></thead><tbody>{values.map((value) => <tr key={value.key}><td data-label="外部身份"><strong>{value.external_name || value.external_subject}</strong><small className="table-description">{value.provider} · {value.external_subject}</small></td><td data-label="类型">{value.external_subject_type || "user"}</td><td data-label="内部 Actor" className="mono">{value.actor_id}</td><td data-label="角色" className="mono">{value.role_key}</td><td data-label="状态"><span className={`status-label status-${value.status}`}>{statusLabel(value.status)}</span></td><td data-label="最近解析">{formatDate(value.last_resolved_at)}</td><td data-label="操作" className="row-actions integration-actions">{canResolve && value.status === "active" && <Button size="sm" variant="outline" onClick={() => void resolve(value)}><RefreshCw />验证解析</Button>}{canWrite && <Button size="icon" variant="ghost" aria-label="编辑外部身份" onClick={() => setEditing(value)}><Pencil /></Button>}{canDisable && value.status === "active" && <Button size="sm" variant="ghost" onClick={() => void disable(value)}>停用</Button>}</td></tr>)}</tbody></table> : <Empty icon={<ShieldCheck />} title="还没有外部身份映射" detail="只有经过 Integration 映射的 Provider Subject 才能解析为内部 Actor。" />}</div>{editing !== undefined && <ExternalIdentityEditor value={editing} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); setNotice("外部身份映射已保存"); load() }} />}</section>
}

export function IntegrationAPIKeysPanel({ session }: { session: IdentitySession }) {
  const confirm = useConfirmation()
  const canCreate = has(session, "integration.api_keys.create")
  const canDisable = has(session, "integration.api_keys.disable")
  const canRotate = has(session, "integration.api_keys.rotate")
  const [values, setValues] = useState<IntegrationAPIKey[]>([])
  const [creating, setCreating] = useState(false)
  const [credential, setCredential] = useState<IntegrationAPIKeyCredential | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const load = useCallback(() => { setLoading(true); setError(null); void projectClient.integration.apiKeys().then((value) => setValues(value.api_keys)).catch((cause) => setError(cause)).finally(() => setLoading(false)) }, [])
  useEffect(load, [load])
  async function disable(value: IntegrationAPIKey) { if (!await confirm({ title: "停用 API Key", description: `“${value.name || value.key}”将立即不能再调用 Integration。`, confirmLabel: "停用 API Key", tone: "danger" })) return; try { await projectClient.integration.disableAPIKey(value.key); setNotice("API Key 已停用"); load() } catch (cause) { setError(cause) } }
  async function rotate(value: IntegrationAPIKey) { if (!await confirm({ title: "轮换 API Key", description: `“${value.name || value.key}”的旧 Token 将立即失效，新 Token 只显示一次。`, confirmLabel: "轮换 API Key", tone: "danger" })) return; try { setCredential(await projectClient.integration.rotateAPIKey(value.key)); load() } catch (cause) { setError(cause) } }
  return <section className="catalog-section integration-governance-stack"><header><div><p className="page-eyebrow">Application Credentials</p><h2>API Key</h2><p>Token 只在创建或轮换响应中显示一次；Integration 只持久化不可逆摘要、前缀、Actor、Role 和 Scope。</p></div>{canCreate && <Button onClick={() => setCreating(true)}><Plus />签发 API Key</Button>}</header>{notice && <Notice tone="success" onClose={() => setNotice("")}>{notice}</Notice>}{error != null && <FailureNotice cause={error} />}<div className="data-region" aria-busy={loading}>{loading ? <Loading /> : values.length ? <table className="data-table"><thead><tr><th>凭据</th><th>Actor</th><th>角色</th><th>Scope</th><th>状态</th><th>最近使用</th><th className="actions-column">操作</th></tr></thead><tbody>{values.map((value) => <tr key={value.key}><td data-label="凭据"><strong>{value.name || value.key}</strong><small className="table-description">{value.token_prefix || value.key}</small></td><td data-label="Actor" className="mono">{value.actor_id}</td><td data-label="角色" className="mono">{value.role_key}</td><td data-label="Scope">{value.scopes?.join(", ") || "—"}</td><td data-label="状态"><span className={`status-label status-${value.status}`}>{statusLabel(value.status)}</span></td><td data-label="最近使用">{formatDate(value.last_used_at)}</td><td data-label="操作" className="row-actions integration-actions">{canRotate && value.status === "active" && <Button size="sm" variant="outline" onClick={() => void rotate(value)}><RefreshCw />轮换</Button>}{canDisable && value.status === "active" && <Button size="sm" variant="ghost" onClick={() => void disable(value)}>停用</Button>}</td></tr>)}</tbody></table> : <Empty icon={<KeyRound />} title="还没有 API Key" detail="只为需要服务到服务调用的应用签发最小 Scope 凭据。" />}</div>{creating && <APIKeyEditor onClose={() => setCreating(false)} onCreated={(value) => { setCreating(false); setCredential(value); load() }} />}{credential && <CredentialDialog credential={credential} onClose={() => { setCredential(null); setNotice("一次性 Token 已关闭，Console 未保存副本") }} />}</section>
}

function OAuthApplicationEditor({ value, onClose, onSaved }: { value: IntegrationOAuthApplication | null; onClose: () => void; onSaved: () => void }) {
  const [key, setKey] = useState(value?.key ?? "")
  const [connectorKey, setConnectorKey] = useState(value?.connector_key ?? "")
  const [providerKey, setProviderKey] = useState(value?.provider_key ?? "")
  const [name, setName] = useState(value?.name ?? "")
  const [clientID, setClientID] = useState(value?.client_id ?? "")
  const [clientSecret, setClientSecret] = useState("")
  const [redirectURI, setRedirectURI] = useState(value?.redirect_uri ?? `${window.location.origin}/integration/oauth/callback`)
  const [scopes, setScopes] = useState((value?.scopes ?? []).join("\n"))
  const [connectionConfig, setConnectionConfig] = useState(JSON.stringify(value?.connection_config ?? {}, null, 2))
  const [enabled, setEnabled] = useState(value?.enabled ?? true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function submit(event: FormEvent) { event.preventDefault(); setSubmitting(true); setError(null); try { await projectClient.integration.upsertOAuthApplication(key.trim(), { connector_key: connectorKey.trim(), provider_key: providerKey.trim(), name: name.trim(), client_id: clientID.trim(), ...(clientSecret ? { client_secret: clientSecret } : {}), redirect_uri: redirectURI.trim(), scopes: list(scopes), connection_config: objectJSON(connectionConfig, "Connection Config"), enabled, ...(value?.updated_at ? { expected_updated_at: value.updated_at } : {}) }); onSaved() } catch (cause) { setError(cause) } finally { setSubmitting(false) } }
  return <Dialog title={value ? "编辑 OAuth 应用" : "新建 OAuth 应用"} onClose={onClose}><form onSubmit={submit}><div className="editor-fields"><Field label="应用 Key" required><Input required disabled={Boolean(value)} value={key} onChange={(event) => setKey(event.target.value)} /></Field><Field label="名称" required><Input required value={name} onChange={(event) => setName(event.target.value)} /></Field><Field label="Connector Key" required><Input required value={connectorKey} onChange={(event) => setConnectorKey(event.target.value)} /></Field><Field label="Provider Key" required><Input required value={providerKey} onChange={(event) => setProviderKey(event.target.value)} /></Field><Field label="Client ID" required><Input required value={clientID} onChange={(event) => setClientID(event.target.value)} /></Field><Field label="Client Secret"><Input type="password" autoComplete="new-password" value={clientSecret} onChange={(event) => setClientSecret(event.target.value)} /><small>留空保留已有加密 Secret；保存后不会回显。</small></Field><Field label="Redirect URI" required wide><Input required type="url" value={redirectURI} onChange={(event) => setRedirectURI(event.target.value)} /></Field><Field label="Scopes" required><textarea required value={scopes} onChange={(event) => setScopes(event.target.value)} /></Field><Field label="Connection Config JSON"><textarea value={connectionConfig} onChange={(event) => setConnectionConfig(event.target.value)} /></Field><label className="checkbox-field field-wide"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /><span><strong>启用应用</strong><small>只有启用且凭据完整的应用会出现在账号授权选项中。</small></span></label>{error != null && <FailureNotice cause={error} compact />}</div><Footer onClose={onClose} submitting={submitting} label="保存应用" /></form></Dialog>
}

function OAuthAuthorizationDialog({ option, onClose }: { option: IntegrationOAuthAuthorizationOption; onClose: () => void }) {
  const [name, setName] = useState(option.name)
  const [scope, setScope] = useState<"personal" | "tenant">("personal")
  const [scopes, setScopes] = useState(option.scopes.join("\n"))
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function submit(event: FormEvent) { event.preventDefault(); setSubmitting(true); setError(null); try { const authorization = await projectClient.integration.startOAuthAuthorization({ application_key: option.key, name: name.trim(), scope, scopes: list(scopes) }); if (!authorization.authorization_url) throw new Error("Integration 没有返回一次性授权地址"); window.sessionStorage.setItem("domainry.integration.oauth_session", authorization.session_id); window.location.assign(authorization.authorization_url) } catch (cause) { setError(cause); setSubmitting(false) } }
  return <Dialog title={`授权 ${option.name}`} onClose={onClose}><form onSubmit={submit}><div className="editor-fields"><Field label="账号显示名称" required><Input required value={name} onChange={(event) => setName(event.target.value)} /></Field><Field label="账号范围" required><select value={scope} onChange={(event) => setScope(event.target.value as "personal" | "tenant")}><option value="personal">当前用户</option><option value="tenant">企业共享</option></select></Field><Field label="请求 Scopes" required wide><textarea required value={scopes} onChange={(event) => setScopes(event.target.value)} /></Field><div className="integration-test-note"><ExternalLink /><span>继续后将离开 Domainry 前往 Provider。回调使用当前登录身份和 PKCE 完成一次性交换。</span></div>{error != null && <FailureNotice cause={error} compact />}</div><Footer onClose={onClose} submitting={submitting} label="前往 Provider" /></form></Dialog>
}

function WebhookEditor({ value, onClose, onSaved }: { value: IntegrationWebhookSubscription | null; onClose: () => void; onSaved: () => void }) {
  const [key, setKey] = useState(value?.key ?? "")
  const [name, setName] = useState(value?.name ?? "")
  const [connectorKey, setConnectorKey] = useState(value?.connector_key ?? "")
  const [connectionKey, setConnectionKey] = useState(value?.connection_key ?? "")
  const [eventTypes, setEventTypes] = useState((value?.event_types ?? []).join("\n"))
  const [description, setDescription] = useState(value?.description ?? "")
  const [status, setStatus] = useState(value?.status ?? "active")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function submit(event: FormEvent) { event.preventDefault(); setSubmitting(true); setError(null); try { await projectClient.integration.upsertWebhookSubscription(key.trim(), { name: name.trim(), connector_key: connectorKey.trim(), connection_key: connectionKey.trim(), event_types: list(eventTypes), status, description: description.trim() }); onSaved() } catch (cause) { setError(cause) } finally { setSubmitting(false) } }
  return <Dialog title={value ? "编辑 Webhook Subscription" : "新建 Webhook Subscription"} onClose={onClose}><form onSubmit={submit}><div className="editor-fields"><Field label="Subscription Key" required><Input required disabled={Boolean(value)} value={key} onChange={(event) => setKey(event.target.value)} /></Field><Field label="名称"><Input value={name} onChange={(event) => setName(event.target.value)} /></Field><Field label="Connector Key" required><Input required value={connectorKey} onChange={(event) => setConnectorKey(event.target.value)} /></Field><Field label="Connection Key" required><Input required value={connectionKey} onChange={(event) => setConnectionKey(event.target.value)} /></Field><Field label="事件类型"><textarea value={eventTypes} onChange={(event) => setEventTypes(event.target.value)} /></Field><Field label="状态"><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="active">启用</option><option value="disabled">停用</option></select></Field><Field label="说明" wide><textarea value={description} onChange={(event) => setDescription(event.target.value)} /></Field>{error != null && <FailureNotice cause={error} compact />}</div><Footer onClose={onClose} submitting={submitting} label="保存订阅" /></form></Dialog>
}

function ExternalIdentityEditor({ value, onClose, onSaved }: { value: IntegrationExternalIdentity | null; onClose: () => void; onSaved: () => void }) {
  const [key, setKey] = useState(value?.key ?? "")
  const [provider, setProvider] = useState(value?.provider ?? "")
  const [subject, setSubject] = useState(value?.external_subject ?? "")
  const [subjectType, setSubjectType] = useState(value?.external_subject_type ?? "user")
  const [externalName, setExternalName] = useState(value?.external_name ?? "")
  const [organization, setOrganization] = useState(value?.external_organization ?? "")
  const [department, setDepartment] = useState(value?.external_department ?? "")
  const [group, setGroup] = useState(value?.external_group ?? "")
  const [botID, setBotID] = useState(value?.external_bot_id ?? "")
  const [actorID, setActorID] = useState(value?.actor_id ?? "")
  const [roleKey, setRoleKey] = useState(value?.role_key ?? "")
  const [status, setStatus] = useState(value?.status ?? "active")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function submit(event: FormEvent) { event.preventDefault(); setSubmitting(true); setError(null); try { await projectClient.integration.upsertExternalIdentity(key.trim(), { provider: provider.trim(), external_subject: subject.trim(), external_subject_type: subjectType.trim(), external_name: externalName.trim(), external_organization: organization.trim(), external_department: department.trim(), external_group: group.trim(), external_bot_id: botID.trim(), actor_id: actorID.trim(), role_key: roleKey.trim(), status }); onSaved() } catch (cause) { setError(cause) } finally { setSubmitting(false) } }
  return <Dialog title={value ? "编辑外部身份映射" : "新建外部身份映射"} onClose={onClose}><form onSubmit={submit}><div className="editor-fields"><Field label="Mapping Key" required><Input required disabled={Boolean(value)} value={key} onChange={(event) => setKey(event.target.value)} /></Field><Field label="Provider" required><Input required value={provider} onChange={(event) => setProvider(event.target.value)} /></Field><Field label="External Subject" required><Input required value={subject} onChange={(event) => setSubject(event.target.value)} /></Field><Field label="Subject 类型"><Input value={subjectType} onChange={(event) => setSubjectType(event.target.value)} /></Field><Field label="外部名称"><Input value={externalName} onChange={(event) => setExternalName(event.target.value)} /></Field><Field label="外部组织"><Input value={organization} onChange={(event) => setOrganization(event.target.value)} /></Field><Field label="外部部门"><Input value={department} onChange={(event) => setDepartment(event.target.value)} /></Field><Field label="外部分组"><Input value={group} onChange={(event) => setGroup(event.target.value)} /></Field><Field label="外部 Bot ID"><Input value={botID} onChange={(event) => setBotID(event.target.value)} /></Field><Field label="内部 Actor ID" required><Input required value={actorID} onChange={(event) => setActorID(event.target.value)} /></Field><Field label="内部 Role Key" required><Input required value={roleKey} onChange={(event) => setRoleKey(event.target.value)} /></Field><Field label="状态"><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="active">启用</option><option value="disabled">停用</option></select></Field>{error != null && <FailureNotice cause={error} compact />}</div><Footer onClose={onClose} submitting={submitting} label="保存映射" /></form></Dialog>
}

function APIKeyEditor({ onClose, onCreated }: { onClose: () => void; onCreated: (value: IntegrationAPIKeyCredential) => void }) {
  const [key, setKey] = useState("")
  const [name, setName] = useState("")
  const [actorID, setActorID] = useState("")
  const [roleKey, setRoleKey] = useState("")
  const [scopes, setScopes] = useState("")
  const [expiresAt, setExpiresAt] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function submit(event: FormEvent) { event.preventDefault(); setSubmitting(true); setError(null); try { onCreated(await projectClient.integration.createAPIKey({ ...(key.trim() ? { key: key.trim() } : {}), name: name.trim(), actor_id: actorID.trim(), role_key: roleKey.trim(), scopes: list(scopes), ...(expiresAt ? { expires_at: new Date(expiresAt).toISOString() } : {}) })) } catch (cause) { setError(cause); setSubmitting(false) } }
  return <Dialog title="签发 API Key" onClose={onClose}><form onSubmit={submit}><div className="editor-fields"><Field label="Key"><Input value={key} onChange={(event) => setKey(event.target.value)} /><small>留空由 Integration 生成稳定 Key。</small></Field><Field label="名称"><Input value={name} onChange={(event) => setName(event.target.value)} /></Field><Field label="Actor ID" required><Input required value={actorID} onChange={(event) => setActorID(event.target.value)} /></Field><Field label="Role Key" required><Input required value={roleKey} onChange={(event) => setRoleKey(event.target.value)} /></Field><Field label="Scopes" required><textarea required value={scopes} onChange={(event) => setScopes(event.target.value)} /></Field><Field label="过期时间"><Input type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} /></Field><div className="integration-test-note"><KeyRound /><span>Scope 仍会与 Actor 当前 Identity 权限取交集；API Key 不能扩大用户实际权限。</span></div>{error != null && <FailureNotice cause={error} compact />}</div><Footer onClose={onClose} submitting={submitting} label="签发凭据" /></form></Dialog>
}

function CredentialDialog({ credential, onClose }: { credential: IntegrationAPIKeyCredential; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  return <Dialog title="一次性 API Token" onClose={onClose}><div className="editor-fields integration-credential-body"><div className="credential-secret"><span>仅本次显示</span><code>{credential.token}</code><small>关闭后无法再次读取；如果丢失，请轮换凭据。</small><button type="button" aria-label="复制 Token" onClick={() => void navigator.clipboard.writeText(credential.token).then(() => setCopied(true))}>{copied ? <Check /> : <Copy />}</button></div><div className="integration-credential-facts"><span>Key<strong>{credential.api_key.key}</strong></span><span>Actor<strong>{credential.api_key.actor_id}</strong></span><span>Role<strong>{credential.api_key.role_key}</strong></span></div></div><footer className="integration-dialog-footer"><Button onClick={onClose}>我已安全保存</Button></footer></Dialog>
}

function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) { return <AccessibleDialog ariaLabel={title} onClose={onClose}><header><div><p className="page-eyebrow">domainry-integration</p><h2>{title}</h2></div><Button variant="ghost" size="icon" aria-label="关闭对话框" onClick={onClose}><X /></Button></header>{children}</AccessibleDialog> }
function Field({ label, required = false, wide = false, children }: { label: string; required?: boolean; wide?: boolean; children: ReactNode }) { return <label className={`form-field${wide ? " field-wide" : ""}`}><span>{label}{required && <em>必填</em>}</span>{children}</label> }
function Footer({ onClose, submitting, label }: { onClose: () => void; submitting: boolean; label: string }) { return <footer><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button type="submit" disabled={submitting}>{submitting ? "正在提交…" : label}</Button></footer> }
function Notice({ tone, children, onClose }: { tone: "success" | "danger"; children: ReactNode; onClose: () => void }) { return <div className={`notice ${tone}`}>{tone === "success" ? <Check /> : <AlertCircle />}{children}<button aria-label="关闭" onClick={onClose}><X /></button></div> }
function Empty({ icon, title, detail }: { icon: ReactNode; title: string; detail: string }) { return <SurfaceState tone="empty" icon={icon} title={title} description={detail} /> }
function Loading() { return <SurfaceState tone="loading" title="正在读取 Integration 治理事实" /> }
function has(session: IdentitySession, permission: string) { return (session.permissions ?? []).some((value) => value.split(";", 1)[0] === permission) }
function list(value: string) { return Array.from(new Set(value.split(/[\n,]/).map((item) => item.trim()).filter(Boolean))) }
function objectJSON(value: string, label: string): SourceRecord { const parsed: unknown = JSON.parse(value); if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(`${label}必须是 JSON 对象`); return parsed as SourceRecord }
function formatDate(value?: string) { if (!value) return "—"; const date = new Date(value); return Number.isNaN(date.getTime()) ? value : date.toLocaleString("zh-CN", { dateStyle: "short", timeStyle: "short" }) }
function statusLabel(value: string) { return ({ active: "启用", disabled: "停用", pending: "待处理", completed: "已完成", failed: "失败" } as Record<string, string>)[value] ?? value }
