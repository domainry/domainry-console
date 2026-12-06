import { FormEvent, useEffect, useState } from "react"
import { Building2, ChevronDown } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ConfirmationProvider } from "@/components/ConfirmationDialog"

import {
  authClient,
  IdentityChallengeRequired,
  IdentityError,
  IdentityTenantSelectionRequired,
  type IdentityProvider,
  type IdentityProviderChallenge,
  type IdentitySession,
  type IdentityTenantMembership,
} from "./auth-client"
import { EnterpriseShell } from "./EnterpriseShell"
import { projectClient, type IntegrationOAuthAuthorizationSession } from "./project-client"
import { ensureWebDevice } from "./web-device"

type OAuthCallbackPayload = { state: string; code?: string; error?: string }
type IdentityCallbackPayload = { state: string; code?: string; error?: string }
type IdentityProviderLoginState = { provider: string; state: string; returnURL: string }

const IDENTITY_PROVIDER_LOGIN_KEY = "domainry.identity.provider_login"

let capturedOAuthCallback: OAuthCallbackPayload | null | undefined
let oauthCallbackCompletion: Promise<IntegrationOAuthAuthorizationSession> | null = null
let capturedIdentityCallback: IdentityCallbackPayload | null | undefined
let identityCallbackCompletion: Promise<IdentitySession> | null = null

function identityReturnURL() {
  return `${window.location.origin}/auth/callback`
}

function identityCallbackPayload() {
  if (capturedIdentityCallback !== undefined) return capturedIdentityCallback
  const query = new URLSearchParams(window.location.search)
  const state = query.get("state")?.trim() ?? ""
  const code = query.get("code")?.trim() ?? ""
  const error = query.get("error")?.trim() ?? ""
  capturedIdentityCallback = state ? { state, ...(code ? { code } : {}), ...(error ? { error } : {}) } : null
  const referrer = document.createElement("meta")
  referrer.name = "referrer"
  referrer.content = "no-referrer"
  document.head.append(referrer)
  window.history.replaceState(null, "", "/")
  return capturedIdentityCallback
}

function completeIdentityCallback(payload: IdentityCallbackPayload) {
  identityCallbackCompletion ??= (async () => {
    const serialized = window.sessionStorage.getItem(IDENTITY_PROVIDER_LOGIN_KEY)
    window.sessionStorage.removeItem(IDENTITY_PROVIDER_LOGIN_KEY)
    if (!serialized) throw new Error("企业登录状态已失效，请重新发起登录")
    let pending: IdentityProviderLoginState
    try {
      pending = JSON.parse(serialized) as IdentityProviderLoginState
    } catch {
      throw new Error("企业登录状态无效，请重新发起登录")
    }
    if (!pending.provider || pending.state !== payload.state || pending.returnURL !== identityReturnURL()) {
      throw new Error("企业登录状态不匹配，请重新发起登录")
    }
    if (payload.error) throw new Error(`企业身份提供方拒绝了登录：${payload.error}`)
    if (!payload.code) throw new Error("企业登录回调缺少一次性授权码")
    return authClient.exchangeAuthorizationCode(payload.code, pending.returnURL)
  })()
  return identityCallbackCompletion
}

function oauthCallbackPayload() {
  if (capturedOAuthCallback !== undefined) return capturedOAuthCallback
  const query = new URLSearchParams(window.location.search)
  const state = query.get("state")?.trim() ?? ""
  const code = query.get("code")?.trim() ?? ""
  const error = query.get("error")?.trim() ?? ""
  capturedOAuthCallback = state ? { state, ...(code ? { code } : {}), ...(error ? { error } : {}) } : null
  const referrer = document.createElement("meta")
  referrer.name = "referrer"
  referrer.content = "no-referrer"
  document.head.append(referrer)
  window.history.replaceState(null, "", `${window.location.pathname}#integrations`)
  return capturedOAuthCallback
}

function completeOAuthCallback(payload: OAuthCallbackPayload) {
  oauthCallbackCompletion ??= projectClient.integration.completeOAuthAuthorization(payload)
  return oauthCallbackCompletion
}

type AuthState =
  | { kind: "loading" }
  | { kind: "anonymous"; message?: string }
  | { kind: "tenant-selection"; memberships: IdentityTenantMembership[]; expiresAt: string }
  | { kind: "authenticated"; session: IdentitySession }

function LoginPage({
  initialMessage,
  onAuthenticated,
  onTenantSelection,
}: {
  initialMessage?: string
  onAuthenticated: (session: IdentitySession) => void
  onTenantSelection: (selection: IdentityTenantSelectionRequired) => void
}) {
  const [login, setLogin] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [providerSubmitting, setProviderSubmitting] = useState("")
  const [providers, setProviders] = useState<IdentityProvider[]>([])
  const [challenge, setChallenge] = useState<IdentityProviderChallenge | null>(null)
  const [verificationCode, setVerificationCode] = useState("")
  const [error, setError] = useState(initialMessage ?? "")

  useEffect(() => {
    let active = true
    void authClient.providers()
      .then((values) => {
        if (active) setProviders(values.filter((provider) => provider.type !== "password" && provider.key !== "local"))
      })
      .catch(() => undefined)
    return () => { active = false }
  }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!login.trim() || !password) {
      setError("请输入登录账号和密码")
      return
    }
    setSubmitting(true)
    setError("")
    try {
      onAuthenticated(await authClient.login(login.trim(), password))
    } catch (cause) {
      if (cause instanceof IdentityChallengeRequired) {
        setChallenge(cause.challenge)
        setVerificationCode("")
      } else if (cause instanceof IdentityTenantSelectionRequired) {
        onTenantSelection(cause)
      } else {
        setError(cause instanceof Error ? cause.message : "登录失败，请稍后重试")
      }
    } finally {
      setSubmitting(false)
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault()
    if (!challenge || !verificationCode.trim()) {
      setError("请输入身份验证码")
      return
    }
    setSubmitting(true)
    setError("")
    try {
      onAuthenticated(await authClient.verifyProvider(challenge.provider, challenge.state, verificationCode.trim()))
    } catch (cause) {
      if (cause instanceof IdentityChallengeRequired) setChallenge(cause.challenge)
      else if (cause instanceof IdentityTenantSelectionRequired) onTenantSelection(cause)
      else setError(cause instanceof Error ? cause.message : "身份验证失败，请重新输入验证码")
    } finally {
      setSubmitting(false)
    }
  }

  async function startProvider(provider: IdentityProvider) {
    setProviderSubmitting(provider.key)
    setError("")
    try {
      const returnURL = identityReturnURL()
      const providerChallenge = await authClient.startProvider(provider.key, returnURL)
      if (!providerChallenge.auth_url) throw new Error(`${provider.label || provider.key} 没有返回可用的授权地址`)
      const authorizationURL = new URL(providerChallenge.auth_url)
      if ((authorizationURL.protocol !== "https:" && authorizationURL.protocol !== "http:") || authorizationURL.username || authorizationURL.password) {
        throw new Error(`${provider.label || provider.key} 返回了不安全的授权地址`)
      }
      window.sessionStorage.setItem(IDENTITY_PROVIDER_LOGIN_KEY, JSON.stringify({
        provider: provider.key,
        state: providerChallenge.state,
        returnURL,
      } satisfies IdentityProviderLoginState))
      window.location.assign(authorizationURL.href)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法发起企业登录")
      setProviderSubmitting("")
    }
  }

  return (
    <main className="login-page">
      <aside className="login-story" aria-label="产品介绍">
        <span className="product-mark" aria-hidden="true">D</span>
        <p className="eyebrow">Domainry Console</p>
        <h1>一套身份，连接每一种职业环境。</h1>
        <p>从工程研发开始，把组织、角色、设备与通知统一在同一个可信控制面。</p>
      </aside>
      <section className="login-panel" aria-labelledby="login-title">
        <form className="login-card" onSubmit={challenge ? verify : submit}>
          <div>
            <p className="eyebrow">安全入口</p>
            <h2 id="login-title">{challenge ? "完成身份验证" : "登录 Domainry"}</h2>
            <p className="muted">{challenge ? `请输入 ${challenge.provider} 提供的验证码。` : "进入你被授权的职业模块和跨端工作环境。"}</p>
          </div>
          {error && <p className="error-banner" role="alert">{error}</p>}
          {challenge ? <label>
            <span>身份验证码</span>
            <Input autoFocus inputMode="numeric" autoComplete="one-time-code" value={verificationCode} onChange={(event) => setVerificationCode(event.target.value.trim())} />
            {challenge.masked_destination && <small className="muted">验证码已发送到 {challenge.masked_destination}</small>}
          </label> : <>
            <label>
              <span>登录账号</span>
              <Input autoComplete="username" value={login} onChange={(event) => setLogin(event.target.value)} />
            </label>
            <label>
              <span>密码</span>
              <span className="password-field">
                <Input
                  autoComplete="current-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowPassword((visible) => !visible)}>
                  {showPassword ? "隐藏" : "显示"}
                </Button>
              </span>
            </label>
          </>}
          <Button type="submit" disabled={submitting}>
            {submitting ? "正在验证…" : challenge ? "验证并登录" : "登录"}
          </Button>
          {challenge && <Button type="button" variant="outline" onClick={() => { setChallenge(null); setVerificationCode(""); setError("") }}>返回密码登录</Button>}
          {!challenge && providers.length > 0 && <div className="provider-login">
            <div><span>或使用企业身份登录</span></div>
            {providers.map((provider) => <Button key={provider.key} type="button" variant="outline" disabled={Boolean(providerSubmitting)} onClick={() => void startProvider(provider)}>
              {providerSubmitting === provider.key ? "正在跳转…" : provider.label || provider.key}
            </Button>)}
          </div>}
        </form>
      </section>
    </main>
  )
}

function TenantSelectionPage({
  memberships,
  expiresAt,
  onAuthenticated,
}: {
  memberships: IdentityTenantMembership[]
  expiresAt: string
  onAuthenticated: (session: IdentitySession) => void
}) {
  const [submitting, setSubmitting] = useState("")
  const [error, setError] = useState("")

  async function selectTenant(membership: IdentityTenantMembership) {
    setSubmitting(membership.tenant_id)
    setError("")
    try {
      onAuthenticated(await authClient.selectTenant(membership.tenant_id))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法进入所选企业")
      setSubmitting("")
    }
  }

  return (
    <main className="login-page">
      <aside className="login-story" aria-label="企业选择说明">
        <span className="product-mark" aria-hidden="true">D</span>
        <p className="eyebrow">Domainry Enterprise</p>
        <h1>选择本次工作的企业。</h1>
        <p>Identity 已完成主体认证；选择只会消费服务端 HttpOnly 一次性凭据，不会把跨企业权限交给浏览器。</p>
      </aside>
      <section className="login-panel" aria-labelledby="tenant-selection-title">
        <div className="login-card tenant-selection-card">
          <div>
            <p className="eyebrow">企业上下文</p>
            <h2 id="tenant-selection-title">选择企业</h2>
            <p className="muted">进入后将获得该企业独立签发的 Session、角色与权限。</p>
          </div>
          {error && <p className="error-banner" role="alert">{error}</p>}
          <div className="tenant-membership-list">
            {memberships.map((membership) => (
              <button
                key={membership.tenant_id}
                type="button"
                disabled={Boolean(submitting)}
                onClick={() => void selectTenant(membership)}
              >
                <span><Building2 /></span>
                <div><strong>{membership.label}</strong><small>{tenantRoleSummary(membership)} · {membership.tenant_id}</small></div>
                <ChevronDown />
              </button>
            ))}
          </div>
          <p className="muted tenant-selection-expiry">本次选择凭据将在 {new Date(expiresAt).toLocaleTimeString("zh-CN")} 过期。</p>
        </div>
      </section>
    </main>
  )
}

function PasswordInput({
  id,
  label,
  autoComplete,
  value,
  onChange,
}: {
  id: string
  label: string
  autoComplete: "current-password" | "new-password"
  value: string
  onChange: (value: string) => void
}) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <span className="password-field">
        <Input
          id={id}
          autoComplete={autoComplete}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={`${visible ? "隐藏" : "显示"}${label}`}
          aria-pressed={visible}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? "隐藏" : "显示"}
        </Button>
      </span>
    </div>
  )
}

function PasswordChangePage({
  session,
  onChanged,
  onLogout,
}: {
  session: IdentitySession
  onChanged: (session: IdentitySession) => void
  onLogout: () => Promise<void>
}) {
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmation, setConfirmation] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!currentPassword || !newPassword) {
      setError("请输入当前密码和新密码")
      return
    }
    if (newPassword !== confirmation) {
      setError("两次输入的新密码不一致")
      return
    }
    if (Array.from(newPassword).length < 8) {
      setError("新密码至少需要 8 个字符")
      return
    }
    if (newPassword === currentPassword) {
      setError("新密码不能与当前密码相同")
      return
    }
    setSubmitting(true)
    setError("")
    try {
      onChanged(await authClient.changePassword(session, currentPassword, newPassword))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "密码更新失败，请检查密码要求后重试")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="login-page">
      <aside className="login-story" aria-label="账号安全说明">
        <span className="product-mark" aria-hidden="true">D</span>
        <p className="eyebrow">Domainry Security</p>
        <h1>先完成账号保护，再连接你的工作环境。</h1>
        <p>密码门禁与产品 Shell 使用同一套身份状态；未完成更新时不会加载任何平台业务数据。</p>
      </aside>
      <section className="login-panel" aria-labelledby="password-change-title">
        <form className="login-card" onSubmit={submit}>
          <div>
            <div className="security-heading">
              <p className="eyebrow">账号安全</p>
              <span className="security-status">必须完成</span>
            </div>
            <h2 id="password-change-title">首次登录，请更新密码</h2>
            <p className="muted">初始化密码只能建立第一次会话。更新成功后，业务工作台才会开放。</p>
          </div>
          <div className="account-context">
            <span>当前账号</span>
            <strong>{session.user.email || session.user.name || session.user.user_id}</strong>
          </div>
          {error && <p className="error-banner" role="alert">{error}</p>}
          <PasswordInput id="current-password" label="当前初始化密码" autoComplete="current-password" value={currentPassword} onChange={setCurrentPassword} />
          <PasswordInput id="new-password" label="新密码" autoComplete="new-password" value={newPassword} onChange={setNewPassword} />
          <PasswordInput id="confirm-password" label="确认新密码" autoComplete="new-password" value={confirmation} onChange={setConfirmation} />
          <div className="password-guidance">
            <strong>密码要求</strong>
            <span>至少 8 个字符，且不能与当前密码相同。部署环境可能执行更严格的规则，最终以后端校验为准。</span>
          </div>
          <div className="form-actions">
            <Button type="submit" disabled={submitting}>{submitting ? "正在更新…" : "更新密码并继续"}</Button>
            <Button type="button" variant="outline" onClick={() => void onLogout()}>退出登录</Button>
          </div>
        </form>
      </section>
    </main>
  )
}

function DeviceGate({
  session,
  onSessionChanged,
  onLogout,
}: {
  session: IdentitySession
  onSessionChanged: (session: IdentitySession) => void
  onLogout: () => Promise<void>
}) {
  const [state, setState] = useState<{ kind: "loading" | "ready" | "error"; message?: string }>({ kind: "loading" })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    setState({ kind: "loading" })
    void ensureWebDevice(session)
      .then(() => { if (active) setState({ kind: "ready" }) })
      .catch((cause) => { if (active) setState({ kind: "error", message: cause instanceof Error ? cause.message : "浏览器设备登记失败" }) })
    return () => { active = false }
  }, [session, attempt])

  if (state.kind === "ready") return <ConfirmationProvider><EnterpriseShell session={session} onSessionChanged={onSessionChanged} onLogout={onLogout} /></ConfirmationProvider>
  if (state.kind === "loading") return <main className="loading-screen" role="status">正在建立浏览器设备身份…</main>
  return <main className="login-page"><section className="login-panel"><div className="login-card"><div><p className="eyebrow">设备身份</p><h2>无法连接当前浏览器</h2><p className="muted">{state.message}</p></div><div className="form-actions"><Button onClick={() => setAttempt((value) => value + 1)}>重新登记</Button><Button variant="outline" onClick={() => void onLogout()}>退出登录</Button></div></div></section></main>
}

function OAuthCallbackPage() {
  const [result, setResult] = useState<IntegrationOAuthAuthorizationSession | null>(null)
  const [error, setError] = useState("")
  const payload = oauthCallbackPayload()

  useEffect(() => {
    if (!payload) { setError("OAuth 回调缺少 state，Integration 未执行凭据交换"); return }
    let active = true
    void completeOAuthCallback(payload)
      .then((value) => { if (active) setResult(value) })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "OAuth 授权回调失败") })
    return () => { active = false }
  }, [payload])

  return <main className="login-page"><section className="login-panel"><div className="login-card"><div><p className="eyebrow">Integration OAuth</p><h2>{result ? result.status === "connected" ? "账号授权已完成" : "账号授权已处理" : error ? "账号授权未完成" : "正在完成账号授权…"}</h2><p className="muted">授权码仅转交给 Integration 完成一次性 PKCE 交换；Console 不保存 Provider Token。</p></div>{result && <div className="account-context"><span>授权状态</span><strong>{result.status}{result.failure_code ? ` · ${result.failure_code}` : ""}</strong></div>}{error && <p className="error-banner" role="alert">{error}</p>}<Button onClick={() => window.location.replace("/#integrations")}>{result ? "返回企业集成" : error ? "返回检查配置" : "请稍候"}</Button></div></section></main>
}

export default function App() {
  const [auth, setAuth] = useState<AuthState>({ kind: "loading" })
  const [identityCallback] = useState(() => window.location.pathname === "/auth/callback")
  const oauthCallback = window.location.pathname === "/integration/oauth/callback"
  if (oauthCallback) oauthCallbackPayload()
  const identityPayload = identityCallback ? identityCallbackPayload() : null

  useEffect(() => {
    let active = true
    const authentication = identityCallback
      ? identityPayload ? completeIdentityCallback(identityPayload) : Promise.reject(new Error("企业登录回调缺少 state"))
      : authClient.refresh()
    void authentication
      .then((session) => { if (active) setAuth({ kind: "authenticated", session }) })
      .catch((error) => {
        if (!active) return
        if (error instanceof IdentityTenantSelectionRequired) {
          setAuth({ kind: "tenant-selection", memberships: error.memberships, expiresAt: error.expiresAt })
          return
        }
        const message = identityCallback
          ? error instanceof Error ? error.message : "企业登录回调失败"
          : error instanceof IdentityError && error.status >= 500 ? error.message : undefined
        setAuth({ kind: "anonymous", message })
      })
    return () => { active = false }
  }, [identityCallback, identityPayload])

  if (auth.kind === "loading") {
    return <main className="loading-screen" role="status">正在恢复会话…</main>
  }
  if (auth.kind === "anonymous") {
    return (
      <LoginPage
        initialMessage={auth.message}
        onAuthenticated={(session) => setAuth({ kind: "authenticated", session })}
        onTenantSelection={(selection) => setAuth({ kind: "tenant-selection", memberships: selection.memberships, expiresAt: selection.expiresAt })}
      />
    )
  }
  if (auth.kind === "tenant-selection") {
    return <TenantSelectionPage memberships={auth.memberships} expiresAt={auth.expiresAt} onAuthenticated={(session) => setAuth({ kind: "authenticated", session })} />
  }
  if (auth.session.must_change_password) {
    return (
      <PasswordChangePage
        session={auth.session}
        onChanged={(session) => setAuth({ kind: "authenticated", session })}
        onLogout={async () => {
          await authClient.logout(auth.session)
          setAuth({ kind: "anonymous" })
        }}
      />
    )
  }
  if (oauthCallback) {
    return <OAuthCallbackPage />
  }
  return <DeviceGate session={auth.session} onSessionChanged={(session) => setAuth({ kind: "authenticated", session })} onLogout={async () => {
    await authClient.logout(auth.session)
    setAuth({ kind: "anonymous" })
  }} />
}

function tenantRoleSummary(membership: IdentityTenantMembership) {
  const roles = membership.role_keys?.map(tenantRoleLabel).filter(Boolean) ?? []
  return roles.length ? roles.join("、") : membership.default_role ? tenantRoleLabel(membership.default_role) : "已授权成员"
}

function tenantRoleLabel(role: string) {
  return ({ console_administrator: "企业管理员", administrator: "管理员", engineer: "工程师", support: "客服", sales: "销售", executive: "管理者" } as Record<string, string>)[role] ?? role
}
