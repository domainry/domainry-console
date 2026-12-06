import { readHTTPErrorResponse, type HTTPErrorResponse } from "./http-error"

const API_ORIGIN = (import.meta.env.VITE_DOMAINRY_API_ORIGIN ?? "").replace(/\/$/, "")

type ProjectSession = {
  accessToken: string
  tenantId: string
}

let projectSession: ProjectSession | null = null
let projectDeviceID = ""

export function setProjectSession(session: ProjectSession | null) {
  projectSession = session
  if (!session) projectDeviceID = ""
}

export function setProjectDeviceID(deviceID: string) {
  projectDeviceID = deviceID.trim()
}

export class ProjectClientError extends Error {
  readonly status: number
  readonly code: string
  readonly params?: Record<string, string>
  readonly requestID: string

  constructor(status: number, response: HTTPErrorResponse) {
    super(response.message)
    this.name = "ProjectClientError"
    this.status = status
    this.code = response.code
    this.params = response.params
    this.requestID = response.request_id
  }
}

export type ProjectStatus = {
  project_key: string
  project_name: string
  status: "ready" | string
}

export type Page<T> = {
  items: T[]
  page: number
  page_size: number
  total: number
  has_next: boolean
}

export type ConsoleRecord = Record<string, unknown> & {
  id: string
  created_at: string
  updated_at: string
  owner_user_id?: string
  owner_user_name?: string
}

export type OverviewMetric = {
  value: number
  source_owner: string
  status: string
}

export type ConsoleOverview = {
  counts: Record<string, OverviewMetric>
  external_sources: Array<{
    key: string
    source_owner: string
    status: string
  }>
}

export type SourceRecord = Record<string, unknown>

export type IdentityAuthProvider = {
  key: string
  label: string
  type: "oidc" | "saml" | "oauth2" | "ldap" | string
  adapter?: string
  enabled: boolean
  issuer?: string
  auth_url?: string
  token_url?: string
  userinfo_url?: string
  client_id?: string
  client_secret_configured?: boolean
  verification_key_configured?: boolean
  redirect_url?: string
  scope?: string
  auto_create_users?: boolean
  default_role_key?: string
  role_mappings?: IdentityAuthProviderRoleMapping[]
  configured_from?: string
  updated_at?: string
}

export type IdentityAuthProviderRoleMapping = {
  claim: string
  match: string
  role_key: string
}

export type IdentityAuthProviderSetup = {
  provider: string
  label: string
  type: string
  enabled: boolean
  client_id?: string
  client_secret_configured?: boolean
  auto_create_users?: boolean
  default_role_key?: string
  configured_from?: string
  updated_at?: string
  redirect_url?: string
  scope?: string
  status: string
  checks: Array<{ key: string; ok: boolean; label: string }>
  can_auto_fetch: boolean
  next_steps: string[]
  remote_check?: Record<string, unknown>
}

export type IdentityLoginPolicy = {
  local_password_enabled: boolean
  require_mfa_when_enrolled: boolean
  revision: number
  updated_by?: string
  created_at?: string
  updated_at?: string
}

export type IdentityEnterpriseDomain = {
  domain_id: string
  domain: string
  status: "pending" | "verified" | "expired" | string
  dns_record_name: string
  dns_record_value: string
  challenge_expires_at?: string
  verified_at?: string
  verified_until?: string
  revision: number
  created_at: string
  updated_at: string
}

export type EnterpriseAssetSearchResult = {
  id: string
  kind: string
  label: string
  description: string
  source_owner: string
  route: string
  status?: string
}

export type CursorPage<T> = {
  items: T[]
  next_cursor?: string
  has_more?: boolean
  has_next?: boolean
  total?: number
  count?: number
}

export type MonitoringSignalMeta = {
  availability: "available" | "unknown" | "stale" | "not_configured"
  known: boolean
  stale: boolean
  observed_at?: string
  source: string
  unit: string
  window_seconds?: number
  error_code?: string
}

export type MonitoringCapacity = {
  key: string
  owner: string
  resource_kind: string
  meta: MonitoringSignalMeta
  current?: number
  configured_limit?: number
  effective_limit?: number
  reserved?: number
  headroom?: number
  utilization_ratio?: number
  arrival_rate?: number
  completion_rate?: number
  net_growth_rate?: number
  backlog?: number
  oldest_age_seconds?: number
  drain_eta_seconds?: number
  exhaustion_eta_seconds?: number
  state: "normal" | "warning" | "critical" | "exhausted" | "unknown"
  threshold_profile: string
}

export type MonitoringQueue = {
  key: string
  owner: string
  meta: MonitoringSignalMeta
  depth?: number
  oldest_age_seconds?: number
  arrival_rate?: number
  completion_rate?: number
  drain_eta_seconds?: number
  capacity_key?: string
  state: "converging" | "stable" | "growing" | "not_converging" | "unknown"
}

export type MonitoringDependency = {
  key: string
  owner: string
  kind: string
  required: boolean
  meta: MonitoringSignalMeta
  state: "available" | "degraded" | "unavailable" | "unknown" | "not_configured"
  latency_seconds?: number
  error_ratio?: number
}

export type MonitoringSLO = {
  key: string
  owner: string
  meta: MonitoringSignalMeta
  objective?: number
  total?: number
  good?: number
  bad?: number
}

export type MonitoringControl = {
  key: string
  label: string
  effect: "write"
  risk: "low" | "medium" | "high"
  permission: string
}

export type MonitoringOwnerObservation = {
  descriptor: {
    contract_version: string
    schema_hash: string
    owner: string
    module: string
    service: string
    topology: "module" | "saas"
    freshness_seconds: number
    capacity_keys: string[]
    queue_keys: string[]
    dependency_keys: string[]
    slo_keys: string[]
    control_keys: string[]
  }
  observed_at: string
  status: "healthy" | "degraded" | "unavailable" | "unknown"
  capacities: MonitoringCapacity[]
  queues: MonitoringQueue[]
  dependencies: MonitoringDependency[]
  slo_inputs: MonitoringSLO[]
  controls: MonitoringControl[]
}

export type MonitoringSnapshot = {
  contract_version: string
  observed_at: string
  runtime_id: string
  identity: {
    installation_id?: string
    deployment_id?: string
    service_name: string
    service_version?: string
    template_id?: string
    template_version?: string
  }
  owners: MonitoringOwnerObservation[]
  collection_errors: Array<{ owner: string; code: string }>
}

export type KnowledgeLibrary = {
  knowledge_configured?: boolean
  documents_configured?: boolean
  document_max_bytes?: number
  document_index_max_bytes?: number
  sources_manageable?: boolean
  datasource_key?: string
  id: string
  kind: "shared" | string
  name: string
  description: string
  owner_user_id: string
  role: "reader" | "editor" | "manager" | string
  archived: boolean
  revision: number
  created_at: string
  updated_at: string
}

export type KnowledgePage = {
  id: string
  library_id: string
  parent_page_id?: string
  has_children: boolean
  rank: string
  title: string
  content_type: string
  state: "active" | "archived" | string
  published_version?: number
  projection_status?: string
  access_mode: "inherit" | "restricted" | string
  access_revision: number
  access_status: string
  revision: number
  created_by_user_id: string
  updated_by_user_id: string
  created_at: string
  updated_at: string
}

export type KnowledgeDatasourceChoice = {
  key: string
  name: string
  description?: string
  available: boolean
}

export type KnowledgeLibrarySources = {
  library_id: string
  revision: number
  current_key?: string
  status: "unbound" | "connected" | "unavailable" | "host_managed" | string
  items: KnowledgeDatasourceChoice[]
  next_after?: string
  complete: boolean
  can_bind: boolean
}

export type KnowledgeDocument = {
  id: string
  library_id: string
  projection_kind: "file" | "page" | string
  origin_page_id?: string
  origin_page_version?: number
  filename: string
  content_type: string
  bytes: number
  sha256: string
  content_version: number
  index_generation: number
  reindexing?: boolean
  created_by_user_id: string
  state: string
  processing_stage: string
  security_status: string
  security_scanner?: string
  security_report_sha256?: string
  index_status?: string
  error_code?: string
  revision: number
  created_at: string
  updated_at: string
}

export type LifecycleRetentionPolicy = {
  key: string
  version: string
  owner: string
  class: "product_retention" | "legal_audit_retention" | "technical_ttl" | "user_requested_erase" | string
  sensitivity?: string[]
  default_retention: number
  minimum_retention: number
  status_retention?: Record<string, number>
  replay_window?: number
  tenant_may_extend: boolean
  tenant_may_reduce: boolean
  legal_hold_eligible: boolean
  backup_behavior: "standard_restore_then_reconcile" | "delayed_erase_after_restore" | "compliance_locked" | string
  erase_behavior: "delete" | "anonymize" | "not_eligible" | string
  required_reference_checks?: string[]
}

export type LifecyclePolicyVersion = {
  tenant_id: string
  policy: LifecycleRetentionPolicy
  status: string
  revision: number
  published_by: string
  published_at: string
  approval_ref?: string
  estimated_rows: number
  estimated_bytes: number
  change_plan_ref?: string
}

export type LifecycleLegalHold = {
  id: number
  hold_id: string
  tenant_id: string
  owner?: string
  resource_type?: string
  resource_id?: string
  reason: string
  authority: string
  starts_at: string
  ends_at?: string
  review_at: string
  audit_evidence: string
}

export type LifecycleSubjectRequest = {
  id: number
  request_id: string
  tenant_id: string
  request_type?: string
  kind: "export" | "erase" | string
  status: "pending_verification" | "verified" | "previewed" | "approved" | "executing" | "succeeded" | "failed" | string
  subject_type: string
  requested_by: string
  verified_by?: string
  approved_by?: string
  reason: string
  impact_preview?: unknown
  download_expires_at?: string
  backup_pending: boolean
  last_error?: string
  execution_attempt: number
  created_at: string
  updated_at: string
}

export type LifecycleExternalErasure = {
  id: number
  request_id: string
  parent_request_id: string
  tenant_id: string
  connector_key: string
  provider_ref: string
  status: string
  reconciled_at?: string
  evidence?: string
}

export type LifecycleArchiveEntry = {
  id: number
  artifact_id: string
  tenant_id: string
  owner: string
  source_table: string
  resource_id: string
  policy_key: string
  policy_version: string
  job_id: string
  payload_hash: string
  archived_at: string
}

export type LifecycleMetrics = {
  eligible_backlog: number
  oldest_eligible?: string
  purged_total: number
  failure_total: number
  legal_hold_count: number
  warning: boolean
}

export type AuditEvent = {
  id: number
  audit_event_id: string
  event: string
  object_key?: string
  record_id?: string
  actor_id: string
  role_key: string
  request_id: string
  operation_id?: string
  causation_id?: string
  owner_run_id?: string
  result: string
  reason: string
  summary: string
  metadata?: Record<string, unknown>
  before?: Record<string, unknown>
  after?: Record<string, unknown>
  created_at: string
}

export type AuditPage = {
  items: AuditEvent[]
  count: number
  page_size: number
  truncated: boolean
  next_cursor?: string
  retention_class: string
  retention_days: number
}

export type AuditQuery = {
  event?: string
  object_key?: string
  record_id?: string
  actor_id?: string
  role_key?: string
  request_id?: string
  operation_id?: string
  created_from?: string
  created_to?: string
  cursor?: string
  page_size?: number
}

export type AuditExportPrepared = {
  artifact_id: string
  report_source: string
  filename: string
  content_sha256: string
  row_count: number
  audit_identity: string
  scope_sha256: string
  filters: Record<string, string>
  download_token: string
  expires_at: string
}

export type AccessGovernanceReports = {
  orphan_permissions: string[]
  roles_without_members: string[]
  expired_entitlements: SourceRecord[]
  unbound_assignments: SourceRecord[]
  authorization_drift: string[]
}

export type RoleChangeImpact = {
  role_key: string
  affected_user_count: number
  profile_types: string[]
  added_permissions: string[]
  removed_permissions: string[]
  affected_objects: string[]
  affected_actions: string[]
  sensitive_fields: string[]
  high_risk_capabilities: string[]
}

export type AccessReviewPermissionState = {
  permission_key: string
  state: string
  definition_status?: string
  enabled: boolean
  source_owner?: string
}

export type AccessReviewItem = {
  review_item_id: string
  review_id: string
  user_id: string
  role_id: string
  role_key: string
  risk_level: string
  priority: string
  priority_reasons?: string[]
  permission_states?: AccessReviewPermissionState[]
  last_used_at?: string
  status: string
  decision?: "keep" | "revoke" | "reduce_scope" | "set_expiry"
  replacement_role_id?: string
  expires_at?: string
  reviewer_id?: string
  reason?: string
  decided_at?: string
  version: number
}

export type AccessReview = {
  review_id: string
  tenant_id: string
  period_start: string
  period_end: string
  due_at: string
  status: "open" | "completed"
  created_by: string
  created_at: string
  updated_at: string
  items: AccessReviewItem[]
}

export type IntegrationConnection = {
  key: string
  tenant_id?: string
  connector_key: string
  provider_key: string
  name?: string
  status: string
  config?: Record<string, unknown>
  secret_refs?: Record<string, string>
  created_by?: string
  created_at?: string
  updated_at?: string
}

export type IntegrationEvent = {
  event_id: string
  connector_key?: string
  connection_key?: string
  provider: string
  event_type: string
  external_id: string
  status: string
  error?: string
  attempt_count: number
  next_retry_at?: string
  received_at: string
  updated_at: string
}

export type IntegrationInvocation = {
  invocation_id: string
  connector_key: string
  provider_key?: string
  connection_key?: string
  operation: string
  status: string
  duration_ms?: number
  error?: string
  created_at?: string
  updated_at?: string
}

export type IntegrationOAuthApplication = {
  key: string
  tenant_id: string
  connector_key: string
  provider_key: string
  name: string
  client_id: string
  redirect_uri: string
  scopes: string[]
  connection_config?: SourceRecord
  configured: boolean
  enabled: boolean
  updated_at: string
}

export type IntegrationOAuthAuthorizationOption = {
  key: string
  connector_key: string
  provider_key: string
  name: string
  scopes: string[]
}

export type IntegrationOAuthAuthorizationSession = {
  session_id: string
  status: string
  failure_code?: string
  application_key: string
  scope: "personal" | "tenant" | string
  requested_scopes: string[]
  granted_scopes?: string[]
  account?: SourceRecord
  expires_at: string
  authorization_url?: string
}

export type IntegrationWebhookSubscription = {
  key: string
  tenant_id?: string
  name?: string
  connector_key: string
  connection_key: string
  event_types?: string[]
  status: string
  description?: string
  created_by?: string
  created_at?: string
  updated_at?: string
  disabled_at?: string
}

export type IntegrationExternalIdentity = {
  key: string
  tenant_id?: string
  provider: string
  external_subject: string
  external_subject_type?: string
  external_name?: string
  external_organization?: string
  external_department?: string
  external_group?: string
  external_bot_id?: string
  actor_id: string
  role_key: string
  status: string
  last_resolved_at?: string
  created_by?: string
  created_at?: string
  updated_at?: string
  disabled_at?: string
}

export type IntegrationAPIKey = {
  key: string
  tenant_id?: string
  name?: string
  token_prefix?: string
  actor_id: string
  role_key: string
  scopes?: string[]
  status: string
  expires_at?: string
  last_used_at?: string
  created_by?: string
  created_at?: string
  updated_at?: string
  disabled_at?: string
}

export type IntegrationAPIKeyCredential = {
  api_key: IntegrationAPIKey
  token: string
}

export type SchedulerDefinition = {
  key: string
  name?: string
  description?: string
  status: string
  schedule_type?: string
  schedule_expression?: string
  interval_seconds?: number
  time_of_day?: string
  day_of_week?: string
  day_of_month?: number
  timezone?: string
  target_type?: string
  target_key?: string
  target_object?: string
  run_as_role?: string
  connection_key?: string
  max_attempts?: number
  timeout_seconds?: number
  missed_window_policy?: string
  next_run_at?: string
}

export type SchedulerRun = {
  run_id: string
  definition_key?: string
  status: string
  attempt?: number
  scheduled_for?: string
  error_message?: string
  downstream_receipt?: { id: string; owner?: string; status: string; replay: boolean }
  created_at?: string
  updated_at?: string
}

export type SchedulerDeadLetter = {
  run_id: string
  definition_key?: string
  status: string
  reason?: string
  failed_at?: string
  resolved_at?: string
}

export type SchedulerState = {
  provisioned: boolean
  runs: SchedulerRun[]
  dead_letters: SchedulerDeadLetter[]
}

export type SchedulerPlanSchedule = {
  type: "cron" | "interval"
  expression?: string
  timezone?: string
  interval_seconds?: number
}

export type SchedulerPlanPolicy = {
  overlap?: string
  misfire?: "skip" | "catch_up_one" | "catch_up_bounded"
  misfire_grace?: number
  max_catchup_windows?: number
  timeout?: number
  max_attempts?: number
  retry_initial?: number
  retry_max?: number
}

export type SchedulerPlanTrigger = {
  type: "once" | "recurring"
  at?: string
  schedule?: SchedulerPlanSchedule
  policy: SchedulerPlanPolicy
}

export type SchedulerPlanTarget = {
  type: "runtime_operation" | "http"
  owner: string
  operation: string
  object_key?: string
  run_as_role?: string
  connection_key?: string
  dispatch_mode?: string
}

export type SchedulerPlan = {
  id: number
  plan_id: string
  name: string
  owner: { tenant_id?: string; user_id?: string; product_key: string }
  timezone: string
  trigger: SchedulerPlanTrigger
  input: Record<string, unknown>
  allowed_actions: string[]
  target: SchedulerPlanTarget
  conversation_ref?: { conversation_id?: string; run_id?: string }
  status: "enabled" | "disabled" | "paused"
  revision: number
  created_at: string
  updated_at: string
}

export type SchedulerPlanWrite = {
  owner: { product_key: string }
  name: string
  timezone: string
  trigger: SchedulerPlanTrigger
  input: Record<string, unknown>
  allowed_actions: string[]
  target: SchedulerPlanTarget
  conversation_ref?: { conversation_id?: string; run_id?: string }
}

export type SchedulerPlanReceipt = { plan: SchedulerPlan; replay: boolean }
export type SchedulerPlanPage = { items: SchedulerPlan[]; next_cursor?: number }

export type DeliveryAvailableAction = {
  command: string
  target_id?: string
  actor_kind: "human" | "agent" | "system"
}

export type DeliveryDeploymentAttempt = {
  id: string
  outcome: "success" | "failure" | "cancelled" | "unknown"
  environment_ref: string
  launch_url?: string
  receipt_ref?: string
  failure_kind?: "source" | "platform"
  failure_owner?: string
  delivery_unit_id?: string
  started_at: number | string
  resolved_at?: number | string
}

export type DeliveryRelease = {
  id: string
  version: string
  code_revision: string
  product_revision: number
  product_revision_ref: string
  model_sha256: string
  environment_ref: string
  status: "draft" | "approved" | "cancelled" | "live" | "failed" | "needs_reconciliation"
  approved_by?: string
  approved_at?: number | string
  deployment_attempts: DeliveryDeploymentAttempt[]
  created_at: number | string
}

export type DeliveryRun = {
  id: string
  name: string
  code: string
  goal: string
  revision: number
  stage: "development" | "testing" | "acceptance" | "release" | "live"
  product: { id: string; name: string; code: string; product_revision: number }
  feature: { id: string; title: string; summary: string; priority: string }
  releases: DeliveryRelease[]
  workflow: { available_actions: DeliveryAvailableAction[]; release_gates: Array<{ code: string; label: string; detail: string; ok: boolean }> }
  created_at: number | string
  updated_at: number | string
}

export async function projectResponse<T>(path: string, init: RequestInit = {}): Promise<{ data: T; headers: Headers }> {
  if (!path.startsWith("/")) throw new Error(`Project path must start with '/': ${path}`)
  const headers = new Headers(init.headers)
  headers.set("Accept", "application/json")
  if (init.body != null && !headers.has("Content-Type")) headers.set("Content-Type", "application/json")
  if (projectSession) {
    headers.set("Authorization", `Bearer ${projectSession.accessToken}`)
    headers.set("X-Tenant-ID", projectSession.tenantId)
  }
  if (projectDeviceID) headers.set("X-Domainry-Device-ID", projectDeviceID)
  const response = await fetch(`${API_ORIGIN}${path}`, {
    ...init,
    headers,
    cache: "no-store",
    credentials: "include",
  })
  if (!response.ok) {
    const failure = await readHTTPErrorResponse(response)
    throw new ProjectClientError(response.status, failure ?? {
      code: "frontend.http_error_response_invalid",
      message: `请求失败（${response.status}）`,
      request_id: "",
    })
  }
  if (response.status === 204) return { data: undefined as T, headers: response.headers }
  return { data: (await response.json()) as T, headers: response.headers }
}

export async function projectRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  return (await projectResponse<T>(path, init)).data
}

async function projectDownload(path: string): Promise<{ blob: Blob; filename: string }> {
  const headers = new Headers({ Accept: "text/csv, application/octet-stream" })
  if (projectSession) {
    headers.set("Authorization", `Bearer ${projectSession.accessToken}`)
    headers.set("X-Tenant-ID", projectSession.tenantId)
  }
  if (projectDeviceID) headers.set("X-Domainry-Device-ID", projectDeviceID)
  const response = await fetch(`${API_ORIGIN}${path}`, { headers, cache: "no-store", credentials: "include" })
  if (!response.ok) {
    const failure = await readHTTPErrorResponse(response)
    throw new ProjectClientError(response.status, failure ?? { code: "frontend.http_error_response_invalid", message: `请求失败（${response.status}）`, request_id: "" })
  }
  const disposition = response.headers.get("Content-Disposition") ?? ""
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1]
  const plain = disposition.match(/filename="?([^";]+)"?/i)?.[1]
  return { blob: await response.blob(), filename: encoded ? decodeURIComponent(encoded) : plain || "audit-events.csv" }
}

function pagePath(resource: string, page: number, pageSize: number, search = "") {
  const query = new URLSearchParams({ page: String(page), page_size: String(pageSize) })
  if (search.trim()) query.set("search", search.trim())
  return `/api/console/${resource}?${query.toString()}`
}

function mutationHeaders(expectedUpdatedAt?: string) {
  const key = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}`
  const headers = new Headers({ "Idempotency-Key": `domainry-console-${key}` })
  if (expectedUpdatedAt) headers.set("If-Match", expectedUpdatedAt)
  return headers
}

function sourceMutationHeaders() {
  const key = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}`
  return new Headers({ "Idempotency-Key": `domainry-source-${key}` })
}

function identityAuthoringHeaders(owner: string, expectedHash: string) {
  const key = `console_${owner}_${crypto.randomUUID()}`
  return new Headers({
    "Builder-Task-ID": `domainry-console.${owner}.${key}`,
    "Idempotency-Key": key,
    "Expected-Schema-Hash": expectedHash,
  })
}

function identityIdempotencyHeaders(owner: string) {
  return new Headers({ "Idempotency-Key": `domainry-console_${owner}_${crypto.randomUUID()}` })
}

function identityResource<T extends Record<string, unknown>>(value: T, key: string) {
  const id = value[key]
  if (typeof id !== "string" || !id.trim()) throw new Error(`Identity 返回的数据缺少 ${key}`)
  return { ...value, id }
}

function identityResources<T extends Record<string, unknown>>(value: T[] | null, key: string) {
  return (value ?? []).map((item) => identityResource(item, key))
}

function identityAuthoringResource<T extends Record<string, unknown>>(value: T | { resource: T }): T {
  if ("resource" in value && value.resource && typeof value.resource === "object" && !Array.isArray(value.resource)) {
    return value.resource as T
  }
  return value as T
}

async function identityUpdate<T extends Record<string, unknown>>(path: string, key: string, patch: Record<string, unknown>, owner: string) {
  const current = await projectResponse<T>(path)
  const expectedHash = current.headers.get("X-Resource-Hash")?.trim()
  if (!expectedHash) throw new Error("Identity 未返回并发资源哈希")
  const response = await projectRequest<T | { resource: T }>(path, {
    method: "PATCH",
    headers: identityAuthoringHeaders(owner, expectedHash),
    body: JSON.stringify({ ...current.data, ...patch }),
  })
  return identityResource(identityAuthoringResource(response), key)
}

function codeMutationHeaders() {
  const key = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}`
  return new Headers({ "Idempotency-Key": `domainry-code-${key}` })
}

function guardMutationHeaders() {
	const key = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}`
	return new Headers({ "Idempotency-Key": `domainry-guard-${key}` })
}

function guardRequest<T>(path: string, method = "GET", input?: Record<string, unknown>) {
	return projectRequest<T>(`/api/guard/${path.replace(/^\/+/, "")}`, input ? {
		method,
		headers: guardMutationHeaders(),
		body: JSON.stringify(input),
	} : { method })
}

function schedulerCommandHeaders(reason: string, confirmed = false) {
  const key = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}`
  const headers = new Headers({
    "Idempotency-Key": `domainry-console-scheduler-${key}`,
    "X-Operation-Reason": reason.trim(),
  })
  if (confirmed) headers.set("X-Operation-Confirmation", "confirmed")
  return headers
}

function deliveryCommandHeaders(reason: string, confirmed = false) {
  const key = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}`
  const headers = new Headers({
    "Idempotency-Key": `domainry-console-delivery-${key}`,
    "X-Operation-Reason": reason.trim(),
  })
  if (confirmed) headers.set("X-Operation-Confirmation", "confirmed")
  return headers
}

function lifecycleMutationHeaders(reason: string, confirmed = false) {
  const key = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}`
  const headers = new Headers({
    "Idempotency-Key": `domainry-console-lifecycle-${key}`,
    "X-Operation-Reason": `UTF-8''${encodeURIComponent(reason.trim())}`,
  })
  if (confirmed) headers.set("X-Operation-Confirmation", "confirmed")
  return headers
}

function auditQueryPath(path: string, query: AuditQuery = {}) {
  const values = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== "") values.set(key, String(value))
  return `/api/audit/${path}${values.size ? `?${values.toString()}` : ""}`
}

function codePath(path: string) {
  const [pathname, rawQuery = ""] = path.split("?", 2)
  const query = new URLSearchParams(rawQuery)
  if (projectSession && !query.has("tenantId")) query.set("tenantId", projectSession.tenantId)
  return `/api/code/v1/${pathname.replace(/^\/+/, "")}${query.size ? `?${query.toString()}` : ""}`
}

function codeRequest<T>(path: string, method = "GET", input?: Record<string, unknown>) {
  return projectRequest<T>(codePath(path), input ? {
    method,
    headers: codeMutationHeaders(),
    body: JSON.stringify(input),
  } : { method })
}

export type ModelEntry = {
  model_id: string
  key: string
  display_name: string
  provider: string
  provider_model: string
  protocol: string
  credential: { secret_id: string }
  capabilities: { tools: boolean; vision: boolean; reasoning: boolean }
  context_window: number
  max_output_tokens: number
  input_micros_per_million: number
  output_micros_per_million: number
  status: string
  version: number
  updated_at: string
}

export type ModelPolicy = {
  policy_id: string
  name: string
  scope: { organization_id?: string; user_id?: string; role?: string; workspace_id?: string }
  priority: number
  allowed_model_ids: string[]
  preferred_model_ids?: string[]
  allowed_providers?: string[]
  allowed_protocols?: string[]
  maximum_input_micros_per_million?: number
  maximum_output_micros_per_million?: number
  status: string
  version: number
  updated_at: string
}

export type Budget = {
  budget_id: string
  name: string
  scope: { organization_id?: string; user_id?: string; role?: string; workspace_id?: string; model_id?: string }
  period: "daily" | "monthly"
  limit_micros: number
  alert_threshold_basis_points: number
  hard_limit: boolean
  status: string
  version: number
  updated_at: string
}

export type SecretMetadata = {
  secret_id: string
  name: string
  kind: string
  scope?: Record<string, string>
  status: string
  version: number
  key_version: string
  last_rotated_at: string
  last_leased_at?: string
  last_redeemed_at?: string
}

export type UsageEvent = {
  event_id: string
  scope: { organization_id?: string; user_id?: string; role?: string; workspace_id?: string; model_id?: string }
  session_id?: string
  run_id?: string
  input_tokens: number
  output_tokens: number
  cost_micros: number
  occurred_at: string
}

export type UsageTotals = {
  event_count: number
  input_tokens: number
  output_tokens: number
  cost_micros: number
  reserved_micros: number
}

export type UsageDailyPoint = Omit<UsageTotals, "reserved_micros"> & { date: string }

export type UsageAllocation = Omit<UsageTotals, "reserved_micros"> & {
  dimension: "organization" | "user" | "role" | "workspace" | "model" | string
  key: string
  share_basis_points: number
}

export type UsageBudgetPosition = {
  budget_id: string
  name: string
  scope: Budget["scope"]
  period: "daily" | "monthly"
  period_start: string
  period_end: string
  used_micros: number
  reserved_micros: number
  forecast_micros: number
  limit_micros: number
  utilization_basis_points: number
  forecast_utilization_basis_points: number
  alert_threshold_basis_points: number
  hard_limit: boolean
  status: "normal" | "warning" | "forecast_exceeded" | "exceeded" | string
  projected_exhaustion_at?: string
}

export type UsageAnomaly = {
  code: string
  severity: "warning" | "critical" | string
  dimension: string
  key: string
  observed_micros: number
  baseline_micros: number
  evidence: string
}

export type UsageAnalytics = {
  as_of: string
  period_start: string
  period_end: string
  totals: UsageTotals
  forecast_cost_micros: number
  previous_comparable_cost_micros: number
  comparison_available: boolean
  cost_change_basis_points: number
  daily: UsageDailyPoint[]
  budgets: UsageBudgetPosition[]
  allocations: UsageAllocation[]
  anomalies: UsageAnomaly[]
}

export type RepositoryBinding = {
  repositoryBindingId: string
  tenantId: string
  organizationId: string
  displayName: string
  gitProviderConnectionId: string
  repositoryPath: string
  cloneUrl: string
  defaultBranch: string
  workspacePolicy: { maxEnvironmentsPerUser: number }
  createdAt: number
  updatedAt: number
}

export type GitProviderConnection = {
  gitProviderConnectionId: string
  tenantId: string
  organizationId: string
  displayName: string
  provider: "github" | "gitlab" | "gitea" | "generic"
  endpoint: string
  credentialSecretId: string | null
  status: "active" | "disabled"
  createdAt: number
  updatedAt: number
}

export type EnvironmentBlueprint = {
  environmentBlueprintId: string
  version: number
  tenantId: string
  organizationId: string
  displayName: string
  repositoryBindingId: string
  runtime: {
    driver: string
    image: { reference: string; digest: string }
    resources: { cpuMillis: number; memoryBytes: number; workspaceDiskBytes: number; pidsLimit: number }
  }
  codingAgentProvider: string
  codingAgentMode: "auto" | "approve" | "smart_approve"
  requestedModelId?: string
  toolIds: string[]
  networkPolicy: string
  persistencePolicy: string
  autoSleepAfterSeconds?: number
  createdByUserId: string
  createdAt: number
}

export type Environment = {
  environmentId: string
  tenantId: string
  organizationId: string
  ownerUserId: string
  ownerRole: string
  displayName: string
  repositoryBindingId: string
  environmentBlueprintId: string
  blueprintVersion: number
  budgetId?: string
  workspaceId: string
  workspaceStatus: string
  assignedNodeId?: string
  activeRuntimeId?: string
  createdAt: number
  updatedAt: number
}

export type CodeNodeSummary = {
  nodeId: string
  displayName: string
  placement: { kind: "local"; requiresUserSession: boolean } | { kind: "cloud"; provider: string; region: string; availabilityZone?: string } | { kind: "enterprise"; siteId: string; networkZone: string; airGapped: boolean }
  status: "online" | "busy" | "sleeping" | "offline"
  capabilities: {
    resources: {
      cpuTotalMillis: number
      cpuAvailableMillis: number
      memoryTotalBytes: number
      memoryAvailableBytes: number
      diskTotalBytes: number
      diskAvailableBytes: number
    }
    maxActiveRuntimes: number
    supportsDirectConnection: boolean
    supportsEncryptedRelay: boolean
  }
  lastSeenAt: number
}

export type WorkspaceCommandResult =
  | { result: "accepted"; data: { commandId: string; workspaceId: string; observedStatus: string } }
  | { result: "workspace"; data: { workspaceId: string; status: string; assignedNodeId?: string; activeRuntimeId?: string } }
  | { result: "rejected"; data: { code: string; message: string } }

export type WorkspaceConnection = {
  workspaceId: string
  runtimeId: string
  nodeId: string
  endpoint: string
  access: { token: string; expiresAt: number }
  relay?: { endpoint: string; ticket: string; expiresAt: number }
}

export type SessionIndex = {
  sessionId: string
  tenantId: string
  organizationId: string
  ownerUserId: string
  ownerRole: string
  workspaceId: string
  environmentId?: string
  status: string
  lastRunId?: string
  usageReference?: string
  createdAt: number
  updatedAt: number
  lastRunAt?: number
}

export type GuardPolicyRelease = {
	definition: {
		contract_version: string
		release_id: string
		policy_id: string
		tenant_id: string
		organization_id?: string
		role_key?: string
		source?: string
		priority: number
		dispositions: { low: string; medium: string; high: string; critical: string }
		created_at: number
	}
	key_id: string
	signature: string
	active: boolean
	rollout_percentage: number
	activated_at?: number
}

export type GuardDetectorRelease = {
	definition: {
		contract_version: string
		release_id: string
		detector_id: string
		tenant_id: string
		organization_id?: string
		role_key?: string
		source?: string
		priority: number
		aggregation: string
		thresholds: { medium: number; high: number; critical: number }
		rules: Array<Record<string, unknown>>
		created_at: number
	}
	key_id: string
	signature: string
	active: boolean
	rollout_percentage: number
	activated_at?: number
}

export type GuardFinding = {
	finding_id: string
	decision_id: string
	tenant_id: string
	organization_id?: string
	user_id: string
	role_key: string
	device_id?: string
	source: string
	session_id: string
	conversation_revision: string
	message_id: string
	verdict: string
	risk_level: string
	reason_codes?: string[]
	allowed_actions: string[]
	message_digest: string
	attachment_digest: string
	context_digest: string
	policy_revision: string
	detector_release: string
	created_at: number
}

export type GuardFindingListItem = {
	finding: GuardFinding
	review_status: "pending" | "reviewed"
	review_id?: string
	review_outcome?: string
	review_reason?: string
	reviewed_at?: number
}

function sourceRequest<T>(path: string, method = "GET", input?: Record<string, unknown>) {
  return projectRequest<T>(`/api/sources/${path}`, input ? {
    method,
    headers: sourceMutationHeaders(),
    body: JSON.stringify(input),
  } : { method })
}

export function resourceClient(resource: string) {
  return {
    list(page = 1, pageSize = 20, search = "") {
      return projectRequest<Page<ConsoleRecord>>(pagePath(resource, page, pageSize, search))
    },
    create(input: Record<string, unknown>) {
      return projectRequest<ConsoleRecord>(`/api/console/${resource}`, {
        method: "POST",
        headers: mutationHeaders(),
        body: JSON.stringify(input),
      })
    },
    update(record: ConsoleRecord, input: Record<string, unknown>) {
      return projectRequest<ConsoleRecord>(`/api/console/${resource}/${encodeURIComponent(record.id)}`, {
        method: "PATCH",
        headers: mutationHeaders(record.updated_at),
        body: JSON.stringify(input),
      })
    },
    remove(record: ConsoleRecord) {
      return projectRequest<void>(`/api/console/${resource}/${encodeURIComponent(record.id)}`, {
        method: "DELETE",
        headers: mutationHeaders(record.updated_at),
      })
    },
  }
}

export const projectClient = {
  status() {
    return projectRequest<ProjectStatus>("/api/project/status")
  },
  overview() {
    return projectRequest<ConsoleOverview>("/api/console/overview")
  },
  monitoring: {
    snapshot: () => projectRequest<MonitoringSnapshot>("/api/monitoring/v2/snapshot"),
  },
  knowledge: {
    libraries: () => projectRequest<{ items: KnowledgeLibrary[]; next_after?: string; complete: boolean }>("/api/knowledge/libraries?limit=100"),
    createLibrary: (input: { name: string; description: string }) => projectRequest<KnowledgeLibrary>("/api/knowledge/libraries", {
      method: "POST",
      body: JSON.stringify({ client_id: `console-library-${crypto.randomUUID()}`, kind: "shared", ...input }),
    }),
    archiveLibrary: (library: KnowledgeLibrary) => projectRequest<KnowledgeLibrary>(`/api/knowledge/libraries/${encodeURIComponent(library.id)}/archive`, {
      method: "POST",
      body: JSON.stringify({ expected_revision: library.revision }),
    }),
    restoreLibrary: (library: KnowledgeLibrary) => projectRequest<KnowledgeLibrary>(`/api/knowledge/libraries/${encodeURIComponent(library.id)}/restore`, {
      method: "POST",
      body: JSON.stringify({ expected_revision: library.revision }),
    }),
    pages: (libraryID: string) => projectRequest<{ items: KnowledgePage[]; next_after?: string; complete: boolean }>(`/api/knowledge/libraries/${encodeURIComponent(libraryID)}/pages?limit=100&include_archived=true`),
    createPage: (libraryID: string, input: { title: string; content_type: string; parent_page_id?: string }) => projectRequest<{ page: KnowledgePage }>(`/api/knowledge/libraries/${encodeURIComponent(libraryID)}/pages`, {
      method: "POST",
      body: JSON.stringify({ client_id: `console-page-${crypto.randomUUID()}`, ...input }),
    }),
    sources: (libraryID: string) => projectRequest<KnowledgeLibrarySources>(`/api/knowledge/libraries/${encodeURIComponent(libraryID)}/sources?limit=100`),
    bindSource: (libraryID: string, datasourceKey: string, expectedRevision: number) => projectRequest<KnowledgeLibrary>(`/api/knowledge/libraries/${encodeURIComponent(libraryID)}/source`, {
      method: "PUT",
      body: JSON.stringify({ datasource_key: datasourceKey, expected_revision: expectedRevision }),
    }),
    documents: (libraryID: string) => projectRequest<{ items: KnowledgeDocument[]; next_after?: string; complete: boolean }>(`/api/knowledge/libraries/${encodeURIComponent(libraryID)}/documents?limit=100`),
  },
  lifecycle: {
    metrics: () => projectRequest<LifecycleMetrics>("/api/lifecycle/metrics"),
    policies: () => projectRequest<{ items: LifecyclePolicyVersion[]; count: number }>("/api/lifecycle/policies"),
    publishPolicy: (input: { policy: LifecycleRetentionPolicy; approval_ref?: string; change_plan_ref?: string; estimated_rows?: number; estimated_bytes?: number }, reason: string) => projectRequest<LifecyclePolicyVersion>("/api/lifecycle/policies", {
      method: "POST",
      headers: lifecycleMutationHeaders(reason),
      body: JSON.stringify(input),
    }),
    legalHolds: () => projectRequest<{ items: LifecycleLegalHold[]; count: number }>("/api/lifecycle/legal-holds?limit=100"),
    createLegalHold: (input: { owner?: string; resource_type?: string; resource_id?: string; reason: string; authority: string; starts_at: string; review_at: string; audit_evidence: string }, operationReason: string) => projectRequest<LifecycleLegalHold>("/api/lifecycle/legal-holds", {
      method: "POST",
      headers: lifecycleMutationHeaders(operationReason),
      body: JSON.stringify(input),
    }),
    endLegalHold: (holdID: string, input: { authority: string; evidence: string; ended_at: string }, operationReason: string) => projectRequest<LifecycleLegalHold>(`/api/lifecycle/legal-holds/${encodeURIComponent(holdID)}/end`, {
      method: "POST",
      headers: lifecycleMutationHeaders(operationReason),
      body: JSON.stringify(input),
    }),
    subjectRequests: () => projectRequest<{ items: LifecycleSubjectRequest[]; count: number }>("/api/lifecycle/subjects?limit=100"),
    createSubjectRequest: (input: { kind: "export" | "erase"; subject_type: string; subject_id: string; reason: string }, operationReason: string) => projectRequest<LifecycleSubjectRequest>("/api/lifecycle/subjects", {
      method: "POST",
      headers: lifecycleMutationHeaders(operationReason),
      body: JSON.stringify(input),
    }),
    subjectRequest: (requestID: string) => projectRequest<LifecycleSubjectRequest>(`/api/lifecycle/subjects/${encodeURIComponent(requestID)}`),
    verifySubjectRequest: (requestID: string, secondFactorRef: string, reason: string) => projectRequest<LifecycleSubjectRequest>(`/api/lifecycle/subjects/${encodeURIComponent(requestID)}/verify`, {
      method: "POST",
      headers: lifecycleMutationHeaders(reason),
      body: JSON.stringify({ second_factor_ref: secondFactorRef }),
    }),
    previewSubjectRequest: (requestID: string) => projectRequest<LifecycleSubjectRequest>(`/api/lifecycle/subjects/${encodeURIComponent(requestID)}/preview`, { method: "POST" }),
    approveSubjectRequest: (requestID: string, reason: string) => projectRequest<LifecycleSubjectRequest>(`/api/lifecycle/subjects/${encodeURIComponent(requestID)}/approve`, {
      method: "POST",
      headers: lifecycleMutationHeaders(reason, true),
    }),
    executeSubjectRequest: (requestID: string, reason: string) => projectRequest<LifecycleSubjectRequest>(`/api/lifecycle/subjects/${encodeURIComponent(requestID)}/execute`, {
      method: "POST",
      headers: lifecycleMutationHeaders(reason, true),
    }),
    downloadSubjectExport: (requestID: string) => projectRequest<{ data: string }>(`/api/lifecycle/subjects/${encodeURIComponent(requestID)}/download`),
    externalErasures: () => projectRequest<{ items: LifecycleExternalErasure[]; count: number }>("/api/lifecycle/external-erasures"),
    reconcileExternalErasure: (erasureID: string, evidence: string, reason: string) => projectRequest<LifecycleExternalErasure>(`/api/lifecycle/external-erasures/${encodeURIComponent(erasureID)}/reconcile`, {
      method: "POST",
      headers: lifecycleMutationHeaders(reason, true),
      body: JSON.stringify({ evidence }),
    }),
    archive: () => projectRequest<LifecycleArchiveEntry[]>("/api/lifecycle/archive?limit=100"),
  },
  audit: {
    events: (surface: "business" | "governance" | "operations", query: AuditQuery = {}) => projectRequest<AuditPage>(auditQueryPath(surface === "business" ? "events" : surface === "governance" ? "governance/events" : "system/events", query)),
    prepareBusinessExport: (query: AuditQuery) => projectRequest<AuditExportPrepared>("/api/audit/exports", {
      method: "POST",
      headers: new Headers({ "Idempotency-Key": `domainry-console-audit-${crypto.randomUUID()}` }),
      body: JSON.stringify({ format: "csv", filters: { event: query.event, object_key: query.object_key, record_id: query.record_id, actor_id: query.actor_id, role_key: query.role_key, created_from: query.created_from, created_to: query.created_to } }),
    }),
    downloadBusinessExport: (token: string) => projectDownload(`/api/audit/exports/downloads/${encodeURIComponent(token)}`),
    exportEvents: (surface: "governance" | "operations", query: AuditQuery = {}) => projectRequest<AuditPage>(auditQueryPath(surface === "governance" ? "governance/events/export" : "system/events/export", query)),
  },
  devices: resourceClient("devices"),
  roleModules: resourceClient("role-modules"),
  clientPolicies: resourceClient("client-policies"),
  enterpriseSettings: resourceClient("enterprise-settings"),
  assetBindings: resourceClient("asset-bindings"),
  codeMessageBindings: resourceClient("code-message-bindings"),
  organizations() {
    return projectRequest<SourceRecord[] | null>("/api/identity/organization-units").then((items) => identityResources(items, "organization_unit_id"))
  },
  members() {
    return projectRequest<SourceRecord[] | null>("/api/identity/users").then((items) => identityResources(items, "user_id"))
  },
  roles() {
    return projectRequest<SourceRecord[] | null>("/api/identity/roles").then((items) => identityResources(items, "role_id"))
  },
  identity: {
    authProviders: {
      list: () => projectRequest<IdentityAuthProvider[] | null>("/api/auth/providers").then((items) => items ?? []),
      check: (key: string) => projectRequest<IdentityAuthProviderSetup>(`/api/auth/providers/${encodeURIComponent(key)}/setup-check`),
      save: (key: string, input: Record<string, unknown>) => projectRequest<{ provider: IdentityAuthProvider; setup_check: IdentityAuthProviderSetup; effective: boolean }>(`/api/auth/providers/${encodeURIComponent(key)}/setup`, {
        method: "PUT",
        body: JSON.stringify(input),
      }),
    },
    loginPolicy: {
      get: () => projectRequest<IdentityLoginPolicy>("/api/identity/login-policy"),
      publish: (input: { local_password_enabled: boolean; require_mfa_when_enrolled: boolean; expected_revision: number }) => projectRequest<IdentityLoginPolicy>("/api/identity/login-policy", {
        method: "PUT",
        body: JSON.stringify(input),
      }),
    },
    enterpriseDomains: {
      list: () => projectRequest<IdentityEnterpriseDomain[] | null>("/api/identity/enterprise-domains").then((items) => items ?? []),
      create: (domain: string) => projectRequest<IdentityEnterpriseDomain>("/api/identity/enterprise-domains", {
        method: "POST",
        body: JSON.stringify({ domain }),
      }),
      verify: (domainID: string) => projectRequest<IdentityEnterpriseDomain>(`/api/identity/enterprise-domains/${encodeURIComponent(domainID)}/verify`, {
        method: "POST",
        body: "{}",
      }),
    },
    organizations: {
      create: async (input: Record<string, unknown>) => {
        const response = await projectRequest<SourceRecord | { resource: SourceRecord }>("/api/identity/organization-units", {
          method: "POST",
          headers: identityAuthoringHeaders("organization-unit", "empty"),
          body: JSON.stringify(input),
        })
        return identityResource(identityAuthoringResource(response), "organization_unit_id")
      },
      update: (id: string, patch: Record<string, unknown>) => identityUpdate<SourceRecord>(`/api/identity/organization-units/${encodeURIComponent(id)}`, "organization_unit_id", patch, "organization-unit"),
    },
    users: {
      create: (input: Record<string, unknown>) => projectRequest<SourceRecord>("/api/identity/users", { method: "POST", body: JSON.stringify(input) }).then((record) => identityResource(record, "user_id")),
      invite: (input: Record<string, unknown>) => projectRequest<SourceRecord>("/api/identity/invitations", { method: "POST", body: JSON.stringify(input) }).then((record) => identityResource(record, "user_id")),
      resendInvitation: (id: string) => projectRequest<SourceRecord>(`/api/identity/users/${encodeURIComponent(id)}/invitation`, { method: "POST", body: "{}" }),
      disableImpact: (id: string) => projectRequest<SourceRecord>(`/api/identity/users/${encodeURIComponent(id)}/disable-impact`),
      setStatus: (id: string, status: "active" | "disabled") => projectRequest<void>(`/api/identity/users/${encodeURIComponent(id)}/${status === "active" ? "enable" : "disable"}`, { method: "POST", body: "{}" }),
      unlock: (id: string) => projectRequest<SourceRecord>(`/api/identity/users/${encodeURIComponent(id)}/unlock`, { method: "POST", body: "{}" }),
      forceLogout: (id: string) => projectRequest<{ revoked_sessions: number }>(`/api/identity/users/${encodeURIComponent(id)}/force-logout`, { method: "POST", headers: identityIdempotencyHeaders("force_logout"), body: "{}" }),
      security: (id: string) => projectRequest<SourceRecord>(`/api/identity/users/${encodeURIComponent(id)}/security`),
      revokeMFA: (id: string, factorID: string) => projectRequest<SourceRecord>(`/api/identity/users/${encodeURIComponent(id)}/mfa/${encodeURIComponent(factorID)}`, { method: "DELETE" }),
      roleAssignments: (id: string) => projectRequest<SourceRecord[] | null>(`/api/identity/users/${encodeURIComponent(id)}/role-assignments`).then((items) => items ?? []),
      assignableRoles: (id: string) => projectRequest<SourceRecord[] | null>(`/api/identity/users/${encodeURIComponent(id)}/assignable-roles`).then((items) => identityResources(items, "role_id")),
      assignRole: async (id: string, roleID: string, grantReason: string) => {
        const path = `/api/identity/users/${encodeURIComponent(id)}/role-assignments`
        const current = await projectResponse<SourceRecord[] | null>(path)
        const expectedHash = current.headers.get("X-Resource-Hash")?.trim()
        if (!expectedHash) throw new Error("Identity 未返回角色分配并发资源哈希")
        return projectRequest<SourceRecord>(path, {
          method: "POST",
          headers: identityAuthoringHeaders("role-assignment", expectedHash),
          body: JSON.stringify({ role_id: roleID, grant_reason: grantReason }),
        })
      },
      revokeRole: (id: string, roleID: string) => projectRequest<void>(`/api/identity/users/${encodeURIComponent(id)}/role-assignments/${encodeURIComponent(roleID)}`, { method: "DELETE" }),
      effectiveAccess: (id: string) => projectRequest<SourceRecord>(`/api/identity/users/${encodeURIComponent(id)}/effective-access`),
    },
    serviceCredentials: {
      list: (userID: string) => projectRequest<SourceRecord[] | null>(`/api/identity/service-accounts/${encodeURIComponent(userID)}/credentials`).then((items) => items ?? []),
      create: (userID: string, input: Record<string, unknown>) => projectRequest<SourceRecord>(`/api/identity/service-accounts/${encodeURIComponent(userID)}/credentials`, {
        method: "POST",
        headers: identityIdempotencyHeaders("service_credential_create"),
        body: JSON.stringify(input),
      }),
      rotate: (userID: string, credentialID: string) => projectRequest<SourceRecord>(`/api/identity/service-accounts/${encodeURIComponent(userID)}/credentials/${encodeURIComponent(credentialID)}/rotate`, {
        method: "POST",
        headers: identityIdempotencyHeaders("service_credential_rotate"),
        body: "{}",
      }),
      revoke: (userID: string, credentialID: string) => projectRequest<void>(`/api/identity/service-accounts/${encodeURIComponent(userID)}/credentials/${encodeURIComponent(credentialID)}`, {
        method: "DELETE",
        headers: identityIdempotencyHeaders("service_credential_revoke"),
      }),
    },
    roles: {
      catalog: () => projectRequest<SourceRecord[] | null>("/api/identity/permissions").then((items) => items ?? []),
      detail: async (id: string) => {
        const response = await projectResponse<SourceRecord>(`/api/identity/roles/${encodeURIComponent(id)}/governance-detail`)
        const schemaHash = response.headers.get("X-Resource-Hash")?.trim()
        if (!schemaHash) throw new Error("Identity 未返回角色并发资源哈希")
        return { detail: response.data, schemaHash }
      },
      permissions: async (id: string) => {
        const response = await projectResponse<SourceRecord[] | null>(`/api/identity/roles/${encodeURIComponent(id)}/permissions`)
        const schemaHash = response.headers.get("X-Resource-Hash")?.trim()
        if (!schemaHash) throw new Error("Identity 未返回角色权限并发资源哈希")
        return { items: response.data ?? [], schemaHash }
      },
      fieldPermissions: async (id: string) => {
        const response = await projectResponse<SourceRecord[] | null>(`/api/identity/roles/${encodeURIComponent(id)}/field-permissions`)
        const schemaHash = response.headers.get("X-Resource-Hash")?.trim()
        if (!schemaHash) throw new Error("Identity 未返回字段权限并发资源哈希")
        return { items: response.data ?? [], schemaHash }
      },
      impactPreview: (id: string, role: SourceRecord) => projectRequest<RoleChangeImpact>(`/api/identity/roles/${encodeURIComponent(id)}/impact-preview`, {
        method: "POST",
        body: JSON.stringify({ role }),
      }),
      create: async (role: Record<string, unknown>, businessReason: string) => {
        const response = await projectResponse<SourceRecord>("/api/identity/roles", {
          method: "POST",
          headers: identityAuthoringHeaders("role", ""),
          body: JSON.stringify({ role, business_reason: businessReason }),
        })
        return identityResource(response.data, "key")
      },
      update: async (id: string, input: { name: string; description: string; business_reason: string }) => {
        const current = await projectClient.identity.roles.detail(id)
        return projectRequest<SourceRecord>(`/api/identity/roles/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: identityAuthoringHeaders("role", current.schemaHash),
          body: JSON.stringify(input),
        })
      },
      remove: async (id: string, businessReason: string) => {
        const current = await projectClient.identity.roles.detail(id)
        return projectRequest<void>(`/api/identity/roles/${encodeURIComponent(id)}`, {
          method: "DELETE",
          headers: identityAuthoringHeaders("role", current.schemaHash),
          body: JSON.stringify({ business_reason: businessReason }),
        })
      },
      publishPermissions: async (id: string, permissions: SourceRecord[], businessReason: string, schemaHash: string) => {
        const response = await projectResponse<SourceRecord[] | null>(`/api/identity/roles/${encodeURIComponent(id)}/permissions`, {
          method: "PUT",
          headers: identityAuthoringHeaders("role-permissions", schemaHash),
          body: JSON.stringify({ permissions, business_reason: businessReason }),
        })
        const nextHash = response.headers.get("X-Resource-Hash")?.trim()
        if (!nextHash) throw new Error("Identity 未返回发布后的角色权限哈希")
        return { items: response.data ?? [], schemaHash: nextHash }
      },
      publishFieldPermissions: async (id: string, fieldPermissions: SourceRecord[], businessReason: string, schemaHash: string) => {
        const response = await projectResponse<SourceRecord[] | null>(`/api/identity/roles/${encodeURIComponent(id)}/field-permissions`, {
          method: "PUT",
          headers: identityAuthoringHeaders("role-field-permissions", schemaHash),
          body: JSON.stringify({ field_permissions: fieldPermissions, business_reason: businessReason }),
        })
        const nextHash = response.headers.get("X-Resource-Hash")?.trim()
        if (!nextHash) throw new Error("Identity 未返回发布后的字段权限哈希")
        return { items: response.data ?? [], schemaHash: nextHash }
      },
    },
    access: {
      reports: () => projectRequest<AccessGovernanceReports>("/api/identity/access/report"),
      reviews: (status = "") => {
        const query = new URLSearchParams()
        if (status) query.set("status", status)
        const suffix = query.size ? `?${query.toString()}` : ""
        return projectRequest<{ items: AccessReview[]; total: number }>(`/api/identity/access-reviews${suffix}`)
      },
      createReview: (input: { period_start: string; period_end: string; due_at: string }) => projectRequest<AccessReview>("/api/identity/access-reviews", {
        method: "POST",
        body: JSON.stringify(input),
      }),
      decideReviewItem: (itemID: string, input: {
        decision: "keep" | "revoke" | "reduce_scope" | "set_expiry"
        replacement_role_id?: string
        expires_at?: string
        reason: string
        expected_version: number
      }) => projectRequest<{ item: AccessReviewItem; replayed: boolean }>(`/api/identity/access-review-items/${encodeURIComponent(itemID)}/decision`, {
        method: "POST",
        body: JSON.stringify({ ...input, idempotency_key: `domainry-console_access-review_${crypto.randomUUID()}` }),
      }),
    },
  },
  notifications(query = "") {
    const params = new URLSearchParams({ mailbox: "inbox", limit: "50" })
    if (query.trim()) params.set("query", query.trim())
    return projectRequest<CursorPage<SourceRecord>>(`/api/notification/inbox?${params.toString()}`)
  },
  audit(query = "") {
    const params = new URLSearchParams({ page_size: "100" })
    if (query.trim()) params.set("query", query.trim())
    return projectRequest<CursorPage<SourceRecord>>(`/api/audit/governance/events?${params.toString()}`)
  },
  integration: {
    catalog: () => projectRequest<{ connectors: SourceRecord[]; connections: IntegrationConnection[]; count: number }>("/api/integration/catalog"),
    connections: () => projectRequest<{ connections: IntegrationConnection[]; count: number }>("/api/integration/connections"),
    upsertConnection: (key: string, input: Omit<IntegrationConnection, "key" | "tenant_id" | "created_by" | "created_at" | "updated_at">) => projectRequest<IntegrationConnection>(`/api/integration/connections/${encodeURIComponent(key)}`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),
    disableConnection: (key: string) => projectRequest<IntegrationConnection>(`/api/integration/connections/${encodeURIComponent(key)}/disable`, { method: "POST", body: "{}" }),
    testConnection: (key: string, operation: string, payload: SourceRecord) => projectRequest<SourceRecord>(`/api/integration/connections/${encodeURIComponent(key)}/test-operation`, {
      method: "POST",
      body: JSON.stringify({ operation, payload }),
    }),
    events: (status = "") => {
      const query = new URLSearchParams()
      if (status) query.set("status", status)
      const suffix = query.size ? `?${query.toString()}` : ""
      return projectRequest<{ events: IntegrationEvent[]; count: number }>(`/api/integration/events${suffix}`)
    },
    replayEvent: (id: string) => projectRequest<IntegrationEvent>(`/api/integration/events/${encodeURIComponent(id)}/replay`, { method: "POST", body: "{}" }),
    invocations: (status = "") => {
      const query = new URLSearchParams({ limit: "100" })
      if (status) query.set("status", status)
      return projectRequest<{ invocations: IntegrationInvocation[]; count: number }>(`/api/integration/invocations?${query.toString()}`)
    },
    oauthApplications: () => projectRequest<{ applications: IntegrationOAuthApplication[] }>("/api/integration/oauth-applications"),
    upsertOAuthApplication: (key: string, input: {
      connector_key: string
      provider_key: string
      name: string
      client_id: string
      client_secret?: string
      redirect_uri: string
      scopes: string[]
      connection_config?: SourceRecord
      enabled: boolean
      expected_updated_at?: string
    }) => projectRequest<IntegrationOAuthApplication>(`/api/integration/oauth-applications/${encodeURIComponent(key)}`, { method: "PUT", body: JSON.stringify(input) }),
    oauthAuthorizationOptions: () => projectRequest<{ options: IntegrationOAuthAuthorizationOption[] }>("/api/integration/oauth-authorizations/options"),
    startOAuthAuthorization: (input: { application_key: string; name: string; scope: "personal" | "tenant"; scopes: string[] }) => projectRequest<IntegrationOAuthAuthorizationSession>("/api/integration/oauth-authorizations", { method: "POST", body: JSON.stringify(input) }),
    oauthAuthorization: (sessionID: string) => projectRequest<IntegrationOAuthAuthorizationSession>(`/api/integration/oauth-authorizations/${encodeURIComponent(sessionID)}`),
    completeOAuthAuthorization: (input: { state: string; code?: string; error?: string }) => projectRequest<IntegrationOAuthAuthorizationSession>("/api/integration/oauth-authorizations/callback", { method: "POST", body: JSON.stringify(input) }),
    webhookSubscriptions: () => projectRequest<{ subscriptions: IntegrationWebhookSubscription[]; count: number }>("/api/integration/webhook-subscriptions"),
    upsertWebhookSubscription: (key: string, input: Omit<IntegrationWebhookSubscription, "key" | "tenant_id" | "created_by" | "created_at" | "updated_at" | "disabled_at">) => projectRequest<IntegrationWebhookSubscription>(`/api/integration/webhook-subscriptions/${encodeURIComponent(key)}`, { method: "PUT", body: JSON.stringify(input) }),
    disableWebhookSubscription: (key: string) => projectRequest<IntegrationWebhookSubscription>(`/api/integration/webhook-subscriptions/${encodeURIComponent(key)}/disable`, { method: "POST", body: "{}" }),
    deleteWebhookSubscription: (key: string) => projectRequest<void>(`/api/integration/webhook-subscriptions/${encodeURIComponent(key)}`, { method: "DELETE" }),
    externalIdentities: () => projectRequest<{ identities: IntegrationExternalIdentity[]; count: number }>("/api/integration/external-identities"),
    upsertExternalIdentity: (key: string, input: Omit<IntegrationExternalIdentity, "key" | "tenant_id" | "created_by" | "created_at" | "updated_at" | "disabled_at" | "last_resolved_at">) => projectRequest<IntegrationExternalIdentity>(`/api/integration/external-identities/${encodeURIComponent(key)}`, { method: "PUT", body: JSON.stringify(input) }),
    disableExternalIdentity: (key: string) => projectRequest<IntegrationExternalIdentity>(`/api/integration/external-identities/${encodeURIComponent(key)}/disable`, { method: "POST", body: "{}" }),
    resolveExternalIdentity: (provider: string, externalSubject: string) => projectRequest<IntegrationExternalIdentity>("/api/integration/external-identities/resolve", { method: "POST", body: JSON.stringify({ provider, external_subject: externalSubject }) }),
    apiKeys: () => projectRequest<{ api_keys: IntegrationAPIKey[]; count: number }>("/api/integration/api-keys"),
    createAPIKey: (input: { key?: string; name?: string; actor_id: string; role_key: string; scopes?: string[]; expires_at?: string }) => projectRequest<IntegrationAPIKeyCredential>("/api/integration/api-keys", { method: "POST", body: JSON.stringify(input) }),
    disableAPIKey: (key: string) => projectRequest<IntegrationAPIKey>(`/api/integration/api-keys/${encodeURIComponent(key)}/disable`, { method: "POST", body: "{}" }),
    rotateAPIKey: (key: string) => projectRequest<IntegrationAPIKeyCredential>(`/api/integration/api-keys/${encodeURIComponent(key)}/rotate`, { method: "POST", body: "{}" }),
  },
  scheduler: {
    definitions: () => projectRequest<{ items: SchedulerDefinition[]; count: number }>("/api/scheduler/definitions"),
    state: () => projectRequest<SchedulerState>("/api/scheduler/state"),
    plans: (productKey = "domainry_console") => projectRequest<SchedulerPlanPage>(`/api/scheduler/plans?${new URLSearchParams({ product_key: productKey, limit: "100" }).toString()}`),
    createPlan: (input: SchedulerPlanWrite & { client_id: string; status?: SchedulerPlan["status"] }, reason: string) => projectRequest<SchedulerPlanReceipt>("/api/scheduler/plans", {
      method: "POST",
      headers: schedulerCommandHeaders(reason),
      body: JSON.stringify(input),
    }),
    updatePlan: (planID: string, input: SchedulerPlanWrite & { expected_revision: number }, reason: string) => projectRequest<SchedulerPlanReceipt>(`/api/scheduler/plans/${encodeURIComponent(planID)}`, {
      method: "PUT",
      headers: schedulerCommandHeaders(reason),
      body: JSON.stringify(input),
    }),
    pausePlan: (planID: string, productKey: string, expectedRevision: number, reason: string) => projectRequest<SchedulerPlanReceipt>(`/api/scheduler/plans/${encodeURIComponent(planID)}/pause`, {
      method: "POST",
      headers: schedulerCommandHeaders(reason),
      body: JSON.stringify({ owner: { product_key: productKey }, expected_revision: expectedRevision }),
    }),
    resumePlan: (planID: string, productKey: string, expectedRevision: number, reason: string) => projectRequest<SchedulerPlanReceipt>(`/api/scheduler/plans/${encodeURIComponent(planID)}/resume`, {
      method: "POST",
      headers: schedulerCommandHeaders(reason),
      body: JSON.stringify({ owner: { product_key: productKey }, expected_revision: expectedRevision }),
    }),
    deletePlan: (planID: string, productKey: string, expectedRevision: number, reason: string) => projectRequest<{ plan_id: string; revision: number; deleted: boolean; replay?: boolean }>(`/api/scheduler/plans/${encodeURIComponent(planID)}`, {
      method: "DELETE",
      headers: schedulerCommandHeaders(reason, true),
      body: JSON.stringify({ owner: { product_key: productKey }, expected_revision: expectedRevision }),
    }),
    simulate: (key: string) => projectRequest<SourceRecord>(`/api/scheduler/definitions/${encodeURIComponent(key)}/simulate`, { method: "POST" }),
    run: (key: string, reason: string) => projectRequest<SchedulerRun>(`/api/scheduler/definitions/${encodeURIComponent(key)}/run`, {
      method: "POST",
      headers: schedulerCommandHeaders(reason),
    }),
    reschedule: (key: string, nextRunAt: string, reason: string) => projectRequest<SourceRecord>(`/api/scheduler/definitions/${encodeURIComponent(key)}/reschedule`, {
      method: "POST",
      headers: schedulerCommandHeaders(reason),
      body: JSON.stringify({ next_run_at: nextRunAt }),
    }),
    retry: (runID: string, reason: string) => projectRequest<SchedulerRun>(`/api/scheduler/runs/${encodeURIComponent(runID)}/retry`, {
      method: "POST",
      headers: schedulerCommandHeaders(reason),
    }),
    cancel: (runID: string, reason: string) => projectRequest<SchedulerRun>(`/api/scheduler/runs/${encodeURIComponent(runID)}/cancel`, {
      method: "POST",
      headers: schedulerCommandHeaders(reason, true),
    }),
    resolveDeadLetter: (runID: string, note: string) => projectRequest<SchedulerDeadLetter>(`/api/scheduler/dead-letters/${encodeURIComponent(runID)}/resolve`, {
      method: "POST",
      headers: schedulerCommandHeaders(note, true),
      body: JSON.stringify({ note }),
    }),
    requeueDeadLetter: (runID: string, note: string) => projectRequest<SchedulerRun>(`/api/scheduler/dead-letters/${encodeURIComponent(runID)}/requeue`, {
      method: "POST",
      headers: schedulerCommandHeaders(note, true),
      body: JSON.stringify({ note }),
    }),
  },
  delivery: {
    runs: () => projectRequest<{ data: DeliveryRun[] }>("/api/delivery/delivery-runs"),
    run: (runID: string) => projectRequest<DeliveryRun>(`/api/delivery/delivery-runs/${encodeURIComponent(runID)}`),
    command: (run: DeliveryRun, command: string, payload: Record<string, unknown>, reason: string, confirmed = false) => projectRequest<DeliveryRun>(`/api/delivery/delivery-runs/${encodeURIComponent(run.id)}/commands`, {
      method: "POST",
      headers: deliveryCommandHeaders(reason, confirmed),
      body: JSON.stringify({
        client_id: `domainry-console-delivery-${crypto.randomUUID()}`,
        expected_revision: run.revision,
        type: command,
        payload,
      }),
    }),
  },
  models: {
    list: () => sourceRequest<{ items: ModelEntry[]; total: number }>("model/models"),
    create: (input: Record<string, unknown>) => sourceRequest<ModelEntry>("model/models", "POST", input),
    update: (id: string, input: Record<string, unknown>) => sourceRequest<ModelEntry>(`model/models/${encodeURIComponent(id)}`, "PUT", input),
    status: (id: string, input: Record<string, unknown>) => sourceRequest<ModelEntry>(`model/models/${encodeURIComponent(id)}/status`, "POST", input),
  },
  modelPolicies: {
    list: () => sourceRequest<{ items: ModelPolicy[]; total: number }>("model/policies"),
    create: (input: Record<string, unknown>) => sourceRequest<ModelPolicy>("model/policies", "POST", input),
    update: (id: string, input: Record<string, unknown>) => sourceRequest<ModelPolicy>(`model/policies/${encodeURIComponent(id)}`, "PUT", input),
    status: (id: string, input: Record<string, unknown>) => sourceRequest<ModelPolicy>(`model/policies/${encodeURIComponent(id)}/status`, "POST", input),
  },
  budgets: {
    list: () => sourceRequest<{ items: Budget[]; total: number }>("usage/budgets"),
    create: (input: Record<string, unknown>) => sourceRequest<Budget>("usage/budgets", "POST", input),
    update: (id: string, input: Record<string, unknown>) => sourceRequest<Budget>(`usage/budgets/${encodeURIComponent(id)}`, "PUT", input),
    status: (id: string, input: Record<string, unknown>) => sourceRequest<Budget>(`usage/budgets/${encodeURIComponent(id)}/status`, "POST", input),
  },
  usage: (limit = 100) => projectRequest<{ items: UsageEvent[]; total: number }>(`/api/sources/usage/ledger?limit=${limit}`),
  usageAnalytics: () => projectRequest<UsageAnalytics>("/api/sources/usage/analytics"),
  usageExport: (from: string, to: string) => projectDownload(`/api/sources/usage/ledger/export?${new URLSearchParams({ from, to }).toString()}`),
  secrets: {
    list: () => sourceRequest<{ items: SecretMetadata[]; total: number }>("secret/secrets"),
    create: (input: Record<string, unknown>) => sourceRequest<SecretMetadata>("secret/secrets", "POST", input),
    rotate: (id: string, input: Record<string, unknown>) => sourceRequest<SecretMetadata>(`secret/secrets/${encodeURIComponent(id)}/rotate`, "POST", input),
    revoke: (id: string, input: Record<string, unknown>) => sourceRequest<SecretMetadata>(`secret/secrets/${encodeURIComponent(id)}/revoke`, "POST", input),
  },
  code: {
    nodes: {
      list: () => codeRequest<{ items: CodeNodeSummary[] }>("nodes"),
    },
    gitProviderConnections: {
      list: () => codeRequest<{ items: GitProviderConnection[] }>("git-provider-connections"),
      create: (input: Record<string, unknown>) => codeRequest<GitProviderConnection>("git-provider-connections", "POST", input),
    },
    repositories: {
      list: () => codeRequest<{ items: RepositoryBinding[] }>("repository-bindings"),
      create: (input: Record<string, unknown>) => codeRequest<RepositoryBinding>("repository-bindings", "POST", input),
    },
    blueprints: {
      list: () => codeRequest<{ items: EnvironmentBlueprint[] }>("environment-blueprints"),
      create: (input: Record<string, unknown>) => codeRequest<EnvironmentBlueprint>("environment-blueprints", "POST", input),
    },
    environments: {
      list: () => codeRequest<{ items: Environment[] }>("environments"),
      create: (input: Record<string, unknown>) => codeRequest<Environment>("environments", "POST", input),
    },
    workspaces: {
      command: (input: Record<string, unknown>) => codeRequest<WorkspaceCommandResult>("workspaces/command", "POST", input),
      connection: (workspaceId: string) => codeRequest<WorkspaceConnection>(`workspaces/${encodeURIComponent(workspaceId)}/connection`),
    },
    sessions: {
      list: () => codeRequest<{ items: SessionIndex[] }>("session-index"),
    },
  },
	guard: {
		policies: {
			list: () => guardRequest<{ items: GuardPolicyRelease[] }>("policies"),
			create: (input: Record<string, unknown>) => guardRequest<GuardPolicyRelease>("policies", "POST", input),
			activate: (id: string, rolloutPercentage: number) => guardRequest<GuardPolicyRelease>(`policies/${encodeURIComponent(id)}/activate`, "POST", { rollout_percentage: rolloutPercentage }),
			deactivate: (id: string) => guardRequest<GuardPolicyRelease>(`policies/${encodeURIComponent(id)}/deactivate`, "POST", {}),
		},
		detectors: {
			list: () => guardRequest<{ items: GuardDetectorRelease[] }>("detectors"),
			create: (input: Record<string, unknown>) => guardRequest<GuardDetectorRelease>("detectors", "POST", input),
			activate: (id: string, rolloutPercentage: number) => guardRequest<GuardDetectorRelease>(`detectors/${encodeURIComponent(id)}/activate`, "POST", { rollout_percentage: rolloutPercentage }),
			deactivate: (id: string) => guardRequest<GuardDetectorRelease>(`detectors/${encodeURIComponent(id)}/deactivate`, "POST", {}),
		},
		findings: {
			list: (status = "pending") => guardRequest<{ total: number; items: GuardFindingListItem[] }>(`findings?status=${encodeURIComponent(status)}&limit=100`),
			review: (id: string, outcome: "approve" | "reject", reason: string) => guardRequest<Record<string, unknown>>(`findings/${encodeURIComponent(id)}/review`, "POST", { outcome, reason }),
		},
		feedback: (decisionID: string, kind: "false_positive" | "false_negative" | "confirmed_threat") => guardRequest<Record<string, unknown>>("feedback", "POST", { decision_id: decisionID, kind }),
	},
}

export async function searchEnterpriseAssets(query: string, accessibleRoutes: string[]): Promise<EnterpriseAssetSearchResult[]> {
  const needle = query.trim().toLocaleLowerCase()
  if (needle.length < 2) return []
  const routes = new Set(accessibleRoutes)
  const searches: Array<Promise<EnterpriseAssetSearchResult[]>> = []

  if (routes.has("asset-bindings")) searches.push(projectClient.assetBindings.list(1, 40, query).then((page) => page.items.map((item) => assetResult({
    id: item.id, kind: "资产绑定", label: textField(item, "name", "asset_type", "id"), description: textField(item, "target_name", "target_id", "scope"), source_owner: "domainry-console", route: "asset-bindings", status: textField(item, "status"),
  }))))
  if (routes.has("models")) searches.push(Promise.all([projectClient.models.list(), projectClient.modelPolicies.list()]).then(([models, policies]) => [
    ...models.items.map((item) => assetResult({ id: item.model_id, kind: "模型", label: item.display_name || item.key, description: `${item.provider} · ${item.provider_model}`, source_owner: "domainry-model", route: "models", status: item.status })),
    ...policies.items.map((item) => assetResult({ id: item.policy_id, kind: "模型访问策略", label: item.name, description: `${modelPolicyScope(item.scope)} · ${item.allowed_model_ids.length} 个允许模型`, source_owner: "domainry-model", route: "models", status: item.status })),
  ]))
  if (routes.has("repositories")) searches.push(projectClient.code.repositories.list().then((page) => page.items.map((item) => assetResult({
    id: item.repositoryBindingId, kind: "代码库", label: item.displayName, description: item.repositoryPath, source_owner: "domainry-code-control", route: "repositories",
  }))))
  if (routes.has("blueprints")) searches.push(projectClient.code.blueprints.list().then((page) => page.items.map((item) => assetResult({
    id: item.environmentBlueprintId, kind: "环境模板", label: item.displayName, description: `${item.repositoryBindingId} · v${item.version}`, source_owner: "domainry-code-control", route: "blueprints",
  }))))
  if (routes.has("environments")) searches.push(projectClient.code.environments.list().then((page) => page.items.map((item) => assetResult({
    id: item.environmentId, kind: "环境", label: item.displayName, description: `${item.repositoryBindingId} · ${item.organizationId}`, source_owner: "domainry-code-control", route: "environments", status: item.status,
  }))))
  if (routes.has("knowledge")) searches.push(projectClient.knowledge.libraries().then((page) => page.items.map((item) => assetResult({
    id: item.id, kind: "知识库", label: item.name, description: item.description, source_owner: "domainry-knowledge", route: "knowledge", status: item.archived ? "archived" : "active",
  }))))
  if (routes.has("integrations")) searches.push(searchIntegrationAssets())
  if (routes.has("automations")) searches.push(projectClient.scheduler.definitions().then((page) => page.items.map((item) => assetResult({
    id: item.key, kind: "自动化定义", label: item.name || item.key, description: `${item.schedule_type || "schedule"} · ${item.timezone || "UTC"}`, source_owner: "domainry-scheduler", route: "automations", status: item.status,
  }))))
  if (routes.has("guard")) searches.push(Promise.all([projectClient.guard.policies.list(), projectClient.guard.detectors.list()]).then(([policies, detectors]) => [
    ...policies.items.map((item) => assetResult({ id: item.definition.policy_id, kind: "Guard 策略", label: item.definition.policy_id, description: `${item.definition.release_id} · priority ${item.definition.priority}`, source_owner: "domainry-guard", route: "guard", status: item.active ? "active" : "inactive" })),
    ...detectors.items.map((item) => assetResult({ id: item.definition.detector_id, kind: "Guard 检测器", label: item.definition.detector_id, description: `${item.definition.release_id} · ${item.definition.aggregation}`, source_owner: "domainry-guard", route: "guard", status: item.active ? "active" : "inactive" })),
  ]))

  const settled = await Promise.allSettled(searches)
  return settled.flatMap((result) => result.status === "fulfilled" ? result.value : [])
    .filter((item) => `${item.kind} ${item.label} ${item.description} ${item.source_owner} ${item.id}`.toLocaleLowerCase().includes(needle))
    .sort((left, right) => assetSearchRank(left, needle) - assetSearchRank(right, needle) || left.label.localeCompare(right.label, "zh-CN"))
    .slice(0, 24)
}

async function searchIntegrationAssets(): Promise<EnterpriseAssetSearchResult[]> {
  const sources = await Promise.allSettled([
    projectClient.integration.catalog().then((catalog) => [
      ...catalog.connectors.map((item) => assetResult({ id: textField(item, "key", "id"), kind: "Connector", label: textField(item, "name", "label", "key"), description: textField(item, "description", "provider"), source_owner: "domainry-connectors", route: "integrations", status: textField(item, "status") })),
      ...catalog.connections.map((item) => assetResult({ id: item.key, kind: "企业连接", label: item.name || item.key, description: `${item.connector_key} · ${item.provider_key}`, source_owner: "domainry-integration", route: "integrations", status: item.status })),
    ]),
    projectClient.integration.oauthApplications().then((page) => page.applications.map((item) => assetResult({ id: item.key, kind: "OAuth 应用", label: item.name || item.key, description: `${item.connector_key} · ${item.provider_key}`, source_owner: "domainry-integration", route: "integrations", status: item.enabled ? "active" : "disabled" }))),
    projectClient.integration.webhookSubscriptions().then((page) => page.subscriptions.map((item) => assetResult({ id: item.key, kind: "Webhook Subscription", label: item.name || item.key, description: `${item.connector_key} · ${item.connection_key}`, source_owner: "domainry-integration", route: "integrations", status: item.status }))),
    projectClient.integration.externalIdentities().then((page) => page.identities.map((item) => assetResult({ id: item.key, kind: "外部身份", label: item.external_name || item.external_subject, description: `${item.provider} · ${item.actor_id}`, source_owner: "domainry-integration", route: "integrations", status: item.status }))),
    projectClient.integration.apiKeys().then((page) => page.api_keys.map((item) => assetResult({ id: item.key, kind: "API Key", label: item.name || item.key, description: `${item.actor_id} · ${item.role_key}`, source_owner: "domainry-integration", route: "integrations", status: item.status }))),
  ])
  return sources.flatMap((source) => source.status === "fulfilled" ? source.value : [])
}

function assetResult(value: EnterpriseAssetSearchResult): EnterpriseAssetSearchResult {
  return { ...value, label: value.label || value.id, description: value.description || value.id }
}

function textField(value: Record<string, unknown>, ...keys: string[]) {
  for (const key of keys) {
    const text = String(value[key] ?? "").trim()
    if (text) return text
  }
  return ""
}

function modelPolicyScope(scope: ModelPolicy["scope"]) {
  const values = Object.entries(scope).filter(([, value]) => value).map(([key, value]) => `${key}=${value}`)
  return values.length ? values.join(" · ") : "企业全局"
}

function assetSearchRank(item: EnterpriseAssetSearchResult, needle: string) {
  const label = item.label.toLocaleLowerCase()
  if (label === needle) return 0
  if (label.startsWith(needle)) return 1
  if (label.includes(needle)) return 2
  return 3
}
