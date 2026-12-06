import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from "react"
import { Activity, Check, KeyRound, Link2, Pencil, PlugZap, Plus, RefreshCw, ShieldCheck, TestTube2, Webhook, X } from "lucide-react"

import type { IdentitySession } from "@/auth-client"
import { AccessibleDialog } from "@/components/AccessibleDialog"
import { useConfirmation } from "@/components/ConfirmationDialog"
import { FailureNotice, SurfaceState } from "@/components/SurfaceState"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  projectClient,
  type IntegrationConnection,
  type IntegrationEvent,
  type IntegrationInvocation,
  type SourceRecord,
} from "@/project-client"
import { IntegrationAPIKeysPanel, IntegrationExternalIdentityPanel, IntegrationOAuthPanel, IntegrationWebhookPanel } from "@/pages/IntegrationGovernancePanels"

type Tab = "connections" | "oauth" | "webhooks" | "identities" | "api-keys" | "events" | "invocations"

export function IntegrationsPage({ session }: { session: IdentitySession }) {
  const confirm = useConfirmation()
  const tabs = useMemo(() => [
    has(session, "integration.connections.list") && { key: "connections" as const, label: "连接", icon: PlugZap },
    (has(session, "integration.oauth_applications.list") || has(session, "integration.oauth_authorizations.options")) && { key: "oauth" as const, label: "OAuth", icon: Link2 },
    has(session, "integration.webhook_subscriptions.list") && { key: "webhooks" as const, label: "Webhook", icon: Webhook },
    has(session, "integration.external_identities.list") && { key: "identities" as const, label: "外部身份", icon: ShieldCheck },
    has(session, "integration.api_keys.list") && { key: "api-keys" as const, label: "API Key", icon: KeyRound },
    has(session, "integration.events.list") && { key: "events" as const, label: "入站事件", icon: RefreshCw },
    has(session, "integration.invocations.list") && { key: "invocations" as const, label: "调用记录", icon: Activity },
  ].filter(Boolean) as Array<{ key: Tab; label: string; icon: typeof PlugZap }>, [session])
  const [tab, setTab] = useState<Tab>(tabs[0]?.key ?? "connections")
  const [connections, setConnections] = useState<IntegrationConnection[]>([])
  const [events, setEvents] = useState<IntegrationEvent[]>([])
  const [invocations, setInvocations] = useState<IntegrationInvocation[]>([])
  const [catalog, setCatalog] = useState<SourceRecord[]>([])
  const [status, setStatus] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const [editing, setEditing] = useState<IntegrationConnection | null | undefined>(undefined)
  const [testing, setTesting] = useState<IntegrationConnection | null>(null)
  const canCatalog = has(session, "integration.catalog.read")
  const canUpsert = has(session, "integration.connections.upsert")
  const canDisable = has(session, "integration.connections.disable")
  const canTest = has(session, "integration.connections.test_operation")
  const canReplay = has(session, "integration.events.replay")

  useEffect(() => {
    if (!tabs.some((candidate) => candidate.key === tab) && tabs[0]) setTab(tabs[0].key)
  }, [tab, tabs])

  const load = useCallback(() => {
    setLoading(true); setError(null)
    const request = tab === "connections"
      ? Promise.all([
        projectClient.integration.connections(),
        canCatalog ? projectClient.integration.catalog() : Promise.resolve({ connectors: [], connections: [], count: 0 }),
      ]).then(([result, catalogResult]) => { setConnections(result.connections); setCatalog(catalogResult.connectors) })
      : tab === "events"
        ? projectClient.integration.events(status).then((result) => setEvents(result.events))
        : tab === "invocations"
          ? projectClient.integration.invocations(status).then((result) => setInvocations(result.invocations))
          : Promise.resolve()
    void request.catch((cause) => setError(cause)).finally(() => setLoading(false))
  }, [canCatalog, status, tab])

  useEffect(load, [load])

  async function disable(connection: IntegrationConnection) {
    if (!await confirm({ title: "停用集成连接", description: `“${connection.name || connection.key}”将停止新的 Provider 调用。`, confirmLabel: "停用连接", tone: "danger" })) return
    try { await projectClient.integration.disableConnection(connection.key); setNotice("集成连接已停用"); load() } catch (cause) { setError(cause) }
  }

  async function replay(event: IntegrationEvent) {
    if (!await confirm({ title: "重新投递事件", description: `事件 ${event.event_id} 将通过 Integration 的幂等执行链重新投递。`, confirmLabel: "重新投递" })) return
    try { await projectClient.integration.replayEvent(event.event_id); setNotice("事件已进入重放流程"); load() } catch (cause) { setError(cause) }
  }

  return <div className="workspace-page">
    <header className="page-heading"><div><p className="page-eyebrow">Integration Control Plane</p><h1>企业集成</h1><p>连接配置、凭据引用、入站事件和调用证据由 Integration 持有；Console 不保存 Provider Token 或事件正文副本。</p></div>{tab === "connections" && canUpsert && <Button onClick={() => setEditing(null)}><Plus />新建连接</Button>}</header>
    <div className="owner-strip"><span><Check />权威数据源</span><code>domainry-integration</code><span className="owner-status">Secret Reference · 幂等事件</span></div>
    <div className="integration-boundary"><PlugZap /><div><strong>连接和凭据分离</strong><span>连接只保存 Secret Key 引用。测试与重放由 Integration 执行并写入 Invocation/Event 证据，浏览器不接触实际凭据。</span></div></div>
    <div className="integration-tabs guard-tabs" role="tablist" aria-label="企业集成视图">{tabs.map((candidate) => { const Icon = candidate.icon; return <button key={candidate.key} role="tab" aria-selected={tab === candidate.key} className={tab === candidate.key ? "is-active" : ""} onClick={() => { setStatus(""); setTab(candidate.key) }}><Icon />{candidate.label}</button> })}</div>
    {notice && <div className="notice success"><Check />{notice}<button aria-label="关闭" onClick={() => setNotice("")}><X /></button></div>}
    {error != null && <FailureNotice cause={error} action={load} actionLabel="重试" />}
    {!tabs.length ? <SurfaceState tone="denied" icon={<PlugZap />} title="没有企业集成读取权限" description="请分配 Integration 的连接、OAuth、Webhook、身份、凭据或执行证据 Capability。" /> : tab === "connections" ? <ConnectionsTable values={connections} loading={loading} canEdit={canUpsert} canDisable={canDisable} canTest={canTest} onEdit={setEditing} onDisable={disable} onTest={setTesting} /> : tab === "oauth" ? <IntegrationOAuthPanel session={session} /> : tab === "webhooks" ? <IntegrationWebhookPanel session={session} /> : tab === "identities" ? <IntegrationExternalIdentityPanel session={session} /> : tab === "api-keys" ? <IntegrationAPIKeysPanel session={session} /> : <OperationsTable tab={tab} loading={loading} events={events} invocations={invocations} status={status} onStatus={setStatus} canReplay={canReplay} onReplay={replay} />}
    {editing !== undefined && <ConnectionEditor value={editing} catalog={catalog} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); setNotice("集成连接已保存"); load() }} />}
    {testing && <ConnectionTestDialog connection={testing} onClose={() => setTesting(null)} onTested={() => { setTesting(null); setNotice("连接测试已完成，调用证据已记录"); load() }} />}
  </div>
}

function ConnectionsTable({ values, loading, canEdit, canDisable, canTest, onEdit, onDisable, onTest }: { values: IntegrationConnection[]; loading: boolean; canEdit: boolean; canDisable: boolean; canTest: boolean; onEdit: (value: IntegrationConnection) => void; onDisable: (value: IntegrationConnection) => void; onTest: (value: IntegrationConnection) => void }) {
  return <section className="catalog-section"><header><div><p className="page-eyebrow">Connections</p><h2>企业连接</h2><p>Connector 定义决定 Provider 能力；每个连接只引用 Integration 管理的凭据。</p></div><span className="table-total">共 {values.length} 条</span></header><div className="data-region" aria-busy={loading}>{loading ? <Loading /> : values.length ? <table className="data-table"><thead><tr><th>连接</th><th>Connector</th><th>Provider</th><th>Secret 引用</th><th>状态</th><th>更新时间</th><th className="actions-column">操作</th></tr></thead><tbody>{values.map((connection) => <tr key={connection.key}><td data-label="连接"><strong>{connection.name || connection.key}</strong><small className="table-description">{connection.key}</small></td><td data-label="Connector" className="mono">{connection.connector_key}</td><td data-label="Provider" className="mono">{connection.provider_key}</td><td data-label="Secret 引用">{Object.keys(connection.secret_refs ?? {}).length} 项</td><td data-label="状态"><span className={`status-label status-${connection.status}`}>{statusLabel(connection.status)}</span></td><td data-label="更新时间">{formatDate(connection.updated_at)}</td><td data-label="操作" className="row-actions integration-actions">{canTest && connection.status === "active" && <Button size="sm" variant="outline" onClick={() => onTest(connection)}><TestTube2 />测试</Button>}{canEdit && <Button size="icon" variant="ghost" aria-label="编辑连接" onClick={() => onEdit(connection)}><Pencil /></Button>}{canDisable && connection.status === "active" && <Button size="sm" variant="ghost" onClick={() => onDisable(connection)}>停用</Button>}</td></tr>)}</tbody></table> : <SurfaceState tone="empty" icon={<PlugZap />} title="还没有企业连接" description="从 Connector Catalog 选择能力并创建第一个连接。" />}</div></section>
}

function OperationsTable({ tab, loading, events, invocations, status, onStatus, canReplay, onReplay }: { tab: "events" | "invocations"; loading: boolean; events: IntegrationEvent[]; invocations: IntegrationInvocation[]; status: string; onStatus: (value: string) => void; canReplay: boolean; onReplay: (event: IntegrationEvent) => void }) {
  const values = tab === "events" ? events : invocations
  return <section className="catalog-section"><header><div><p className="page-eyebrow">Delivery Evidence</p><h2>{tab === "events" ? "入站事件" : "调用记录"}</h2><p>{tab === "events" ? "查看 Provider 事件的接收、投递和重试状态。" : "查看外部调用的操作、耗时与最终状态，不展示请求正文。"}</p></div></header><div className="access-review-toolbar"><label className="guard-filter">状态<select value={status} onChange={(event) => onStatus(event.target.value)}><option value="">全部</option><option value="pending">待处理</option><option value="completed">已完成</option><option value="failed">失败</option><option value="retrying">重试中</option></select></label><span className="table-total">共 {values.length} 条</span></div><div className="data-region" aria-busy={loading}>{loading ? <Loading /> : tab === "events" ? <EventsTable values={events} canReplay={canReplay} onReplay={onReplay} /> : <InvocationsTable values={invocations} />}</div></section>
}

function EventsTable({ values, canReplay, onReplay }: { values: IntegrationEvent[]; canReplay: boolean; onReplay: (event: IntegrationEvent) => void }) {
  if (!values.length) return <EmptyEvidence />
  return <table className="data-table"><thead><tr><th>事件</th><th>Provider</th><th>类型</th><th>连接</th><th>状态</th><th>尝试</th><th>接收时间</th><th className="actions-column">操作</th></tr></thead><tbody>{values.map((event) => <tr key={event.event_id}><td data-label="事件" className="mono">{event.event_id}</td><td data-label="Provider">{event.provider}</td><td data-label="类型" className="mono">{event.event_type}</td><td data-label="连接" className="mono">{event.connection_key || "—"}</td><td data-label="状态"><span className={`status-label status-${event.status}`}>{statusLabel(event.status)}</span></td><td data-label="尝试">{event.attempt_count}</td><td data-label="接收时间">{formatDate(event.received_at)}</td><td data-label="操作" className="row-actions">{canReplay && event.status === "failed" ? <Button size="sm" variant="outline" onClick={() => onReplay(event)}><RefreshCw />重放</Button> : <span>—</span>}</td></tr>)}</tbody></table>
}

function InvocationsTable({ values }: { values: IntegrationInvocation[] }) {
  if (!values.length) return <EmptyEvidence />
  return <table className="data-table"><thead><tr><th>调用</th><th>Connector</th><th>连接</th><th>操作</th><th>状态</th><th>耗时</th><th>时间</th></tr></thead><tbody>{values.map((invocation) => <tr key={invocation.invocation_id}><td data-label="调用" className="mono">{invocation.invocation_id}</td><td data-label="Connector" className="mono">{invocation.connector_key}</td><td data-label="连接" className="mono">{invocation.connection_key || "—"}</td><td data-label="操作">{invocation.operation}</td><td data-label="状态"><span className={`status-label status-${invocation.status}`}>{statusLabel(invocation.status)}</span></td><td data-label="耗时">{invocation.duration_ms == null ? "—" : `${invocation.duration_ms} ms`}</td><td data-label="时间">{formatDate(invocation.created_at)}</td></tr>)}</tbody></table>
}

function EmptyEvidence() { return <SurfaceState tone="empty" icon={<Activity />} title="没有匹配的执行证据" description="调整状态筛选，或等待 Integration 接收下一条事件或调用。" /> }

function ConnectionEditor({ value, catalog, onClose, onSaved }: { value: IntegrationConnection | null; catalog: SourceRecord[]; onClose: () => void; onSaved: () => void }) {
  const [key, setKey] = useState(value?.key ?? "")
  const [name, setName] = useState(value?.name ?? "")
  const [connectorKey, setConnectorKey] = useState(value?.connector_key ?? "")
  const [providerKey, setProviderKey] = useState(value?.provider_key ?? "")
  const [status, setStatus] = useState(value?.status ?? "active")
  const [config, setConfig] = useState(JSON.stringify(value?.config ?? {}, null, 2))
  const [secretRefs, setSecretRefs] = useState(JSON.stringify(value?.secret_refs ?? {}, null, 2))
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const connectorKeys = catalog.map((item) => String(item.key ?? item.connector_key ?? "")).filter(Boolean)
  async function submit(event: FormEvent) {
    event.preventDefault(); setSubmitting(true); setError(null)
    try {
      const parsedConfig = objectJSON(config, "连接配置")
      const parsedSecretRefs = stringMapJSON(secretRefs)
      await projectClient.integration.upsertConnection(key.trim(), { connector_key: connectorKey.trim(), provider_key: providerKey.trim(), name: name.trim(), status, config: parsedConfig, secret_refs: parsedSecretRefs })
      onSaved()
    } catch (cause) { setError(cause) } finally { setSubmitting(false) }
  }
  return <Dialog title={value ? "编辑企业连接" : "新建企业连接"} onClose={onClose}><form onSubmit={submit}><div className="editor-fields"><label className="form-field"><span>连接 Key<em>必填</em></span><Input required disabled={Boolean(value)} value={key} onChange={(event) => setKey(event.target.value)} /></label><label className="form-field"><span>名称</span><Input value={name} onChange={(event) => setName(event.target.value)} /></label><label className="form-field"><span>Connector Key<em>必填</em></span><Input required list="integration-connectors" value={connectorKey} onChange={(event) => setConnectorKey(event.target.value)} /><datalist id="integration-connectors">{connectorKeys.map((candidate) => <option key={candidate} value={candidate} />)}</datalist></label><label className="form-field"><span>Provider Key<em>必填</em></span><Input required value={providerKey} onChange={(event) => setProviderKey(event.target.value)} /></label><label className="form-field"><span>状态</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="active">启用</option><option value="disabled">停用</option></select></label><label className="form-field guard-rules"><span>Config JSON</span><textarea value={config} onChange={(event) => setConfig(event.target.value)} /></label><label className="form-field guard-rules"><span>Secret References JSON</span><textarea value={secretRefs} onChange={(event) => setSecretRefs(event.target.value)} /><small>这里只填写凭据用途到 Secret Key 的映射，不填写 Token 或密码。</small></label>{error != null && <FailureNotice cause={error} compact />}</div><footer><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button type="submit" disabled={submitting}>{submitting ? "正在保存…" : "保存连接"}</Button></footer></form></Dialog>
}

function ConnectionTestDialog({ connection, onClose, onTested }: { connection: IntegrationConnection; onClose: () => void; onTested: () => void }) {
  const [operation, setOperation] = useState("")
  const [payload, setPayload] = useState("{}")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function submit(event: FormEvent) {
    event.preventDefault(); setSubmitting(true); setError(null)
    try { await projectClient.integration.testConnection(connection.key, operation.trim(), objectJSON(payload, "测试 Payload")); onTested() } catch (cause) { setError(cause) } finally { setSubmitting(false) }
  }
  return <Dialog title={`${connection.name || connection.key} · 连接测试`} onClose={onClose}><form onSubmit={submit}><div className="editor-fields"><label className="form-field"><span>操作<em>必填</em></span><Input required value={operation} onChange={(event) => setOperation(event.target.value)} /></label><label className="form-field guard-rules"><span>Payload JSON</span><textarea value={payload} onChange={(event) => setPayload(event.target.value)} /></label><div className="integration-test-note"><TestTube2 /><span>测试请求仍由 Integration 根据 Connector 定义和 Secret Reference 执行，并生成调用证据。</span></div>{error != null && <FailureNotice cause={error} compact />}</div><footer><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button type="submit" disabled={submitting}>{submitting ? "正在测试…" : "执行测试"}</Button></footer></form></Dialog>
}

function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return <AccessibleDialog ariaLabel={title} onClose={onClose}><header><div><p className="page-eyebrow">domainry-integration</p><h2>{title}</h2></div><Button variant="ghost" size="icon" aria-label="关闭对话框" onClick={onClose}><X /></Button></header>{children}</AccessibleDialog>
}

function Loading() { return <SurfaceState tone="loading" title="正在读取 Integration 权威事实" /> }
function has(session: IdentitySession, permission: string) { return (session.permissions ?? []).some((value) => value.split(";", 1)[0] === permission) }
function formatDate(value?: string) { if (!value) return "—"; const date = new Date(value); return Number.isNaN(date.getTime()) ? value : date.toLocaleString("zh-CN", { dateStyle: "short", timeStyle: "short" }) }
function statusLabel(value: string) { return ({ active: "启用", disabled: "停用", pending: "待处理", completed: "已完成", failed: "失败", retrying: "重试中", succeeded: "成功" } as Record<string, string>)[value] ?? value }
function objectJSON(value: string, label: string): SourceRecord { const parsed: unknown = JSON.parse(value); if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(`${label}必须是 JSON 对象`); return parsed as SourceRecord }
function stringMapJSON(value: string): Record<string, string> { const parsed = objectJSON(value, "Secret References"); if (Object.values(parsed).some((item) => typeof item !== "string")) throw new Error("Secret References 的值必须是 Secret Key 字符串"); return parsed as Record<string, string> }
