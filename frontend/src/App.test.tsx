import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import App from "./App"

vi.mock("./web-device", () => ({
  ensureWebDevice: vi.fn(async () => ({ id: "test-device" })),
}))

const loginSession = {
  session_id: "session-1",
  tenant_id: "tenant-1",
  access_token: "token-1",
  default_role: "administrator",
  roles: [
    { role_id: "role-admin", key: "administrator", label: "管理员" },
    { role_id: "role-engineer", key: "engineer", label: "工程师" },
  ],
  user: { user_id: "user-1", name: "测试管理员" },
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe("runnable frontend foundation", () => {
  it("consumes one-time Tenant selection and atomically switches the live enterprise session", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = []
    const memberships = [
      { tenant_id: "tenant-north", user_id: "user-north", label: "北方企业", default_role: "engineer", role_keys: ["engineer"] },
      { tenant_id: "tenant-south", user_id: "user-south", label: "南方企业", default_role: "administrator", role_keys: ["administrator"] },
    ]
    let tenantSelections = 0
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      requests.push({ url, init })
      if (url.endsWith("/api/auth/refresh")) return new Response("{}", { status: 401 })
      if (url.endsWith("/api/auth/login")) return Response.json({
        status: "tenant_selection_required",
        tenant_memberships: memberships,
        expires_at: "2030-01-01T00:00:00Z",
      })
      if (url.endsWith("/api/auth/session/tenant")) {
        tenantSelections += 1
        const tenantID = JSON.parse(String(init?.body)).tenant_id as string
        return Response.json({
          ...loginSession,
          session_id: `session-${tenantSelections}`,
          tenant_id: tenantID,
          access_token: tenantID === "tenant-north" ? "token-north" : "token-south",
          tenant_memberships: memberships,
        })
      }
      if (url.endsWith("/api/project/status")) return Response.json({ project_key: "domainry_console", project_name: "Domainry Console", status: "ready" })
      if (url.endsWith("/api/console/overview")) return Response.json({ counts: {}, external_sources: [] })
      return new Response("{}", { status: 404 })
    }))
    const user = userEvent.setup()
    render(<App />)

    await screen.findByRole("heading", { name: "登录 Domainry" })
    await user.type(screen.getByLabelText("登录账号"), "multi@example.com")
    await user.type(screen.getByLabelText("密码"), "secret")
    await user.click(screen.getByRole("button", { name: "登录" }))

    expect(await screen.findByRole("heading", { name: "选择企业" })).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: /北方企业/ }))
    expect(await screen.findByRole("button", { name: "切换企业，当前 北方企业" })).toBeInTheDocument()

    const selectionRequests = requests.filter(({ url }) => url.endsWith("/api/auth/session/tenant"))
    expect(JSON.parse(String(selectionRequests[0]?.init?.body))).toEqual({ tenant_id: "tenant-north" })
    expect(new Headers(selectionRequests[0]?.init?.headers).has("Authorization")).toBe(false)

    await user.click(screen.getByRole("button", { name: "切换企业，当前 北方企业" }))
    await user.click(screen.getByRole("button", { name: /南方企业/ }))
    expect(await screen.findByRole("button", { name: "切换企业，当前 南方企业" })).toBeInTheDocument()

    const switchRequests = requests.filter(({ url }) => url.endsWith("/api/auth/session/tenant"))
    expect(JSON.parse(String(switchRequests[1]?.init?.body))).toEqual({ tenant_id: "tenant-south" })
    expect(new Headers(switchRequests[1]?.init?.headers).get("Authorization")).toBe("Bearer token-north")
  })

  it("logs in through Identity and exposes working shell controls", async () => {
    const requests: string[] = []
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      requests.push(url)
      if (url.endsWith("/api/auth/refresh")) return new Response("{}", { status: 401 })
      if (url.endsWith("/api/auth/login")) return Response.json(loginSession)
      if (url.endsWith("/api/project/status")) return Response.json({ project_key: "domainry_console", project_name: "Domainry Console", status: "ready" })
      if (url.endsWith("/api/console/overview")) return Response.json({ counts: {}, external_sources: [] })
      if (url.endsWith("/api/auth/logout")) return new Response(null, { status: 204 })
      return new Response("{}", { status: 404 })
    }))
    const user = userEvent.setup()
    render(<App />)

    await screen.findByRole("heading", { name: "登录 Domainry" })
    await user.type(screen.getByLabelText("登录账号"), "admin@example.com")
    await user.type(screen.getByLabelText("密码"), "secret")
    await user.click(screen.getByRole("button", { name: "登录" }))

    expect(await screen.findByRole("heading", { name: "组织与职业能力的共同控制面" })).toBeInTheDocument()
    expect(await screen.findByText("已连接 Domainry Console")).toBeInTheDocument()
    const commandTrigger = screen.getByRole("button", { name: /搜索页面与能力/ })
    await user.click(commandTrigger)
    const commandInput = screen.getByRole("textbox", { name: "搜索页面、能力和企业资产" })
    await waitFor(() => expect(commandInput).toHaveFocus())
    expect(screen.getByRole("status")).toHaveTextContent("输入关键词搜索")
    await user.keyboard("{ArrowDown}")
    expect(screen.getByRole("button", { name: /企业总览/ })).toHaveFocus()
    await user.keyboard("{Escape}")
    await waitFor(() => expect(commandTrigger).toHaveFocus())
    const navigation = screen.getByRole("button", { name: "打开导航" })
    await user.click(navigation)
    expect(navigation).toHaveAttribute("aria-expanded", "true")
    const accountMenu = screen.getByRole("button", { name: "用户菜单" })
    await user.click(accountMenu)
    const securityItem = screen.getByRole("menuitem", { name: "账号安全" })
    await waitFor(() => expect(securityItem).toHaveFocus())
    await user.keyboard("{ArrowDown}")
    expect(screen.getByRole("menuitem", { name: "退出登录" })).toHaveFocus()
    await user.keyboard("{Escape}")
    await waitFor(() => expect(accountMenu).toHaveFocus())
    await user.click(accountMenu)
    await user.click(screen.getByRole("menuitem", { name: "退出登录" }))
    await waitFor(() => expect(screen.getByRole("heading", { name: "登录 Domainry" })).toBeInTheDocument())
    expect(requests).toEqual(expect.arrayContaining(["/api/auth/refresh", "/api/auth/login", "/api/project/status", "/api/auth/logout"]))
  })

  it("forces the initial password change through the authenticated Identity endpoint", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = []
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      requests.push({ url, init })
      if (url.endsWith("/api/auth/refresh")) return new Response("{}", { status: 401 })
      if (url.endsWith("/api/auth/login")) return Response.json({ ...loginSession, must_change_password: true })
      if (url.endsWith("/api/auth/change-password")) return Response.json({ ...loginSession, must_change_password: false })
      if (url.endsWith("/api/project/status")) return Response.json({ project_key: "domainry_console", project_name: "Domainry Console", status: "ready" })
      if (url.endsWith("/api/console/overview")) return Response.json({ counts: {}, external_sources: [] })
      return new Response("{}", { status: 404 })
    }))
    const user = userEvent.setup()
    render(<App />)

    await screen.findByRole("heading", { name: "登录 Domainry" })
    await user.type(screen.getByLabelText("登录账号"), "admin@example.com")
    await user.type(screen.getByLabelText("密码"), "Initial@2026")
    await user.click(screen.getByRole("button", { name: "登录" }))

    expect(await screen.findByRole("heading", { name: "首次登录，请更新密码" })).toBeInTheDocument()
    await user.type(screen.getByLabelText("当前初始化密码"), "Initial@2026")
    await user.type(screen.getByLabelText("新密码", { exact: true }), "Changed@2026")
    await user.type(screen.getByLabelText("确认新密码"), "Changed@2026")
    await user.click(screen.getByRole("button", { name: "更新密码并继续" }))

    expect(await screen.findByRole("heading", { name: "组织与职业能力的共同控制面" })).toBeInTheDocument()
    const change = requests.find(({ url }) => url.endsWith("/api/auth/change-password"))
    expect(change?.init?.method).toBe("POST")
    expect(new Headers(change?.init?.headers).get("Authorization")).toBe("Bearer token-1")
    expect(new Headers(change?.init?.headers).get("X-Tenant-ID")).toBe("tenant-1")
    expect(new Headers(change?.init?.headers).get("Idempotency-Key")).toMatch(/^product-password-change-/)
    expect(JSON.parse(String(change?.init?.body))).toEqual({ current_password: "Initial@2026", new_password: "Changed@2026" })
    const status = requests.find(({ url }) => url.endsWith("/api/project/status"))
    expect(new Headers(status?.init?.headers).get("Authorization")).toBe("Bearer token-1")
    expect(new Headers(status?.init?.headers).get("X-Tenant-ID")).toBe("tenant-1")
  })

  it("keeps the forced-password gate local until valid input and offers a real logout escape", async () => {
    const requests: string[] = []
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      requests.push(url)
      if (url.endsWith("/api/auth/refresh")) return new Response("{}", { status: 401 })
      if (url.endsWith("/api/auth/login")) return Response.json({ ...loginSession, must_change_password: true })
      if (url.endsWith("/api/auth/logout")) return new Response(null, { status: 204 })
      return new Response("{}", { status: 404 })
    }))
    const user = userEvent.setup()
    render(<App />)

    await screen.findByRole("heading", { name: "登录 Domainry" })
    await user.type(screen.getByLabelText("登录账号"), "admin@example.com")
    await user.type(screen.getByLabelText("密码"), "Initial@2026")
    await user.click(screen.getByRole("button", { name: "登录" }))

    const nextPassword = await screen.findByLabelText("新密码", { exact: true })
    await user.type(screen.getByLabelText("当前初始化密码"), "Initial@2026")
    await user.type(nextPassword, "short")
    await user.type(screen.getByLabelText("确认新密码"), "different")
    await user.click(screen.getByRole("button", { name: "更新密码并继续" }))

    expect(await screen.findByRole("alert")).toHaveTextContent("两次输入的新密码不一致")
    expect(requests.some((url) => url.endsWith("/api/auth/change-password"))).toBe(false)
    await user.click(screen.getByRole("button", { name: "显示新密码" }))
    expect(nextPassword).toHaveAttribute("type", "text")
    await user.click(screen.getByRole("button", { name: "退出登录" }))
    expect(await screen.findByRole("heading", { name: "登录 Domainry" })).toBeInTheDocument()
    expect(requests.some((url) => url.endsWith("/api/auth/logout"))).toBe(true)
  })

  it("shows a recoverable Runtime connection failure and retries from the rendered control", async () => {
    let statusAttempts = 0
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith("/api/auth/refresh")) return Response.json(loginSession)
      if (url.endsWith("/api/project/status")) {
        statusAttempts += 1
        if (statusAttempts === 1) return Response.json({
          code: "runtime.unavailable",
          message: "Runtime 暂不可用",
          request_id: "request-runtime-1",
        }, { status: 503 })
        return Response.json({ project_key: "domainry_console", project_name: "Domainry Console", status: "ready" })
      }
      if (url.endsWith("/api/console/overview")) return Response.json({ counts: {}, external_sources: [] })
      return new Response("{}", { status: 404 })
    }))
    const user = userEvent.setup()
    render(<App />)

    expect(await screen.findByRole("alert")).toHaveTextContent("Runtime 暂不可用")
    await user.click(screen.getByRole("button", { name: "重试" }))
    expect(await screen.findByText("已连接 Domainry Console")).toBeInTheDocument()
    expect(statusAttempts).toBe(2)
  })
})
