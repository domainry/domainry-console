import { setProjectSession } from "./project-client"
import { readHTTPErrorResponse, type HTTPErrorResponse } from "./http-error"
import { clearSourceModuleSessions } from "./modules/transport"

const API_ORIGIN = (import.meta.env.VITE_DOMAINRY_API_ORIGIN ?? "").replace(/\/$/, "")

export type IdentitySession = {
  session_id: string
  tenant_id: string
  access_token: string
  expires_at?: string
  default_role: string
  roles?: IdentityRole[]
  permissions?: string[]
  must_change_password?: boolean
  tenant_memberships?: IdentityTenantMembership[]
  user: IdentityUser & { id: string }
}

type IdentityUser = { user_id: string; name?: string; email?: string }
export type IdentityRole = { role_id?: string; key: string; label?: string }
export type IdentityTenantMembership = {
  tenant_id: string
  user_id: string
  label: string
  default_role?: string
  role_keys?: string[]
}
type IdentitySessionResponse = Omit<IdentitySession, "user"> & { user: IdentityUser }

export type IdentityProvider = {
  key: string
  label: string
  type: string
  enabled: boolean
  priority?: string
  market?: string
}

export type IdentityProviderChallenge = {
  provider: string
  state: string
  type?: string
  status?: string
  auth_url?: string
  masked_destination?: string
  expires_at?: string
}

type AuthenticationChallenge = {
  status: "challenge_required"
  challenge?: IdentityProviderChallenge
}

type AuthenticationTenantSelection = {
  status: "tenant_selection_required"
  tenant_memberships?: IdentityTenantMembership[]
  expires_at?: string
}

export type TOTPResult = {
  enabled: boolean
  state?: string
  setup_key?: string
  otpauth_url?: string
  expires_at?: string
}

export class IdentityError extends Error {
  readonly status: number
  readonly code: string
  readonly params?: Record<string, string>
  readonly requestID: string

  constructor(status: number, response: HTTPErrorResponse) {
    super(response.message)
    this.name = "IdentityError"
    this.status = status
    this.code = response.code
    this.params = response.params
    this.requestID = response.request_id
  }
}

export class IdentityChallengeRequired extends IdentityError {
  readonly challenge: IdentityProviderChallenge

  constructor(challenge: IdentityProviderChallenge) {
    super(401, {
      code: "auth.challenge_required",
      message: "当前登录需要完成额外身份验证",
      params: { provider: challenge.provider },
      request_id: "",
    })
    this.name = "IdentityChallengeRequired"
    this.challenge = challenge
  }
}

export class IdentityTenantSelectionRequired extends Error {
  readonly memberships: IdentityTenantMembership[]
  readonly expiresAt: string

  constructor(memberships: IdentityTenantMembership[], expiresAt: string) {
    super("请选择要进入的企业")
    this.name = "IdentityTenantSelectionRequired"
    this.memberships = memberships
    this.expiresAt = expiresAt
  }
}

async function identityRequest(path: string, init: RequestInit): Promise<IdentitySession> {
  const payload = await identityPayload(path, init)
  const session = identitySessionFromResponse(payload)
  if (!session?.access_token || !session.tenant_id || !session.user?.user_id) {
    throw new IdentityError(502, {
      code: "identity.session_response_invalid",
      message: "身份服务返回了无效会话",
      request_id: "",
    })
  }
  setProjectSession({ accessToken: session.access_token, tenantId: session.tenant_id })
  return session
}

async function identityPayload(path: string, init: RequestInit): Promise<unknown> {
  const response = await fetch(`${API_ORIGIN}/api/auth/${path}`, {
    ...init,
    credentials: "include",
    cache: "no-store",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-Domainry-Product-Surface": "business_workspace",
      ...init.headers,
    },
  })
  if (!response.ok) {
    const failure = await readHTTPErrorResponse(response)
    throw new IdentityError(response.status, failure ?? {
      code: "frontend.http_error_response_invalid",
      message: `身份服务请求失败（${response.status}）`,
      request_id: "",
    })
  }
  return response.json().catch(() => undefined)
}

function identitySessionFromResponse(payload: unknown): IdentitySession {
  const outcome = payload as AuthenticationChallenge
  if (outcome?.status === "challenge_required") {
    const challenge = outcome.challenge
    if (!challenge?.provider || !challenge.state) {
      throw new IdentityError(502, {
        code: "identity.challenge_response_invalid",
        message: "身份服务返回了无效验证挑战",
        request_id: "",
      })
    }
    throw new IdentityChallengeRequired(challenge)
  }
  const selection = payload as AuthenticationTenantSelection
  if (selection?.status === "tenant_selection_required") {
    const memberships = selection.tenant_memberships?.filter((membership) => (
      typeof membership.tenant_id === "string" && membership.tenant_id.trim() !== "" &&
      typeof membership.user_id === "string" && membership.user_id.trim() !== "" &&
      typeof membership.label === "string" && membership.label.trim() !== ""
    )) ?? []
    if (!memberships.length || !selection.expires_at) {
      throw new IdentityError(502, {
        code: "identity.tenant_selection_response_invalid",
        message: "身份服务返回了无效企业候选",
        request_id: "",
      })
    }
    throw new IdentityTenantSelectionRequired(memberships, selection.expires_at)
  }
  const raw = payload as IdentitySessionResponse
  if (!raw?.user) return raw as IdentitySession
  return { ...raw, user: { ...raw.user, id: raw.user.user_id } }
}

async function totpRequest(session: IdentitySession, input: Record<string, string>): Promise<TOTPResult> {
  const response = await fetch(`${API_ORIGIN}/api/auth/totp`, {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.access_token}`,
      "X-Tenant-ID": session.tenant_id,
      "X-Domainry-Product-Surface": "business_workspace",
    },
    body: JSON.stringify(input),
  })
  if (!response.ok) {
    const failure = await readHTTPErrorResponse(response)
    throw new IdentityError(response.status, failure ?? {
      code: "frontend.http_error_response_invalid",
      message: `MFA 请求失败（${response.status}）`,
      request_id: "",
    })
  }
  return response.json() as Promise<TOTPResult>
}

export const authClient = {
  async providers() {
    const payload = await identityPayload("providers", { method: "GET" })
    if (!Array.isArray(payload)) {
      throw new IdentityError(502, {
        code: "identity.providers_response_invalid",
        message: "身份服务返回了无效登录方式目录",
        request_id: "",
      })
    }
    return payload.filter((value): value is IdentityProvider => {
      const provider = value as Partial<IdentityProvider>
      return typeof provider.key === "string" && typeof provider.type === "string" && provider.enabled === true
    })
  },
  async startProvider(provider: string, returnURL: string) {
    const payload = await identityPayload(`providers/${encodeURIComponent(provider)}/start`, {
      method: "POST",
      body: JSON.stringify({ return_url: returnURL }),
    }) as IdentityProviderChallenge
    if (!payload?.provider || !payload.state) {
      throw new IdentityError(502, {
        code: "identity.provider_challenge_invalid",
        message: "身份服务没有返回有效的登录挑战",
        request_id: "",
      })
    }
    return payload
  },
  login(login: string, password: string) {
    return identityRequest("login", { method: "POST", body: JSON.stringify({ login, password }) })
  },
  verifyProvider(provider: string, state: string, code: string) {
    return identityRequest(`providers/${encodeURIComponent(provider)}/verify`, {
      method: "POST",
      body: JSON.stringify({ state, code }),
    })
  },
  exchangeAuthorizationCode(code: string, returnURL: string) {
    return identityRequest("code/exchange", {
      method: "POST",
      body: JSON.stringify({ code, return_url: returnURL }),
    })
  },
  refresh() {
    return identityRequest("refresh", { method: "POST", body: "{}" })
  },
  selectTenant(tenantID: string, session?: IdentitySession) {
    const headers: Record<string, string> = {}
    if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`
    return identityRequest("session/tenant", {
      method: "POST",
      headers,
      body: JSON.stringify({ tenant_id: tenantID }),
    })
  },
  changePassword(session: IdentitySession, currentPassword: string, newPassword: string) {
    const requestID = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}`
    return identityRequest("change-password", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        "X-Tenant-ID": session.tenant_id,
        "Idempotency-Key": `product-password-change-${requestID}`,
      },
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    })
  },
  totp(session: IdentitySession, input: Record<string, string>) {
    return totpRequest(session, input)
  },
  async logout(session: IdentitySession | null) {
    const headers: Record<string, string> = {}
    if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`
    if (session?.tenant_id) headers["X-Tenant-ID"] = session.tenant_id
    try {
      await clearSourceModuleSessions()
      const response = await fetch(`${API_ORIGIN}/api/auth/logout`, {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        keepalive: true,
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-Domainry-Product-Surface": "business_workspace",
          ...headers,
        },
        body: "{}",
      })
      if (!response.ok) {
        const failure = await readHTTPErrorResponse(response)
        throw new IdentityError(response.status, failure ?? {
          code: "frontend.http_error_response_invalid",
          message: `退出身份会话失败（${response.status}）`,
          request_id: "",
        })
      }
    } finally {
      setProjectSession(null)
    }
  },
}
