import type { IdentitySession } from "./auth-client"
import { projectClient, setProjectDeviceID, type ConsoleRecord } from "./project-client"

const DATABASE_NAME = "domainry-console-device"
const STORE_NAME = "identities"
const REGISTRATION_CONTEXT = "domainry-console-device-registration-v1"

type StoredIdentity = {
  installationId: string
  publicKey: string
  privateKey: CryptoKey
}

const pendingRegistrations = new Map<string, Promise<ConsoleRecord>>()

export function ensureWebDevice(session: IdentitySession): Promise<ConsoleRecord> {
  const key = `${session.tenant_id}/${session.user.user_id}`
  const pending = pendingRegistrations.get(key)
  if (pending) return pending
  const registration = registerWebDevice(session).finally(() => pendingRegistrations.delete(key))
  pendingRegistrations.set(key, registration)
  return registration
}

async function registerWebDevice(session: IdentitySession): Promise<ConsoleRecord> {
  setProjectDeviceID("")
  const identityKey = `${session.tenant_id}/${session.user.user_id}`
  const identity = await loadOrCreateIdentity(identityKey)
  const page = await projectClient.devices.list(1, 100, identity.installationId)
  const existing = page.items.find((item) => item.installation_id === identity.installationId)
  if (existing) {
    assertMatchingIdentity(existing, identity)
    assertActiveDevice(existing)
    setProjectDeviceID(existing.id)
    void projectClient.devices.update(existing, { last_seen_at: new Date().toISOString() }).catch(() => undefined)
    return existing
  }

  const displayName = browserDisplayName()
  const keyFingerprint = await fingerprint(identity.publicKey)
  const payload = {
    displayName,
    platform: "web",
    installationId: identity.installationId,
    keyFingerprint,
    publicKey: identity.publicKey,
  }
  const issuedAt = Date.now()
  const message = `${JSON.stringify(payload)}\n${REGISTRATION_CONTEXT}\n${issuedAt}`
  const signature = await crypto.subtle.sign(
    { name: "Ed25519" },
    identity.privateKey,
    new TextEncoder().encode(message),
  )
  const created = await projectClient.devices.create({
    display_name: displayName,
    platform: "web",
    installation_id: identity.installationId,
    key_fingerprint: keyFingerprint,
    public_key: identity.publicKey,
    proof: { issued_at: issuedAt, signature: base64URL(new Uint8Array(signature)) },
  })
  setProjectDeviceID(created.id)
  return created
}

function assertMatchingIdentity(record: ConsoleRecord, identity: StoredIdentity) {
  if (record.public_key !== identity.publicKey) {
    throw new Error("当前浏览器安装 ID 已绑定另一把设备密钥，请撤销旧设备后重新登记")
  }
}

function assertActiveDevice(record: ConsoleRecord) {
  if (record.trust_level === "restricted") throw new Error("当前浏览器设备已被限制，请联系企业管理员")
  if (record.trust_level === "revoked") throw new Error("当前浏览器设备已被撤销，请联系企业管理员")
}

async function loadOrCreateIdentity(key: string): Promise<StoredIdentity> {
  const stored = await readIdentity(key)
  if (stored) return stored
  const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]) as CryptoKeyPair
  const publicKey = base64URL(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)))
  const identity: StoredIdentity = {
    installationId: crypto.randomUUID(),
    publicKey,
    privateKey: pair.privateKey,
  }
  await writeIdentity(key, identity)
  return identity
}

async function fingerprint(publicKey: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", fromBase64URL(publicKey)))
  return `sha256:${Array.from(digest, (value) => value.toString(16).padStart(2, "0")).join("")}`
}

function browserDisplayName() {
  const platform = navigator.platform.trim() || "Browser"
  return `Domainry Web · ${platform}`.slice(0, 120)
}

function base64URL(value: Uint8Array) {
  let binary = ""
  for (const byte of value) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

function fromBase64URL(value: string) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=")
  const binary = atob(padded)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error("无法打开浏览器设备密钥库"))
  })
}

async function readIdentity(key: string) {
  const database = await openDatabase()
  return new Promise<StoredIdentity | undefined>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly")
    const request = transaction.objectStore(STORE_NAME).get(key)
    request.onsuccess = () => resolve(request.result as StoredIdentity | undefined)
    request.onerror = () => reject(request.error ?? new Error("无法读取浏览器设备密钥"))
    transaction.oncomplete = () => database.close()
  })
}

async function writeIdentity(key: string, identity: StoredIdentity) {
  const database = await openDatabase()
  return new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite")
    transaction.objectStore(STORE_NAME).put(identity, key)
    transaction.oncomplete = () => { database.close(); resolve() }
    transaction.onerror = () => { database.close(); reject(transaction.error ?? new Error("无法保存浏览器设备密钥")) }
    transaction.onabort = () => { database.close(); reject(transaction.error ?? new Error("浏览器设备密钥保存被中止")) }
  })
}
