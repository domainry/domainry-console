import { type FormEvent, type ReactNode, useEffect, useMemo, useState } from "react"
import { Check, Fingerprint, KeyRound, Plus, RefreshCw, ShieldCheck, Users, X } from "lucide-react"

import type { IdentitySession } from "@/auth-client"
import { AccessibleDialog } from "@/components/AccessibleDialog"
import { FailureNotice, SurfaceState } from "@/components/SurfaceState"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { projectClient, type IdentityAuthProvider, type IdentityAuthProviderRoleMapping, type IdentityAuthProviderSetup, type IdentityEnterpriseDomain, type IdentityLoginPolicy, type SourceRecord } from "@/project-client"

type ProviderDraft = {
  key: string
  label: string
  type: "oidc" | "saml"
  issuer: string
  authURL: string
  tokenURL: string
  userInfoURL: string
  clientID: string
  clientSecret: string
  redirectURL: string
  scope: string
  autoCreateUsers: boolean
  defaultRoleKey: string
  roleMappings: string
}

const emptyDraft: ProviderDraft = {
  key: "",
  label: "",
  type: "oidc",
  issuer: "",
  authURL: "",
  tokenURL: "",
  userInfoURL: "",
  clientID: "",
  clientSecret: "",
  redirectURL: "",
  scope: "openid profile email",
  autoCreateUsers: false,
  defaultRoleKey: "",
  roleMappings: "[]",
}

export function IdentityPage({ session }: { session: IdentitySession }) {
  const [providers, setProviders] = useState<IdentityAuthProvider[]>([])
  const [roles, setRoles] = useState<SourceRecord[]>([])
  const [checks, setChecks] = useState<Record<string, IdentityAuthProviderSetup>>({})
  const [loginPolicy, setLoginPolicy] = useState<IdentityLoginPolicy | null>(null)
  const [localPasswordEnabled, setLocalPasswordEnabled] = useState(true)
  const [requireMFAWhenEnrolled, setRequireMFAWhenEnrolled] = useState(false)
  const [domains, setDomains] = useState<IdentityEnterpriseDomain[]>([])
  const [domain, setDomain] = useState("")
  const [editing, setEditing] = useState<IdentityAuthProvider | null | undefined>(undefined)
  const [submitting, setSubmitting] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const canSetup = has(session, "auth.providers.setup")
  const canReadPolicy = has(session, "identity.login_policy.get")
  const canPublishPolicy = has(session, "identity.login_policy.publish")
  const canListDomains = has(session, "identity.enterprise_domains.list")
  const canCreateDomain = has(session, "identity.enterprise_domains.create")
  const canVerifyDomain = has(session, "identity.enterprise_domains.verify")

  async function load() {
    setLoading(true); setError(null)
    try {
      const [nextProviders, nextRoles, nextPolicy, nextDomains] = await Promise.all([
        projectClient.identity.authProviders.list(),
        projectClient.roles(),
        canReadPolicy ? projectClient.identity.loginPolicy.get() : Promise.resolve(null),
        canListDomains ? projectClient.identity.enterpriseDomains.list() : Promise.resolve([]),
      ])
      setProviders(nextProviders)
      setRoles(nextRoles)
      setLoginPolicy(nextPolicy)
      if (nextPolicy) {
        setLocalPasswordEnabled(nextPolicy.local_password_enabled)
        setRequireMFAWhenEnrolled(nextPolicy.require_mfa_when_enrolled)
      }
      setDomains(nextDomains)
      const setupEntries = await Promise.all(nextProviders
        .filter((provider) => provider.type === "oidc" || provider.type === "saml")
        .map(async (provider) => [provider.key, await projectClient.identity.authProviders.check(provider.key)] as const))
      setChecks(Object.fromEntries(setupEntries))
    } catch (cause) {
      setError(cause)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [])

  const enterpriseProviders = useMemo(() => providers.filter((provider) => provider.type === "oidc" || provider.type === "saml"), [providers])
  const enabled = enterpriseProviders.filter((provider) => provider.enabled).length
  const jit = enterpriseProviders.filter((provider) => provider.enabled && provider.auto_create_users).length

  async function publishLoginPolicy(event: FormEvent) {
    event.preventDefault()
    if (!loginPolicy) return
    setSubmitting(true); setError(null); setNotice("")
    try {
      const next = await projectClient.identity.loginPolicy.publish({
        local_password_enabled: localPasswordEnabled,
        require_mfa_when_enrolled: requireMFAWhenEnrolled,
        expected_revision: loginPolicy.revision,
      })
      setLoginPolicy(next)
      setNotice(`登录策略修订 ${next.revision} 已发布`)
    } catch (cause) {
      setError(cause)
    } finally {
      setSubmitting(false)
    }
  }

  async function createDomain(event: FormEvent) {
    event.preventDefault()
    if (!domain.trim()) return
    setSubmitting(true); setError(null); setNotice("")
    try {
      const created = await projectClient.identity.enterpriseDomains.create(domain.trim())
      setDomain("")
      setDomains((current) => [created, ...current.filter((item) => item.domain_id !== created.domain_id)])
      setNotice(`已为 ${created.domain} 创建 DNS 验证挑战`)
    } catch (cause) {
      setError(cause)
    } finally {
      setSubmitting(false)
    }
  }

  async function verifyDomain(item: IdentityEnterpriseDomain) {
    setSubmitting(true); setError(null); setNotice("")
    try {
      const verified = await projectClient.identity.enterpriseDomains.verify(item.domain_id)
      setDomains((current) => current.map((candidate) => candidate.domain_id === verified.domain_id ? verified : candidate))
      setNotice(`${verified.domain} 验证状态：${domainStatus(verified.status)}`)
    } catch (cause) {
      setError(cause)
    } finally {
      setSubmitting(false)
    }
  }

  return <div className="page-stack identity-page">
    <header className="page-heading"><div><p className="page-eyebrow">Identity Authentication Authority</p><h1>身份认证</h1><p>OIDC、SAML、JIT 和登录入口由 Identity 持有。Console 只编辑脱敏配置，不保存 Provider Secret，也不实现第二套登录策略。</p></div><div className="heading-actions"><Button variant="outline" onClick={() => void load()} disabled={loading}><RefreshCw />刷新</Button>{canSetup && <Button onClick={() => setEditing(null)}><Plus />新增企业登录</Button>}</div></header>
    <div className="owner-strip"><span><Check />权威数据源</span><code>domainry-identity</code><span className="owner-status">登录流与配置实时生效</span></div>
    {notice && <div className="notice success"><Check />{notice}<button aria-label="关闭" onClick={() => setNotice("")}><X /></button></div>}
    {error != null && <FailureNotice cause={error} action={() => void load()} actionLabel="重试" />}

    <section className="identity-metrics" aria-label="身份认证摘要">
      <IdentityMetric icon={<Fingerprint />} label="企业登录" value={`${enabled} 个已启用`} note={`${enterpriseProviders.length} 个 OIDC / SAML 配置`} />
      <IdentityMetric icon={<Users />} label="JIT 建号" value={`${jit} 个来源`} note="仅对明确启用的 Provider 生效" />
      <IdentityMetric icon={<ShieldCheck />} label="本地 MFA" value="TOTP 可用" note="用户自助绑定，管理员可撤销因子" />
      <IdentityMetric icon={<KeyRound />} label="SCIM 2.0" value="受管凭据" note="Service Users 可创建、轮换和吊销专用 Token" />
    </section>

    <section className="catalog-section"><header><div><p className="page-eyebrow">Enterprise login</p><h2>OIDC / SAML 登录源</h2><p>只有配置检查通过并由 Identity 标记为启用的 Provider 才会进入登录入口。</p></div><span className="table-total">{enterpriseProviders.length} 个</span></header>
      <div className="data-region" aria-busy={loading}>{loading ? <Loading /> : enterpriseProviders.length ? <table className="data-table"><thead><tr><th>登录源</th><th>协议</th><th>Issuer / SSO</th><th>JIT</th><th>默认角色</th><th>检查结果</th><th>更新时间</th><th className="actions-column">操作</th></tr></thead><tbody>{enterpriseProviders.map((provider) => { const check = checks[provider.key]; return <tr key={provider.key}><td data-label="登录源"><strong>{provider.label || provider.key}</strong><small className="table-description mono">{provider.key}</small></td><td data-label="协议"><span className="status-label status-neutral">{provider.type.toUpperCase()}</span></td><td data-label="Issuer / SSO" className="mono">{provider.issuer || provider.auth_url || "—"}</td><td data-label="JIT">{provider.auto_create_users ? "启用" : "关闭"}</td><td data-label="默认角色" className="mono">{provider.default_role_key || "—"}</td><td data-label="检查结果"><span className={`status-label status-${provider.enabled ? "active" : "pending"}`}>{provider.enabled ? "可登录" : setupStatus(check?.status)}</span></td><td data-label="更新时间">{formatDate(provider.updated_at)}</td><td data-label="操作" className="row-actions">{canSetup && <Button variant="outline" size="sm" onClick={() => setEditing(provider)}>配置</Button>}</td></tr> })}</tbody></table> : <SurfaceState tone="empty" icon={<Fingerprint />} title="还没有企业登录源" description="可以添加一个 OIDC 或 SAML Provider；本地密码登录不会因此自动关闭。" action={canSetup ? () => setEditing(null) : undefined} actionLabel="添加第一个登录源" />}</div>
    </section>

    <div className="identity-governance-grid">
      <section className="catalog-section"><header><div><p className="page-eyebrow">Provisioning</p><h2>SCIM 目录同步</h2></div></header><div className="identity-boundary"><KeyRound /><div><strong>使用受管服务账号凭据</strong><p>在“服务账号”中创建 SCIM 专用凭据。Identity 只接受 Audience <code>domainry-identity-scim</code> 与 Grant <code>identity.scim.provision</code> 的组合，并逐请求检查到期、吊销、账号状态和租户边界。</p></div></div></section>
      <section className="catalog-section"><header><div><p className="page-eyebrow">Login policy</p><h2>MFA 与登录策略</h2><p>策略由 Identity 持久化并用 Revision 防止并发覆盖。</p></div></header>{canReadPolicy && loginPolicy ? <form className="credential-form" onSubmit={publishLoginPolicy}><label className="checkbox-field"><input type="checkbox" checked={localPasswordEnabled} onChange={(event) => setLocalPasswordEnabled(event.target.checked)} /><span><strong>允许本地密码登录</strong><small>关闭后，本地密码入口在验密前直接拒绝；企业登录源不受影响。</small></span></label><label className="checkbox-field"><input type="checkbox" checked={requireMFAWhenEnrolled} onChange={(event) => setRequireMFAWhenEnrolled(event.target.checked)} /><span><strong>已绑定 MFA 的用户必须二次验证</strong><small>仅对已经存在活动 MFA 因子的用户生效。</small></span></label><div className="heading-actions"><span className="table-total">Revision {loginPolicy.revision}</span>{canPublishPolicy && <Button type="submit" disabled={submitting}>{submitting ? "正在发布…" : "发布登录策略"}</Button>}</div></form> : <div className="identity-boundary"><ShieldCheck /><div><strong>没有读取登录策略的权限</strong><p>需要 <code>identity.login_policy.get</code> Capability。</p></div></div>}</section>
    </div>

    <section className="catalog-section"><header><div><p className="page-eyebrow">Verified domains</p><h2>企业域名验证</h2><p>Identity 签发 DNS TXT Challenge；只有有效已验证域名才能进入启用了域约束的 JIT 建号。</p></div><span className="table-total">{domains.length} 个</span></header>{canCreateDomain && <form className="table-toolbar" onSubmit={createDomain}><label className="search-control"><Fingerprint /><Input required value={domain} onChange={(event) => setDomain(event.target.value)} placeholder="example.com" /></label><Button type="submit" disabled={submitting || !domain.trim()}><Plus />创建验证</Button></form>}<div className="data-region">{canListDomains ? domains.length ? <table className="data-table"><thead><tr><th>域名</th><th>状态</th><th>TXT Record</th><th>Challenge 到期</th><th>验证有效期</th><th>操作</th></tr></thead><tbody>{domains.map((item) => <tr key={item.domain_id}><td data-label="域名"><strong>{item.domain}</strong></td><td data-label="状态"><span className={`status-label status-${item.status === "verified" ? "active" : "pending"}`}>{domainStatus(item.status)}</span></td><td data-label="TXT Record"><code>{item.dns_record_name}</code><small className="table-description mono">{item.dns_record_value}</small></td><td data-label="Challenge 到期">{formatDate(item.challenge_expires_at)}</td><td data-label="验证有效期">{formatDate(item.verified_until)}</td><td data-label="操作">{canVerifyDomain && <Button variant="outline" size="sm" disabled={submitting} onClick={() => void verifyDomain(item)}>立即验证</Button>}</td></tr>)}</tbody></table> : <SurfaceState tone="empty" icon={<Fingerprint />} title="还没有企业域名" description="创建 DNS Challenge 后，将 TXT 记录配置到域名解析，再执行验证。" /> : <SurfaceState tone="empty" icon={<ShieldCheck />} title="没有企业域名读取权限" description="需要 identity.enterprise_domains.list Capability。" />}</div></section>
    {editing !== undefined && <ProviderDialog provider={editing} roles={roles} onClose={() => setEditing(undefined)} onSaved={(result) => { setEditing(undefined); setNotice(`${result.provider.label || result.provider.key} 已保存，状态：${setupStatus(result.setup_check.status)}`); void load() }} />}
  </div>
}

function ProviderDialog({ provider, roles, onClose, onSaved }: { provider: IdentityAuthProvider | null; roles: SourceRecord[]; onClose: () => void; onSaved: (result: { provider: IdentityAuthProvider; setup_check: IdentityAuthProviderSetup; effective: boolean }) => void }) {
  const [draft, setDraft] = useState<ProviderDraft>(() => provider ? providerDraft(provider) : emptyDraft)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const existing = provider !== null

  async function submit(event: FormEvent) {
    event.preventDefault(); setSubmitting(true); setError(null)
    try {
      const roleMappings = parseRoleMappings(draft.roleMappings)
      onSaved(await projectClient.identity.authProviders.save(draft.key, {
        label: draft.label,
        type: draft.type,
        issuer: draft.issuer,
        auth_url: draft.authURL,
        token_url: draft.type === "oidc" ? draft.tokenURL : undefined,
        userinfo_url: draft.type === "oidc" ? draft.userInfoURL : undefined,
        client_id: draft.clientID,
        client_secret: draft.clientSecret || undefined,
        redirect_url: draft.redirectURL,
        scope: draft.type === "oidc" ? draft.scope : undefined,
        auto_create_users: draft.autoCreateUsers,
        default_role_key: draft.defaultRoleKey,
        role_mappings: roleMappings,
      }))
    } catch (cause) {
      setError(cause)
    } finally {
      setSubmitting(false)
    }
  }

  return <AccessibleDialog ariaLabel={existing ? `配置 ${provider.label || provider.key}` : "新增企业登录源"} className="editor-dialog identity-provider-dialog" onClose={onClose}><header><div><p className="page-eyebrow">Identity Source Configuration</p><h2>{existing ? `配置 ${provider.label || provider.key}` : "新增企业登录源"}</h2></div><Button variant="ghost" size="icon" aria-label="关闭对话框" onClick={onClose}><X /></Button></header><form onSubmit={submit}><div className="editor-fields identity-provider-fields"><label className="form-field"><span>Provider Key<em>必填</em></span><Input required pattern="[a-z][a-z0-9_-]{1,63}" disabled={existing} value={draft.key} onChange={(event) => setDraft({ ...draft, key: event.target.value.toLowerCase() })} placeholder="corp_oidc" /></label><label className="form-field"><span>显示名称<em>必填</em></span><Input required value={draft.label} onChange={(event) => setDraft({ ...draft, label: event.target.value })} placeholder="企业统一登录" /></label><label className="form-field"><span>协议</span><select disabled={existing} value={draft.type} onChange={(event) => setDraft({ ...draft, type: event.target.value as ProviderDraft["type"] })}><option value="oidc">OIDC</option><option value="saml">SAML 2.0</option></select></label><label className="form-field"><span>{draft.type === "saml" ? "IdP Entity ID / Issuer" : "Issuer"}<em>必填</em></span><Input required value={draft.issuer} onChange={(event) => setDraft({ ...draft, issuer: event.target.value })} placeholder="https://id.example.com" /></label><label className="form-field"><span>{draft.type === "saml" ? "IdP SSO URL" : "Authorization URL"}<em>必填</em></span><Input required type="url" value={draft.authURL} onChange={(event) => setDraft({ ...draft, authURL: event.target.value })} /></label>{draft.type === "oidc" && <><label className="form-field"><span>Token URL<em>必填</em></span><Input required type="url" value={draft.tokenURL} onChange={(event) => setDraft({ ...draft, tokenURL: event.target.value })} /></label><label className="form-field"><span>UserInfo URL</span><Input type="url" value={draft.userInfoURL} onChange={(event) => setDraft({ ...draft, userInfoURL: event.target.value })} /></label></>}<label className="form-field"><span>{draft.type === "saml" ? "SP Entity ID / Audience" : "Client ID"}<em>必填</em></span><Input required value={draft.clientID} onChange={(event) => setDraft({ ...draft, clientID: event.target.value })} /></label><label className="form-field field-wide"><span>{draft.type === "saml" ? "IdP 签名证书 PEM" : `Client Secret${existing ? "（留空保留现值）" : ""}`}<em>{existing ? "" : "必填"}</em></span>{draft.type === "saml" ? <textarea required={!existing} value={draft.clientSecret} onChange={(event) => setDraft({ ...draft, clientSecret: event.target.value })} placeholder={existing ? "留空保留已加密证书" : "-----BEGIN CERTIFICATE-----"} /> : <Input required={!existing} type="password" autoComplete="new-password" value={draft.clientSecret} onChange={(event) => setDraft({ ...draft, clientSecret: event.target.value })} />}</label><label className="form-field field-wide"><span>{draft.type === "saml" ? "Assertion Consumer URL" : "Redirect URL"}<em>必填</em></span><Input required type="url" value={draft.redirectURL} onChange={(event) => setDraft({ ...draft, redirectURL: event.target.value })} /></label>{draft.type === "oidc" && <label className="form-field field-wide"><span>Scope<em>必填</em></span><Input required value={draft.scope} onChange={(event) => setDraft({ ...draft, scope: event.target.value })} /></label>}<label className="checkbox-field field-wide"><input type="checkbox" checked={draft.autoCreateUsers} onChange={(event) => setDraft({ ...draft, autoCreateUsers: event.target.checked })} /><span><strong>允许 JIT 创建用户</strong><small>只在外部断言验证成功后创建；角色仍由下方默认值或 Claim 映射约束。</small></span></label><label className="form-field"><span>JIT 默认角色</span><select value={draft.defaultRoleKey} onChange={(event) => setDraft({ ...draft, defaultRoleKey: event.target.value })}><option value="">不自动授权</option>{roles.map((role) => <option key={String(role.id)} value={String(role.key)}>{String(role.name || role.label || role.key)}</option>)}</select></label><label className="form-field field-wide"><span>Claim → Role 映射 JSON</span><textarea value={draft.roleMappings} onChange={(event) => setDraft({ ...draft, roleMappings: event.target.value })} placeholder='[{"claim":"groups","match":"engineering","role_key":"engineer"}]' /></label></div>{error != null && <FailureNotice cause={error} compact />}<footer><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button type="submit" disabled={submitting}>{submitting ? "正在验证并保存…" : "保存并执行配置检查"}</Button></footer></form></AccessibleDialog>
}

function providerDraft(provider: IdentityAuthProvider): ProviderDraft {
  return {
    ...emptyDraft,
    key: provider.key,
    label: provider.label,
    type: provider.type === "saml" ? "saml" : "oidc",
    issuer: provider.issuer ?? "",
    authURL: provider.auth_url ?? "",
    tokenURL: provider.token_url ?? "",
    userInfoURL: provider.userinfo_url ?? "",
    clientID: provider.client_id ?? "",
    redirectURL: provider.redirect_url ?? "",
    scope: provider.scope ?? "openid profile email",
    autoCreateUsers: provider.auto_create_users === true,
    defaultRoleKey: provider.default_role_key ?? "",
    roleMappings: JSON.stringify(provider.role_mappings ?? [], null, 2),
  }
}

function parseRoleMappings(value: string): IdentityAuthProviderRoleMapping[] {
  const parsed: unknown = JSON.parse(value || "[]")
  if (!Array.isArray(parsed)) throw new Error("Claim 映射必须是 JSON 数组")
  return parsed.map((item) => {
    if (!item || typeof item !== "object") throw new Error("Claim 映射项必须是对象")
    const record = item as Record<string, unknown>
    const mapping = { claim: String(record.claim ?? "").trim(), match: String(record.match ?? "").trim(), role_key: String(record.role_key ?? "").trim() }
    if (!mapping.claim || !mapping.match || !mapping.role_key) throw new Error("每条 Claim 映射都需要 claim、match 和 role_key")
    return mapping
  })
}

function IdentityMetric({ icon, label, value, note }: { icon: ReactNode; label: string; value: string; note: string }) { return <div><span>{icon}{label}</span><strong>{value}</strong><small>{note}</small></div> }
function Loading() { return <SurfaceState tone="loading" title="正在读取企业登录源" /> }
function setupStatus(value?: string) { return ({ configured: "配置通过", configured_manual_provider_review_required: "需人工验证", blocked_missing_configuration: "缺少配置", remote_check_failed: "远端检查失败", provider_adapter_unavailable: "适配器不可用" } as Record<string, string>)[value ?? ""] ?? value ?? "待检查" }
function domainStatus(value: string) { return ({ pending: "待验证", verified: "已验证", expired: "已过期" } as Record<string, string>)[value] ?? value }
function formatDate(value?: string) { if (!value) return "—"; const parsed = new Date(value); return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" }).format(parsed) }
function has(session: IdentitySession, permission: string) { return (session.permissions ?? []).some((value) => value.split(";", 1)[0] === permission) }
