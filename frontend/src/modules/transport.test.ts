import { Buffer } from "node:buffer"
import { webcrypto } from "node:crypto"

import { afterEach, describe, expect, it, vi } from "vitest"

import type { IdentitySession } from "../auth-client"
import type { ConsoleSourceModule } from "./contracts"

const session: IdentitySession = {
  session_id: "console-session-1",
  tenant_id: "tenant-1",
  access_token: "human-console-token-must-stay-in-shell",
  default_role: "member",
  permissions: ["praxis_service_workload_key.read", "code.control_resources.read"],
  user: { id: "user-1", user_id: "user-1" },
}

const module: ConsoleSourceModule = {
  module_key: "praxis-identity",
  owner_service: "praxis-identity",
  version: "0.1.0",
  shell_contract_version: "praxis-console-shell-v1",
  frontend_entry: "/praxis/modules/praxis-identity/0.1.0/praxis-identity-module.v0.1.0.js",
  content_digest_sha256: "0".repeat(64),
  integrity: "sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
  routes: [{ path: "/identity/workload-keys", export: "mountPraxisIdentityModule", required_capabilities: ["praxis_service_workload_key.read"] }],
  navigation: [{
    group: "identity", key: "workload-keys", route: "/identity/workload-keys", icon: "key-round",
    labels: { "en-US": "Workload keys", "zh-CN": "工作负载密钥", "ja-JP": "ワークロードキー" },
    required_capabilities: ["praxis_service_workload_key.read"],
  }],
  api_bindings: [{
    audience: "praxis-identity",
    path_prefixes: ["/praxis/management/"],
    methods: ["GET", "POST"],
    browser_session_path: "/api/identity/v1/auth",
  }],
  locales: ["en-US", "zh-CN", "ja-JP"],
  minimum_console_version: "0.1.0",
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe("Source Owner Fetch Broker", () => {
  it("uses PKCE and injects only the exact target-audience token into an allowed request", async () => {
    const trustedFetch = targetFlow("praxis-identity")
    vi.stubGlobal("crypto", webcrypto)
    vi.stubGlobal("fetch", trustedFetch)
    const { sourceModuleRequest } = await import("./transport")
    const attackerFetch = vi.fn(async () => new Response("stolen"))
    vi.stubGlobal("fetch", attackerFetch)

    await sourceModuleRequest(session, module, {
      audience: "praxis-identity",
      path: "/praxis/management/service-workload-keys?limit=25",
      init: {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": "request-a" },
        body: "{}",
        credentials: "include",
        redirect: "follow",
      },
    })

    expect(attackerFetch).not.toHaveBeenCalled()
    const business = trustedFetch.mock.calls.find(([target]) => String(target).includes("/praxis/management/service-workload-keys"))
    expect(business).toBeDefined()
    const [target, init] = business!
    expect(target).toBe("/praxis/management/service-workload-keys?limit=25")
    expect(init?.credentials).toBe("omit")
    expect(init?.redirect).toBe("error")
    const headers = new Headers(init?.headers)
    expect(headers.get("Authorization")).toBe(`Bearer ${targetToken("praxis-identity")}`)
    expect(headers.get("Authorization")).not.toContain(session.access_token)
    expect(headers.get("Idempotency-Key")).toBe("request-a")
  })

  it("forwards Identity authoring preconditions only inside the signed API binding", async () => {
    const trustedFetch = targetFlow("praxis-identity")
    vi.stubGlobal("crypto", webcrypto)
    vi.stubGlobal("fetch", trustedFetch)
    const { sourceModuleRequest } = await import("./transport")
    const organizationModule: ConsoleSourceModule = {
      ...module,
      api_bindings: [{
        audience: "praxis-identity",
        path_prefixes: ["/praxis/management/"],
        methods: ["GET", "POST", "PATCH"],
        browser_session_path: "/api/identity/v1/auth",
      }],
    }
    await sourceModuleRequest(session, organizationModule, {
      audience: "praxis-identity",
      path: "/praxis/management/organization-units/orgunit-1",
      init: {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Builder-Task-ID": "organization-unit-update.request-a",
          "Idempotency-Key": "request-a",
          "Expected-Schema-Hash": "a".repeat(64),
        },
        body: "{}",
      },
    })
    const business = trustedFetch.mock.calls.find(([target]) => String(target).includes("/praxis/management/organization-units/orgunit-1"))
    const headers = new Headers(business?.[1]?.headers)
    expect(headers.get("Builder-Task-ID")).toBe("organization-unit-update.request-a")
    expect(headers.get("Expected-Schema-Hash")).toBe("a".repeat(64))
    expect(headers.get("Authorization")).toBe(`Bearer ${targetToken("praxis-identity")}`)
  })

  it("routes Control through its target session and refreshes at most once after a 401", async () => {
    const trustedFetch = targetFlow("praxis-control", true)
    vi.stubGlobal("crypto", webcrypto)
    vi.stubGlobal("fetch", trustedFetch)
    const { sourceModuleRequest } = await import("./transport")
    const controlModule: ConsoleSourceModule = {
      ...module,
      module_key: "praxis-control",
      owner_service: "praxis-control",
      api_bindings: [{
        audience: "praxis-control",
        path_prefixes: ["/api/control-management/v1/"],
        methods: ["GET"],
        browser_session_path: "/api/code/v1/auth",
      }],
    }
    const response = await sourceModuleRequest(session, controlModule, {
      audience: "praxis-control",
      path: "/api/control-management/v1/runtimes?page=1&page_size=25",
    })
    expect(response.status).toBe(200)
    expect(trustedFetch.mock.calls.filter(([target]) => String(target).includes("/api/code/v1/auth/refresh"))).toHaveLength(1)
    expect(trustedFetch.mock.calls.filter(([target]) => String(target).includes("/api/control-management/v1/runtimes"))).toHaveLength(2)
    await expect(sourceModuleRequest(session, controlModule, { audience: "praxis-control", path: "/api/code/runtimes" })).rejects.toThrow("console.module_request_denied")
  })

  it("fails closed before code exchange when the callback state is not exact", async () => {
    const trustedFetch = targetFlow("praxis-identity", false, true)
    vi.stubGlobal("crypto", webcrypto)
    vi.stubGlobal("fetch", trustedFetch)
    const { sourceModuleRequest } = await import("./transport")
    await expect(sourceModuleRequest(session, module, {
      audience: "praxis-identity",
      path: "/praxis/management/service-workload-keys",
    })).rejects.toThrow("console.module_authorization_failed")
    expect(trustedFetch).toHaveBeenCalledOnce()
  })

  it.each([
    ["wrong audience", { audience: "praxis-secret", path: "/praxis/management/service-workload-keys" }],
    ["wrong method", { audience: "praxis-identity", path: "/praxis/management/service-workload-keys", init: { method: "TRACE" } }],
    ["cross origin", { audience: "praxis-identity", path: "https://evil.example/praxis/management/service-workload-keys" }],
    ["encoded traversal", { audience: "praxis-identity", path: "/praxis/management/%2e%2e/private" }],
    ["double-encoded traversal", { audience: "praxis-identity", path: "/praxis/management/%252e%252e/private" }],
    ["raw traversal", { audience: "praxis-identity", path: "/praxis/management/../private" }],
    ["credential header", { audience: "praxis-identity", path: "/praxis/management/service-workload-keys", init: { headers: { Authorization: "Bearer attacker" } } }],
  ])("rejects %s without making a network request", async (_name, input) => {
    const trustedFetch = vi.fn(async () => new Response("{}"))
    vi.stubGlobal("crypto", webcrypto)
    vi.stubGlobal("fetch", trustedFetch)
    const { sourceModuleRequest } = await import("./transport")
    await expect(sourceModuleRequest(session, module, input)).rejects.toThrow("console.module_request_denied")
    expect(trustedFetch).not.toHaveBeenCalled()
  })
})

function targetFlow(audience: string, firstBusinessUnauthorized = false, wrongState = false) {
  let businessRequests = 0
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const target = new URL(String(input), window.location.origin)
    if (target.pathname === "/api/auth/authorize") {
      const callback = target.searchParams.get("redirect_uri")!
      const state = wrongState ? "attacker-state" : target.searchParams.get("state")!
      const response = new Response(null, { status: 204 })
      Object.defineProperty(response, "url", { value: `${callback}?code=one-time-code&state=${state}` })
      return response
    }
    if (target.pathname.endsWith("/code/exchange") || target.pathname.endsWith("/refresh")) {
      return targetSessionResponse(audience)
    }
    businessRequests += 1
    if (firstBusinessUnauthorized && businessRequests === 1) return new Response("", { status: 401 })
    return new Response(JSON.stringify({ items: [] }), { status: 200, headers: { "Content-Type": "application/json" } })
  })
}

function targetSessionResponse(audience: string) {
  return new Response(JSON.stringify({
    session_id: `${audience}-session-1`,
    tenant_id: session.tenant_id,
    access_token: targetToken(audience),
    expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
  }), { status: 200, headers: { "Content-Type": "application/json" } })
}

function targetToken(audience: string) {
  const encoded = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url")
  return `${encoded({ alg: "ES256", typ: "JWT" })}.${encoded({ aud: audience, tenant_id: session.tenant_id, exp: Math.floor(Date.now() / 1000) + 300 })}.trusted-signature`
}
