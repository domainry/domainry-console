import { readFileSync } from "node:fs"

import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import App from "./App"

const runtimeOrigin = (process.env.DOMAINRY_RUNTIME_ORIGIN ?? "").replace(/\/$/, "")
const credentialPath = process.env.DOMAINRY_RUNTIME_CREDENTIAL ?? ""

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe.runIf(Boolean(runtimeOrigin && credentialPath))("real Runtime foundation journey", () => {
  it("drives login, mandatory password change, protected ProjectHTTP, refresh, and logout from rendered controls", async () => {
    const credential = JSON.parse(readFileSync(credentialPath, "utf8")) as {
      tenant_id: string
      login_id: string
      initial_password: string
      must_change_password: boolean
    }
    expect(credential.must_change_password).toBe(true)

    const nativeFetch = globalThis.fetch
    const cookies = new Map<string, string>()
    const requests: Array<{ method: string; path: string; headers: Headers }> = []
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = new URL(String(input), runtimeOrigin)
      const headers = new Headers(init.headers)
      if (cookies.size) headers.set("Cookie", [...cookies].map(([key, value]) => `${key}=${value}`).join("; "))
      requests.push({ method: init.method ?? "GET", path: url.pathname, headers: new Headers(headers) })
      const response = await nativeFetch(url, { ...init, headers })
      const setCookies = typeof response.headers.getSetCookie === "function"
        ? response.headers.getSetCookie()
        : (response.headers.get("set-cookie") ? [response.headers.get("set-cookie") as string] : [])
      for (const value of setCookies) {
        const [pair] = value.split(";", 1)
        const separator = pair.indexOf("=")
        if (separator > 0) cookies.set(pair.slice(0, separator).trim(), pair.slice(separator + 1).trim())
      }
      return response
    })

    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole("heading", { name: "登录 Domainry" })
    await user.type(screen.getByLabelText("登录账号"), credential.login_id)
    await user.click(screen.getByLabelText("密码"))
    await user.paste(credential.initial_password)
    await user.click(screen.getByRole("button", { name: "登录" }))

    expect(await screen.findByRole("heading", { name: "首次登录，请更新密码" })).toBeInTheDocument()
    expect(screen.queryByRole("navigation", { name: "企业控制台导航" })).not.toBeInTheDocument()
    expect(requests.some(({ path }) => path === "/api/project/status")).toBe(false)

    await user.click(screen.getByLabelText("当前初始化密码"))
    await user.paste(credential.initial_password)
    await user.type(screen.getByLabelText("新密码", { exact: true }), "Verified@2026!")
    await user.type(screen.getByLabelText("确认新密码"), "Verified@2026!")
    await user.click(screen.getByRole("button", { name: "更新密码并继续" }))

    expect(await screen.findByText(/已连接 Domainry Console/)).toBeInTheDocument()
    const passwordChanges = requests.filter(({ path }) => path === "/api/auth/change-password")
    expect(passwordChanges).toHaveLength(1)
    expect(passwordChanges[0].method).toBe("POST")
    expect(passwordChanges[0].headers.get("Authorization")).toMatch(/^Bearer /)
    expect(passwordChanges[0].headers.get("X-Tenant-ID")).toBe(credential.tenant_id)
    expect(passwordChanges[0].headers.get("Idempotency-Key")).toMatch(/^product-password-change-/)
    const statusRequest = requests.find(({ path }) => path === "/api/project/status")
    expect(statusRequest?.method).toBe("GET")
    expect(statusRequest?.headers.get("Authorization")).toMatch(/^Bearer /)
    expect(statusRequest?.headers.get("X-Tenant-ID")).toBe(credential.tenant_id)

    cleanup()
    render(<App />)
    expect(await screen.findByText(/已连接 Domainry Console/)).toBeInTheDocument()
    expect(requests.filter(({ path }) => path === "/api/auth/refresh").length).toBeGreaterThanOrEqual(2)

    await user.click(screen.getByRole("button", { name: "用户菜单" }))
    await user.click(screen.getByRole("button", { name: "退出登录" }))
    await screen.findByRole("heading", { name: "登录 Domainry" })
    cleanup()
    render(<App />)
    await screen.findByRole("heading", { name: "登录 Domainry" })
    await waitFor(() => expect(requests.some(({ path }) => path === "/api/auth/logout")).toBe(true))
  })
})
