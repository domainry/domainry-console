import { projectRequest } from "./project-client"

const SERVICE_WORKER_PATH = "/domainry-push-sw.js"
const BROWSER_ID_KEY = "domainry.web_push.browser_id"
const SUBSCRIPTION_ID_KEY = "domainry.web_push.subscription_id"

export type WebPushReadiness = {
  ready: boolean
  public_key?: string
  connection_key?: string
  status: string
  reason?: string
}

export type WebPushSubscriptionRecord = {
  subscription_id: string
  endpoint_hash: string
  status: string
}

export type WebPushState = "unsupported" | "blocked" | "unconfigured" | "disabled" | "enabled"

export async function webPushState(): Promise<{ state: WebPushState; reason?: string }> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return { state: "unsupported" }
  }
  if (Notification.permission === "denied") return { state: "blocked" }
  const configuration = await readiness()
  if (!configuration.ready || !configuration.public_key) {
    return { state: "unconfigured", reason: configuration.reason || configuration.status }
  }
  const registration = await navigator.serviceWorker.register(SERVICE_WORKER_PATH, { scope: "/" })
  const browserSubscription = await registration.pushManager.getSubscription()
  if (!browserSubscription) return { state: "disabled" }
  const records = await subscriptions()
  const endpointHash = await sha256(browserSubscription.endpoint)
  const record = records.find((candidate) => candidate.endpoint_hash === endpointHash && candidate.status === "active")
  if (record) {
    localStorage.setItem(SUBSCRIPTION_ID_KEY, record.subscription_id)
    return { state: "enabled" }
  }
  return { state: "disabled" }
}

export async function enableWebPush(): Promise<void> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    throw new Error("当前浏览器不支持 Web Push")
  }
  const permission = await Notification.requestPermission()
  if (permission !== "granted") throw new Error("浏览器未授予通知权限")
  const configuration = await readiness()
  if (!configuration.ready || !configuration.public_key) throw new Error(configuration.reason || "企业尚未配置 Web Push")
  const registration = await navigator.serviceWorker.register(SERVICE_WORKER_PATH, { scope: "/" })
  const existing = await registration.pushManager.getSubscription()
  const browserSubscription = existing ?? await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: decodeBase64URL(configuration.public_key),
  })
  const wire = browserSubscription.toJSON()
  if (!wire.endpoint || !wire.keys?.p256dh || !wire.keys.auth) throw new Error("浏览器返回的 Push 订阅不完整")
  const browserID = stableBrowserID()
  const record = await projectRequest<WebPushSubscriptionRecord>(
    `/api/integration/web-push/subscriptions/${encodeURIComponent(browserID)}`,
    {
      method: "PUT",
      headers: { "Idempotency-Key": `domainry-web-push-${crypto.randomUUID()}` },
      body: JSON.stringify({ endpoint: wire.endpoint, p256dh: wire.keys.p256dh, auth: wire.keys.auth }),
    },
  )
  localStorage.setItem(SUBSCRIPTION_ID_KEY, record.subscription_id)
}

export async function disableWebPush(): Promise<void> {
  const registration = await navigator.serviceWorker.getRegistration("/")
  const browserSubscription = await registration?.pushManager.getSubscription()
  let subscriptionID = localStorage.getItem(SUBSCRIPTION_ID_KEY) || ""
  if (!subscriptionID && browserSubscription) {
    const endpointHash = await sha256(browserSubscription.endpoint)
    subscriptionID = (await subscriptions()).find((candidate) => candidate.endpoint_hash === endpointHash)?.subscription_id || ""
  }
  if (subscriptionID) {
    await projectRequest(`/api/integration/web-push/subscriptions/${encodeURIComponent(subscriptionID)}/revoke`, {
      method: "POST",
      headers: { "Idempotency-Key": `domainry-web-push-${crypto.randomUUID()}` },
    })
  }
  await browserSubscription?.unsubscribe()
  localStorage.removeItem(SUBSCRIPTION_ID_KEY)
}

export async function configureWebPush(input: { subject: string; publicKey: string; privateKey: string }) {
  const secretKey = "domainry_web_push_vapid_private_key"
  await projectRequest(`/api/integration/secrets/${secretKey}`, {
    method: "PUT",
    headers: { "Idempotency-Key": `domainry-web-push-secret-${crypto.randomUUID()}` },
    body: JSON.stringify({ kind: "private_key", description: "Domainry Web Push VAPID private key", value: input.privateKey }),
  })
  await projectRequest("/api/integration/connections/domainry_web_push", {
    method: "PUT",
    headers: { "Idempotency-Key": `domainry-web-push-connection-${crypto.randomUUID()}` },
    body: JSON.stringify({
      connector_key: "notification",
      provider_key: "web_push",
      name: "Domainry Web Push",
      status: "active",
      config: { vapid_subject: input.subject, vapid_public_key: input.publicKey, timeout_seconds: 15, ttl_seconds: 3600 },
      secret_refs: { vapid_private_key: `secret:${secretKey}` },
    }),
  })
}

async function readiness() {
  return projectRequest<WebPushReadiness>("/api/integration/web-push/readiness")
}

async function subscriptions() {
  const response = await projectRequest<{ subscriptions: WebPushSubscriptionRecord[] }>("/api/integration/web-push/subscriptions")
  return response.subscriptions ?? []
}

function stableBrowserID() {
  const current = localStorage.getItem(BROWSER_ID_KEY)
  if (current) return current
  const next = `browser_${crypto.randomUUID()}`
  localStorage.setItem(BROWSER_ID_KEY, next)
  return next
}

function decodeBase64URL(value: string) {
  const padding = "=".repeat((4 - value.length % 4) % 4)
  const binary = atob((value + padding).replace(/-/g, "+").replace(/_/g, "/"))
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")
}
