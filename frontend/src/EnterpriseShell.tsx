import { type FormEvent, type KeyboardEvent as ReactKeyboardEvent, useEffect, useMemo, useRef, useState } from "react"
import { Bell, Building2, Check, ChevronDown, Command, Copy, Database, LogOut, Menu, Search, ShieldCheck, UserRound, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AccessibleDialog } from "@/components/AccessibleDialog"
import { FailureNotice } from "@/components/SurfaceState"
import { authClient, type IdentitySession, type IdentityTenantMembership, type TOTPResult } from "@/auth-client"
import { accessibleNavigation, navigationItem, type NavigationItem } from "@/navigation"
import { OverviewPage } from "@/pages/OverviewPage"
import { OwnerCollectionPage, sourcePageExists } from "@/pages/OwnerCollectionPage"
import { AccessDeniedPage, PlannedOwnerPage } from "@/pages/PlannedOwnerPage"
import { ConsoleResourcePage, resourceDescriptors } from "@/pages/ConsoleResourcePage"
import { BudgetsPage, ModelsPage, SecretsPage, UsageLedgerPage } from "@/pages/SourceControlPages"
import { BlueprintsPage, EnvironmentsPage, RepositoriesPage, SessionsPage } from "@/pages/CodeControlPages"
import { MembersPage, OrganizationsPage } from "@/pages/IdentityManagementPages"
import { RolesPage } from "@/pages/RolesPage"
import { GuardPage } from "@/pages/GuardPage"
import { AccessPoliciesPage } from "@/pages/AccessPoliciesPage"
import { IntegrationsPage } from "@/pages/IntegrationsPage"
import { AutomationsPage } from "@/pages/AutomationsPage"
import { DeliveryPage } from "@/pages/DeliveryPage"
import { AnalyticsPage } from "@/pages/AnalyticsPage"
import { KnowledgePage } from "@/pages/KnowledgePage"
import { LifecyclePage } from "@/pages/LifecyclePage"
import { AuditPage } from "@/pages/AuditPage"
import { IdentityPage } from "@/pages/IdentityPage"
import { searchEnterpriseAssets, type EnterpriseAssetSearchResult } from "@/project-client"

function currentRoute() {
  return window.location.hash.replace(/^#\/?/, "").split("?", 1)[0] || "overview"
}

function permissionKeys(session: IdentitySession) {
  return (session.permissions ?? []).map((permission) => permission.split(";", 1)[0])
}

const resourceAliases: Record<string, string> = {
  "rules-skills": "asset-bindings",
  plugins: "asset-bindings",
  "mcp-servers": "asset-bindings",
}

const navigationFocusableSelector = [
  "button:not([disabled])",
  "[href]",
  "[tabindex]:not([tabindex='-1'])",
].join(",")

export function EnterpriseShell({
  session,
  onSessionChanged,
  onLogout,
}: {
  session: IdentitySession
  onSessionChanged: (session: IdentitySession) => void
  onLogout: () => Promise<void>
}) {
  const [route, setRoute] = useState(currentRoute)
  const [navigationOpen, setNavigationOpen] = useState(false)
  const [compactNavigation, setCompactNavigation] = useState(() => typeof window.matchMedia === "function" && window.matchMedia("(max-width: 899px)").matches)
  const [commandOpen, setCommandOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [securityOpen, setSecurityOpen] = useState(false)
  const [tenantOpen, setTenantOpen] = useState(false)
  const [tenantSwitching, setTenantSwitching] = useState("")
  const [tenantError, setTenantError] = useState<unknown>(null)
  const [query, setQuery] = useState("")
  const [assetResults, setAssetResults] = useState<EnterpriseAssetSearchResult[]>([])
  const [assetSearching, setAssetSearching] = useState(false)
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set(["企业概览"]))
  const commandInput = useRef<HTMLInputElement>(null)
  const commandResults = useRef<HTMLDivElement>(null)
  const menuToggle = useRef<HTMLButtonElement>(null)
  const navigation = useRef<HTMLElement>(null)
  const accountTrigger = useRef<HTMLButtonElement>(null)
  const accountPopover = useRef<HTMLDivElement>(null)
  const groups = useMemo(() => accessibleNavigation(session.default_role, session.permissions), [session.default_role, session.permissions])
  const items = useMemo(() => groups.flatMap((group) => group.items), [groups])
  const current = navigationItem(route) ?? navigationItem("overview")!
  const displayName = session.user.name || session.user.email || "当前用户"
  const roles = roleSummary(session)
  const tenantMemberships = session.tenant_memberships ?? []
  const currentTenant = tenantMemberships.find((membership) => membership.tenant_id === session.tenant_id)
  const tenantLabel = currentTenant?.label || session.tenant_id
  const mobileItems = ["overview", "sessions", "guard", "notifications"]
    .map((key) => items.find((item) => item.key === key))
    .filter((item): item is NavigationItem => Boolean(item))

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return
    const media = window.matchMedia("(max-width: 899px)")
    const update = () => {
      setCompactNavigation(media.matches)
      if (!media.matches) setNavigationOpen(false)
    }
    update()
    media.addEventListener("change", update)
    return () => media.removeEventListener("change", update)
  }, [])

  useEffect(() => {
    if (!compactNavigation || !navigationOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    const frame = window.requestAnimationFrame(() => {
      navigation.current?.querySelector<HTMLElement>(navigationFocusableSelector)?.focus()
    })
    function containFocus(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault()
        setNavigationOpen(false)
        return
      }
      if (event.key !== "Tab" || !navigation.current) return
      const focusable = Array.from(navigation.current.querySelectorAll<HTMLElement>(navigationFocusableSelector))
        .filter((element) => element.offsetParent !== null)
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener("keydown", containFocus)
    return () => {
      window.cancelAnimationFrame(frame)
      document.removeEventListener("keydown", containFocus)
      document.body.style.overflow = previousOverflow
      menuToggle.current?.focus()
    }
  }, [compactNavigation, navigationOpen])

  useEffect(() => {
    const activeGroup = groups.find((group) => group.items.some((item) => item.key === route))
    if (!activeGroup) return
    setExpandedGroups((currentGroups) => currentGroups.has(activeGroup.label) ? currentGroups : new Set([...currentGroups, activeGroup.label]))
  }, [groups, route])

  useEffect(() => {
    const updateRoute = () => {
      setRoute(currentRoute())
      setNavigationOpen(false)
      window.scrollTo({ top: 0 })
    }
    window.addEventListener("hashchange", updateRoute)
    return () => window.removeEventListener("hashchange", updateRoute)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        setCommandOpen(true)
      }
      if (event.key === "Escape") setCommandOpen(false)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  useEffect(() => {
    if (!accountOpen) return
    const frame = window.requestAnimationFrame(() => accountPopover.current?.querySelector<HTMLElement>("[role='menuitem']")?.focus())
    const menuItems = () => Array.from(accountPopover.current?.querySelectorAll<HTMLElement>("[role='menuitem']:not([disabled])") ?? [])
    function closeAccountMenu(restoreFocus: boolean) {
      setAccountOpen(false)
      if (restoreFocus) window.requestAnimationFrame(() => accountTrigger.current?.focus())
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault()
        closeAccountMenu(true)
        return
      }
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return
      const items = menuItems()
      if (!items.length) return
      event.preventDefault()
      const current = items.indexOf(document.activeElement as HTMLElement)
      const next = event.key === "Home" ? 0
        : event.key === "End" ? items.length - 1
          : event.key === "ArrowDown" ? (current + 1 + items.length) % items.length
            : (current - 1 + items.length) % items.length
      items[next]?.focus()
    }
    function onPointerDown(event: PointerEvent) {
      if (!(event.target instanceof Node)) return
      if (accountTrigger.current?.contains(event.target) || accountPopover.current?.contains(event.target)) return
      closeAccountMenu(false)
    }
    function onFocusIn(event: FocusEvent) {
      if (!(event.target instanceof Node)) return
      if (accountTrigger.current?.contains(event.target) || accountPopover.current?.contains(event.target)) return
      closeAccountMenu(false)
    }
    document.addEventListener("keydown", onKeyDown)
    document.addEventListener("pointerdown", onPointerDown)
    document.addEventListener("focusin", onFocusIn)
    return () => {
      window.cancelAnimationFrame(frame)
      document.removeEventListener("keydown", onKeyDown)
      document.removeEventListener("pointerdown", onPointerDown)
      document.removeEventListener("focusin", onFocusIn)
    }
  }, [accountOpen])

  useEffect(() => {
    if (commandOpen) window.setTimeout(() => commandInput.current?.focus(), 0)
    else { setQuery(""); setAssetResults([]); setAssetSearching(false) }
  }, [commandOpen])

  useEffect(() => {
    const normalized = query.trim()
    if (!commandOpen || normalized.length < 2) { setAssetResults([]); setAssetSearching(false); return }
    let active = true
    setAssetSearching(true)
    const timer = window.setTimeout(() => {
      void searchEnterpriseAssets(normalized, items.map((item) => item.key))
        .then((results) => { if (active) setAssetResults(results) })
        .finally(() => { if (active) setAssetSearching(false) })
    }, 220)
    return () => { active = false; window.clearTimeout(timer) }
  }, [commandOpen, items, query])

  function navigate(key: string) {
    window.location.hash = key
    setCommandOpen(false)
    setNavigationOpen(false)
  }

  function closeSecurity() {
    setSecurityOpen(false)
    window.requestAnimationFrame(() => accountTrigger.current?.focus())
  }

  async function switchTenant(membership: IdentityTenantMembership) {
    if (membership.tenant_id === session.tenant_id) return
    setTenantSwitching(membership.tenant_id)
    setTenantError(null)
    try {
      onSessionChanged(await authClient.selectTenant(membership.tenant_id, session))
      setTenantOpen(false)
    } catch (cause) {
      setTenantError(cause)
    } finally {
      setTenantSwitching("")
    }
  }

  function toggleGroup(label: string) {
    setExpandedGroups((currentGroups) => {
      const next = new Set(currentGroups)
      if (next.has(label)) next.delete(label)
      else next.add(label)
      return next
    })
  }

  function focusCommandResult(direction: 1 | -1, current?: HTMLButtonElement) {
    const buttons = Array.from(commandResults.current?.querySelectorAll<HTMLButtonElement>("button:not([disabled])") ?? [])
    if (!buttons.length) return
    const currentIndex = current ? buttons.indexOf(current) : -1
    const nextIndex = currentIndex < 0
      ? direction > 0 ? 0 : buttons.length - 1
      : (currentIndex + direction + buttons.length) % buttons.length
    buttons[nextIndex]?.focus()
  }

  function onCommandInputKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return
    event.preventDefault()
    focusCommandResult(event.key === "ArrowDown" ? 1 : -1)
  }

  function onCommandResultKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault()
      focusCommandResult(event.key === "ArrowDown" ? 1 : -1, event.currentTarget)
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault()
      const buttons = Array.from(commandResults.current?.querySelectorAll<HTMLButtonElement>("button:not([disabled])") ?? [])
      buttons[event.key === "Home" ? 0 : buttons.length - 1]?.focus()
    }
  }

  const commandItems = items.filter((item) => !query.trim() || `${item.label} ${item.sourceOwner}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))

  return (
    <div className="enterprise-shell">
      <aside
        ref={navigation}
        id="primary-navigation"
        className={navigationOpen ? "enterprise-sidebar is-open" : "enterprise-sidebar"}
        aria-label="企业控制台导航"
        aria-hidden={compactNavigation && !navigationOpen ? true : undefined}
        aria-modal={compactNavigation && navigationOpen ? true : undefined}
        inert={compactNavigation && !navigationOpen ? true : undefined}
        role={compactNavigation && navigationOpen ? "dialog" : undefined}
      >
        <div className="sidebar-brand"><span className="brand-mark">D</span><div><strong>Domainry</strong><small>Enterprise Console</small></div><Button className="sidebar-close" variant="ghost" size="icon" aria-label="关闭导航" onClick={() => setNavigationOpen(false)}><X /></Button></div>
        {tenantMemberships.length > 1
          ? <button type="button" className="enterprise-switcher" aria-label={`切换企业，当前 ${tenantLabel}`} onClick={() => { setTenantError(null); setTenantOpen(true) }}><span><Building2 /></span><div><strong>{tenantLabel}</strong><small>{roles} · {session.tenant_id}</small></div><ChevronDown /></button>
          : <div className="enterprise-switcher" aria-label="当前企业与全部有效角色"><span><Building2 /></span><div><strong>{tenantLabel}</strong><small>{roles} · {session.tenant_id}</small></div></div>}
        <nav className="sidebar-scroll">
          {groups.map((group) => { const expanded = expandedGroups.has(group.label); return <section className="navigation-group" key={group.label}><button type="button" className="navigation-group-trigger" aria-expanded={expanded} onClick={() => toggleGroup(group.label)}><span>{group.label}</span><ChevronDown /></button>{expanded && <div className="navigation-group-links">{group.items.map((item) => {
            const Icon = item.icon
            return <a key={item.key} href={`#${item.key}`} aria-current={route === item.key ? "page" : undefined}><Icon /><span>{item.label}</span>{item.status === "planned" && <small>规划</small>}</a>
          })}</div>}</section> })}
        </nav>
        <div className="sidebar-footer"><span className="connection-dot" /><div><strong>Console 在线</strong><small>单进程 · :31800</small></div></div>
      </aside>

      {navigationOpen && <button type="button" className="navigation-scrim" aria-label="关闭导航" onClick={() => setNavigationOpen(false)} />}

      <div className="enterprise-main">
        <header className="enterprise-topbar">
          <Button ref={menuToggle} className="menu-toggle" variant="ghost" size="icon" aria-label="打开导航" aria-controls="primary-navigation" aria-expanded={navigationOpen} onClick={() => setNavigationOpen(true)}><Menu /></Button>
          <div className="breadcrumb"><span>{tenantLabel}</span><strong>{current.label}</strong></div>
          <button className="command-trigger" type="button" onClick={() => setCommandOpen(true)}><Search /><span>搜索页面与能力</span><kbd>⌘ K</kbd></button>
          <div className="topbar-actions">
            <Button variant="ghost" size="icon" aria-label="打开通知中心" onClick={() => navigate("notifications")}><Bell /></Button>
            <div className="account-menu">
              <button ref={accountTrigger} className="account-trigger" type="button" aria-label="用户菜单" aria-haspopup="menu" aria-controls="account-popover" aria-expanded={accountOpen} onClick={() => setAccountOpen((open) => !open)}><span>{displayName.slice(0, 1).toUpperCase()}</span><div><strong>{displayName}</strong><small>{roles}</small></div><ChevronDown /></button>
              {accountOpen && <div ref={accountPopover} id="account-popover" className="account-popover" role="menu" aria-label="用户操作"><div role="presentation"><UserRound /><span><strong>{displayName}</strong><small>{session.user.email ?? session.user.user_id}</small></span></div><button type="button" role="menuitem" onClick={() => { setAccountOpen(false); setSecurityOpen(true) }}><ShieldCheck />账号安全</button><button type="button" role="menuitem" className="is-danger" onClick={() => void onLogout()}><LogOut />退出登录</button></div>}
            </div>
          </div>
        </header>
        <main className={`enterprise-content${route === "knowledge" ? " enterprise-content-native" : ""}`}>{renderPage(route, session, navigate, items.some((item) => item.key === route))}</main>
      </div>

      <nav className="mobile-taskbar" aria-label="移动端快捷导航">
        {mobileItems.map((item) => { const Icon = item.icon; return <a key={item.key} href={`#${item.key}`} aria-current={route === item.key ? "page" : undefined}><Icon /><span>{item.label}</span></a> })}
        <button type="button" aria-label="打开全部导航" aria-controls="primary-navigation" aria-expanded={navigationOpen} onClick={() => setNavigationOpen(true)}><Menu /><span>全部</span></button>
      </nav>

      {commandOpen && <AccessibleDialog ariaLabel="命令搜索" backdropClassName="command-backdrop" className="command-dialog" onClose={() => setCommandOpen(false)}><label><Command /><input ref={commandInput} aria-label="搜索页面、能力和企业资产" aria-controls="command-search-results" aria-describedby="command-search-status" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={onCommandInputKeyDown} placeholder="搜索页面、能力和企业资产" /><kbd>ESC</kbd></label><p id="command-search-status" className="sr-only" role="status" aria-live="polite">{assetSearching ? "正在查询企业资产" : query.trim() ? `找到 ${commandItems.length + assetResults.length} 个结果` : "输入关键词搜索"}</p><div ref={commandResults} id="command-search-results" className="command-results">{commandItems.length > 0 && <h3>页面与能力</h3>}{commandItems.map((item) => { const Icon = item.icon; return <button key={item.key} type="button" onKeyDown={onCommandResultKeyDown} onClick={() => navigate(item.key)}><span><Icon /></span><div><strong>{item.label}</strong><small>{item.sourceOwner}</small></div>{item.status === "planned" && <em>规划</em>}</button> })}{query.trim().length >= 2 && <h3>企业资产{assetSearching ? " · 正在查询 Source Owner" : ""}</h3>}{assetResults.map((item) => <button key={`${item.source_owner}.${item.kind}.${item.id}`} type="button" onKeyDown={onCommandResultKeyDown} onClick={() => { window.location.hash = `${item.route}?asset=${encodeURIComponent(item.id)}`; setCommandOpen(false) }}><span><Database /></span><div><strong>{item.label}</strong><small>{item.kind} · {item.source_owner}{item.description ? ` · ${item.description}` : ""}</small></div>{item.status && <em>{item.status}</em>}</button>)}{!assetSearching && !commandItems.length && !assetResults.length && <p>{query.trim().length < 2 ? "输入至少两个字符搜索企业资产" : "当前授权范围内没有匹配结果"}</p>}</div></AccessibleDialog>}
      {tenantOpen && <AccessibleDialog ariaLabel="切换企业" className="editor-dialog tenant-switch-dialog" onClose={() => setTenantOpen(false)}><header><div><p className="page-eyebrow">Enterprise Context</p><h2>切换企业</h2></div><Button variant="ghost" size="icon" aria-label="关闭对话框" onClick={() => setTenantOpen(false)}><X /></Button></header><p className="muted">切换会原子撤销当前逻辑 Session，并为目标企业签发新的 Session、角色与权限。</p>{tenantError != null && <FailureNotice cause={tenantError} />}<div className="tenant-membership-list">{tenantMemberships.map((membership) => { const active = membership.tenant_id === session.tenant_id; return <button key={membership.tenant_id} type="button" disabled={active || Boolean(tenantSwitching)} aria-current={active ? "true" : undefined} onClick={() => void switchTenant(membership)}><span><Building2 /></span><div><strong>{membership.label}</strong><small>{tenantMembershipRoles(membership)} · {membership.tenant_id}</small></div>{active ? <Check /> : tenantSwitching === membership.tenant_id ? <span className="loading-dot" /> : <ChevronDown />}</button> })}</div></AccessibleDialog>}
      {securityOpen && <AccountSecurityDialog session={session} onClose={closeSecurity} />}
    </div>
  )
}

function AccountSecurityDialog({ session, onClose }: { session: IdentitySession; onClose: () => void }) {
  const [status, setStatus] = useState<TOTPResult | null>(null)
  const [enrollment, setEnrollment] = useState<TOTPResult | null>(null)
  const [currentPassword, setCurrentPassword] = useState("")
  const [code, setCode] = useState("")
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    void authClient.totp(session, { operation: "status" })
      .then(setStatus)
      .catch((cause) => setError(cause))
  }, [session])

  async function enroll(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true); setError(null); setNotice("")
    try {
      setEnrollment(await authClient.totp(session, { operation: "enroll", current_password: currentPassword }))
      setCurrentPassword("")
    } catch (cause) {
      setError(cause)
    } finally {
      setSubmitting(false)
    }
  }

  async function confirm(event: FormEvent) {
    event.preventDefault()
    if (!enrollment?.state) return
    setSubmitting(true); setError(null)
    try {
      const result = await authClient.totp(session, { operation: "confirm", state: enrollment.state, code })
      setStatus(result); setEnrollment(null); setCode(""); setNotice("验证码应用已绑定")
    } catch (cause) {
      setError(cause)
    } finally {
      setSubmitting(false)
    }
  }

  async function disable(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true); setError(null); setNotice("")
    try {
      const result = await authClient.totp(session, { operation: "disable", current_password: currentPassword, code })
      setStatus(result); setCurrentPassword(""); setCode(""); setNotice("验证码应用已解绑")
    } catch (cause) {
      setError(cause)
    } finally {
      setSubmitting(false)
    }
  }

  return <AccessibleDialog ariaLabel="账号安全" className="editor-dialog security-dialog" onClose={onClose}><header><div><p className="page-eyebrow">Identity Security</p><h2>账号安全</h2></div><Button variant="ghost" size="icon" aria-label="关闭对话框" onClick={onClose}><X /></Button></header><div className="security-status"><span className={`status-label status-${status?.enabled ? "active" : "disabled"}`}>{status ? status.enabled ? "验证码应用已绑定" : "验证码应用未绑定" : "正在读取状态"}</span><p>Identity 使用 RFC 6238 六位动态码。设置密钥只在本次绑定流程显示，Console 不保存副本。</p></div>{notice && <div className="notice success" role="status"><Check />{notice}</div>}{error != null && <FailureNotice cause={error} />}{status && !status.enabled && !enrollment && <form onSubmit={enroll}><div className="editor-fields"><label className="form-field"><span>当前密码</span><Input type="password" autoComplete="current-password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></label></div><footer><Button variant="outline" type="button" onClick={onClose}>取消</Button><Button type="submit" disabled={submitting}>{submitting ? "正在验证…" : "开始绑定"}</Button></footer></form>}{enrollment && <form onSubmit={confirm}><div className="editor-fields"><div className="totp-secret"><span>设置密钥</span><code>{enrollment.setup_key}</code><Button variant="outline" size="sm" type="button" onClick={() => void navigator.clipboard.writeText(enrollment.setup_key ?? "")}><Copy />复制</Button><small>在苹果“密码”或兼容验证码应用中添加此密钥，然后输入当前动态码完成确认。绑定将在 {enrollment.expires_at ? new Date(enrollment.expires_at).toLocaleTimeString("zh-CN") : "5 分钟内"}过期。</small></div><label className="form-field"><span>六位动态码</span><Input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} /></label></div><footer><Button variant="outline" type="button" onClick={() => setEnrollment(null)}>重新开始</Button><Button type="submit" disabled={submitting || code.length !== 6}>{submitting ? "正在确认…" : "确认绑定"}</Button></footer></form>}{status?.enabled && <form onSubmit={disable}><div className="editor-fields"><label className="form-field"><span>当前密码</span><Input type="password" autoComplete="current-password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></label><label className="form-field"><span>六位动态码</span><Input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} /></label></div><footer><Button variant="outline" type="button" onClick={onClose}>取消</Button><Button variant="destructive" type="submit" disabled={submitting || code.length !== 6}>{submitting ? "正在解绑…" : "解绑验证码应用"}</Button></footer></form>}</AccessibleDialog>
}

function renderPage(route: string, session: IdentitySession, navigate: (key: string) => void, accessible: boolean) {
  if (route === "overview") return <OverviewPage onNavigate={navigate} />
  if (!accessible) return <AccessDeniedPage />
  if (route === "models") return <ModelsPage canWrite={canManageSources(session)} />
  if (route === "budgets") return <BudgetsPage canWrite={canManageSources(session)} />
  if (route === "usage") return <UsageLedgerPage />
  if (route === "secrets") return <SecretsPage canWrite={canManageSources(session)} />
  if (route === "repositories") return <RepositoriesPage />
  if (route === "blueprints") return <BlueprintsPage />
  if (route === "environments") return <EnvironmentsPage />
  if (route === "sessions") return <SessionsPage session={session} />
  if (route === "organizations") return <OrganizationsPage session={session} />
  if (route === "members") return <MembersPage session={session} />
  if (route === "roles") return <RolesPage session={session} />
  if (route === "identity") return <IdentityPage session={session} />
  if (route === "service-users") return <MembersPage session={session} serviceAccounts />
  if (route === "guard") return <GuardPage permissions={session.permissions ?? []} />
  if (route === "access-policies") return <AccessPoliciesPage session={session} />
  if (route === "integrations") return <IntegrationsPage session={session} />
  if (route === "automations") return <AutomationsPage session={session} />
  if (route === "deployment") return <DeliveryPage />
  if (route === "analytics") return <AnalyticsPage onNavigate={navigate} />
  if (route === "knowledge") return <KnowledgePage session={session} />
  if (route === "lifecycle") return <LifecyclePage session={session} />
  if (route === "audit") return <AuditPage session={session} />
  const resourceKey = resourceAliases[route] ?? route
  if (resourceKey in resourceDescriptors) return <ConsoleResourcePage resourceKey={resourceKey} canWrite={canWriteResource(session, resourceKey)} canAdminister={canAdministerResource(session, resourceKey)} />
  if (sourcePageExists(route)) return <OwnerCollectionPage pageKey={route} permissions={session.permissions ?? []} />
  const item = navigationItem(route) ?? navigationItem("overview")!
  return <PlannedOwnerPage item={item} />
}

function canManageSources(session: IdentitySession) {
  return permissionKeys(session).includes("enterprise_setting.update")
}

function canWriteResource(session: IdentitySession, resourceKey: string) {
  const objectKey = ({ devices: "device_registration", "role-modules": "role_module_release", "client-policies": "client_policy", "enterprise-settings": "enterprise_setting", "asset-bindings": "asset_binding", "code-message-bindings": "code_message_binding" } as Record<string, string>)[resourceKey]
  return permissionKeys(session).some((permission) => permission === `${objectKey}.create` || permission === `${objectKey}.update` || permission === `${objectKey}.delete`)
}

function canAdministerResource(session: IdentitySession, resourceKey: string) {
  const objectKey = ({ devices: "device_registration", "role-modules": "role_module_release", "client-policies": "client_policy", "enterprise-settings": "enterprise_setting", "asset-bindings": "asset_binding", "code-message-bindings": "code_message_binding" } as Record<string, string>)[resourceKey]
  const isConsoleAdministrator = (session.roles ?? []).some((role) => role.key === "console_administrator")
  return isConsoleAdministrator && permissionKeys(session).includes(`${objectKey}.update`)
}

function roleLabel(role: string) {
  return ({ console_administrator: "企业管理员", engineer: "工程师", support: "客服", sales: "销售", executive: "管理者" } as Record<string, string>)[role] ?? role
}

function roleSummary(session: IdentitySession) {
  const labels = (session.roles ?? [])
    .map((role) => role.label?.trim() || roleLabel(role.key))
    .filter((label, index, values) => label && values.indexOf(label) === index)
  return labels.length ? labels.join("、") : roleLabel(session.default_role)
}

function tenantMembershipRoles(membership: IdentityTenantMembership) {
  const labels = (membership.role_keys ?? []).map(roleLabel)
  return labels.length ? labels.join("、") : membership.default_role ? roleLabel(membership.default_role) : "已授权成员"
}
