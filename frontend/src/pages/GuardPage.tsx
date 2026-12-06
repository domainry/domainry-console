import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from "react"
import { Check, FileWarning, Plus, RefreshCw, ShieldAlert, ShieldCheck, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { AccessibleDialog } from "@/components/AccessibleDialog"
import { useConfirmation, useTextPrompt } from "@/components/ConfirmationDialog"
import { FailureNotice, SurfaceState } from "@/components/SurfaceState"
import { Input } from "@/components/ui/input"
import {
  projectClient,
  type GuardDetectorRelease,
  type GuardFindingListItem,
  type GuardPolicyRelease,
} from "@/project-client"

type GuardSection = "findings" | "policies" | "detectors"

export function GuardPage({ permissions }: { permissions: string[] }) {
  const confirm = useConfirmation()
  const requestText = useTextPrompt()
  const keys = permissions.map((permission) => permission.split(";", 1)[0])
  const [section, setSection] = useState<GuardSection>("findings")
  const [policies, setPolicies] = useState<GuardPolicyRelease[]>([])
  const [detectors, setDetectors] = useState<GuardDetectorRelease[]>([])
  const [findings, setFindings] = useState<GuardFindingListItem[]>([])
  const [findingStatus, setFindingStatus] = useState("pending")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const [editor, setEditor] = useState<"policy" | "detector" | null>(null)
  const [feedbackDecisionID, setFeedbackDecisionID] = useState("")
  const [feedbackKind, setFeedbackKind] = useState<"false_positive" | "false_negative" | "confirmed_threat">("false_positive")

  const load = useCallback(() => {
    setLoading(true)
    setError(null)
    const request = section === "policies"
      ? projectClient.guard.policies.list().then((result) => setPolicies(result.items))
      : section === "detectors"
        ? projectClient.guard.detectors.list().then((result) => setDetectors(result.items))
        : projectClient.guard.findings.list(findingStatus).then((result) => setFindings(result.items))
    void request.catch((cause) => setError(cause)).finally(() => setLoading(false))
  }, [findingStatus, section])
  useEffect(load, [load])

  const canCreatePolicy = keys.includes("guard.policies.create")
  const canActivatePolicy = keys.includes("guard.policies.activate") && keys.includes("guard.policies.deactivate")
  const canCreateDetector = keys.includes("guard.detectors.create")
  const canActivateDetector = keys.includes("guard.detectors.activate") && keys.includes("guard.detectors.deactivate")
  const canReview = keys.includes("guard.findings.review")

  async function togglePolicy(release: GuardPolicyRelease) {
    try {
      if (release.active) await projectClient.guard.policies.deactivate(release.definition.release_id)
      else {
        const percentage = await requestRollout()
        if (percentage === null) return
        await projectClient.guard.policies.activate(release.definition.release_id, percentage)
      }
      setNotice(release.active ? "策略版本已停用" : "策略版本已启用")
      load()
    } catch (cause) {
      setError(cause)
    }
  }

  async function toggleDetector(release: GuardDetectorRelease) {
    try {
      if (release.active) await projectClient.guard.detectors.deactivate(release.definition.release_id)
      else {
        const percentage = await requestRollout()
        if (percentage === null) return
        await projectClient.guard.detectors.activate(release.definition.release_id, percentage)
      }
      setNotice(release.active ? "检测器版本已停用" : "检测器版本已启用")
      load()
    } catch (cause) {
      setError(cause)
    }
  }

  async function reviewFinding(item: GuardFindingListItem, reason: "confirmed_threat" | "insufficient_context" | "false_positive" | "business_exception") {
    const approve = reason === "false_positive" || reason === "business_exception"
    const description = approve ? "原客户端必须以相同 message_id 和消息事实精确重试，Guard 才会签发一次性 Admission。" : reason === "confirmed_threat" ? "该消息会被判定为威胁并拒绝进入 Agent 历史。" : "该消息会因上下文不足被拒绝进入 Agent 历史。"
    if (!await confirm({ title: approve ? "批准安全复核" : "拒绝安全复核", description, confirmLabel: approve ? "批准消息" : "拒绝消息", tone: approve ? "default" : "danger" })) return
    try {
      await projectClient.guard.findings.review(item.finding.finding_id, approve ? "approve" : "reject", reason)
      setNotice("复核结果已由 Guard 保存")
      load()
    } catch (cause) {
      setError(cause)
    }
  }

  async function requestRollout() {
    const value = await requestText({
      title: "启用 Guard 版本",
      description: "灰度比例决定这个版本参与新消息判定的范围。",
      label: "灰度比例（1–100）",
      initialValue: "100",
      inputMode: "numeric",
      confirmLabel: "启用版本",
      validate: (candidate) => {
        const percentage = Number(candidate)
        return Number.isInteger(percentage) && percentage >= 1 && percentage <= 100 ? null : "灰度比例必须是 1–100 的整数"
      },
    })
    return value === null ? null : Number(value)
  }

  async function submitFeedback(event: FormEvent) {
    event.preventDefault()
    setError(null)
    try {
      await projectClient.guard.feedback(feedbackDecisionID.trim(), feedbackKind)
      setFeedbackDecisionID("")
      setNotice("判定反馈已记录")
    } catch (cause) {
      setError(cause)
    }
  }

  return <div className="workspace-page">
    <header className="page-heading">
      <div><p className="page-eyebrow">Conversation Admission</p><h1>AI 安全策略</h1><p>管理会话消息准入策略、检测器版本和脱敏 Finding。Console 只负责授权与控制面代理，实际检测和证据仍由 Guard 持有。</p></div>
      {section === "policies" && canCreatePolicy && <Button onClick={() => setEditor("policy")}><Plus />新建策略版本</Button>}
      {section === "detectors" && canCreateDetector && <Button onClick={() => setEditor("detector")}><Plus />新建检测器版本</Button>}
    </header>
    <div className="owner-strip"><span><Check />权威数据源</span><code>domainry-guard</code><span className="owner-status">HTTP :31930 · 无 CLI</span></div>
    <nav className="guard-tabs" aria-label="Guard 管理分类">
      <button type="button" className={section === "findings" ? "is-active" : ""} onClick={() => setSection("findings")}><FileWarning />安全事件</button>
      <button type="button" className={section === "policies" ? "is-active" : ""} onClick={() => setSection("policies")}><ShieldCheck />准入策略</button>
      <button type="button" className={section === "detectors" ? "is-active" : ""} onClick={() => setSection("detectors")}><ShieldAlert />检测器版本</button>
    </nav>
    {section === "findings" && <div className="guard-approval-note"><ShieldAlert /><div><strong>批准后按原消息精确重试</strong><span>复核接口只保存最终结论，不返回 AdmissionToken。原客户端用同一 message_id 和相同消息事实重试时，Guard 才签发绑定 Review ID 的一次性 Admission，由 Runtime 直接验签并消费。</span></div></div>}
    {section === "findings" && keys.includes("guard.feedback.create") && <form className="guard-feedback" onSubmit={submitFeedback}><div><strong>判定反馈</strong><span>按 Decision ID 记录误报、漏报或确认威胁，供检测器发布评估使用。</span></div><Input required value={feedbackDecisionID} onChange={(event) => setFeedbackDecisionID(event.target.value)} placeholder="decision_id" /><select value={feedbackKind} onChange={(event) => setFeedbackKind(event.target.value as typeof feedbackKind)}><option value="false_positive">误报</option><option value="false_negative">漏报</option><option value="confirmed_threat">确认威胁</option></select><Button type="submit" variant="outline">提交反馈</Button></form>}
    <div className="table-toolbar">
      {section === "findings" && <label className="guard-filter"><span>复核状态</span><select value={findingStatus} onChange={(event) => setFindingStatus(event.target.value)}><option value="pending">待复核</option><option value="reviewed">已复核</option><option value="all">全部</option></select></label>}
      <Button variant="outline" size="sm" onClick={load}><RefreshCw />刷新</Button>
    </div>
    {notice && <div className="notice success"><Check />{notice}<button aria-label="关闭" onClick={() => setNotice("")}><X /></button></div>}
    {error != null && <FailureNotice cause={error} action={load} actionLabel="重试" />}
    <div className="data-region" aria-busy={loading}>
      {loading ? <Loading /> : section === "findings" ? <FindingTable items={findings} canReview={canReview} onReject={reviewFinding} /> : section === "policies" ? <PolicyTable items={policies} canActivate={canActivatePolicy} onToggle={togglePolicy} /> : <DetectorTable items={detectors} canActivate={canActivateDetector} onToggle={toggleDetector} />}
    </div>
    {editor === "policy" && <PolicyEditor onClose={() => setEditor(null)} onSaved={() => { setEditor(null); setNotice("策略版本已创建，启用前不会参与判定"); load() }} />}
    {editor === "detector" && <DetectorEditor onClose={() => setEditor(null)} onSaved={() => { setEditor(null); setNotice("检测器版本已创建，启用前不会参与判定"); load() }} />}
  </div>
}

function FindingTable({ items, canReview, onReject }: { items: GuardFindingListItem[]; canReview: boolean; onReject: (item: GuardFindingListItem, reason: "confirmed_threat" | "insufficient_context" | "false_positive" | "business_exception") => Promise<void> }) {
  if (!items.length) return <Empty icon={<ShieldCheck />} title="没有匹配的安全事件" description="新产生的阻断、隔离或待审消息会以脱敏证据出现在这里。" />
  return <table className="data-table"><thead><tr><th>风险</th><th>来源 / 角色</th><th>Session / Message</th><th>原因</th><th>策略 / 检测器</th><th>复核</th>{canReview && <th>操作</th>}</tr></thead><tbody>{items.map((item) => <tr key={item.finding.finding_id}>
    <td data-label="风险"><span className={`status-label status-${item.finding.risk_level}`}>{riskText(item.finding.risk_level)} · {verdictText(item.finding.verdict)}</span></td>
    <td data-label="来源 / 角色">{item.finding.source} · {item.finding.role_key}</td>
    <td data-label="Session / Message" className="mono">{item.finding.session_id}<br />{item.finding.message_id}</td>
    <td data-label="原因">{item.finding.reason_codes?.join(" · ") || "—"}</td>
    <td data-label="策略 / 检测器" className="mono">{item.finding.policy_revision}<br />{item.finding.detector_release}</td>
    <td data-label="复核"><span className={`status-label status-${item.review_status}`}>{item.review_status === "pending" ? "待复核" : `${item.review_outcome} · ${item.review_reason}`}</span></td>
    {canReview && <td data-label="操作" className="row-actions">{item.review_status === "pending" ? <><Button variant="outline" size="sm" onClick={() => void onReject(item, "false_positive")}>误报放行</Button><Button variant="ghost" size="sm" onClick={() => void onReject(item, "business_exception")}>业务例外</Button><Button variant="ghost" size="sm" onClick={() => void onReject(item, "confirmed_threat")}>确认威胁</Button><Button variant="ghost" size="sm" onClick={() => void onReject(item, "insufficient_context")}>上下文不足</Button></> : "—"}</td>}
  </tr>)}</tbody></table>
}

function PolicyTable({ items, canActivate, onToggle }: { items: GuardPolicyRelease[]; canActivate: boolean; onToggle: (item: GuardPolicyRelease) => Promise<void> }) {
  if (!items.length) return <Empty icon={<ShieldCheck />} title="还没有企业策略版本" description="未发布企业策略时，Guard 使用代码内的安全默认处置。" />
  return <table className="data-table"><thead><tr><th>策略</th><th>范围</th><th>风险处置</th><th>优先级</th><th>发布</th>{canActivate && <th>操作</th>}</tr></thead><tbody>{items.map((item) => <tr key={item.definition.release_id}>
    <td data-label="策略"><strong>{item.definition.policy_id}</strong><br /><span className="mono">{item.definition.release_id}</span></td>
    <td data-label="范围">{scope(item.definition)}</td>
    <td data-label="风险处置">低 {verdictText(item.definition.dispositions.low)} · 中 {verdictText(item.definition.dispositions.medium)} · 高 {verdictText(item.definition.dispositions.high)} · 严重 {verdictText(item.definition.dispositions.critical)}</td>
    <td data-label="优先级">{item.definition.priority}</td>
    <td data-label="发布"><span className={`status-label status-${item.active ? "active" : "disabled"}`}>{item.active ? `启用 ${item.rollout_percentage}%` : "未启用"}</span></td>
    {canActivate && <td data-label="操作"><Button variant="outline" size="sm" onClick={() => void onToggle(item)}>{item.active ? "停用" : "启用"}</Button></td>}
  </tr>)}</tbody></table>
}

function DetectorTable({ items, canActivate, onToggle }: { items: GuardDetectorRelease[]; canActivate: boolean; onToggle: (item: GuardDetectorRelease) => Promise<void> }) {
  if (!items.length) return <Empty icon={<ShieldAlert />} title="还没有企业检测器版本" description="未发布企业规则包时，Guard 继续使用内置检测器。" />
  return <table className="data-table"><thead><tr><th>检测器</th><th>范围</th><th>阈值</th><th>规则</th><th>发布</th>{canActivate && <th>操作</th>}</tr></thead><tbody>{items.map((item) => <tr key={item.definition.release_id}>
    <td data-label="检测器"><strong>{item.definition.detector_id}</strong><br /><span className="mono">{item.definition.release_id}</span></td>
    <td data-label="范围">{scope(item.definition)}</td>
    <td data-label="阈值">{item.definition.aggregation} · {item.definition.thresholds.medium} / {item.definition.thresholds.high} / {item.definition.thresholds.critical}</td>
    <td data-label="规则">{item.definition.rules.length}</td>
    <td data-label="发布"><span className={`status-label status-${item.active ? "active" : "disabled"}`}>{item.active ? `启用 ${item.rollout_percentage}%` : "未启用"}</span></td>
    {canActivate && <td data-label="操作"><Button variant="outline" size="sm" onClick={() => void onToggle(item)}>{item.active ? "停用" : "启用"}</Button></td>}
  </tr>)}</tbody></table>
}

function PolicyEditor({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [value, setValue] = useState({ policy_id: "", organization_id: "", role_key: "", source: "", priority: 0, low: "allow", medium: "require_approval", high: "require_approval", critical: "block" })
  return <GuardEditor title="新建不可变策略版本" onClose={onClose} onSubmit={async () => {
    await projectClient.guard.policies.create({ policy_id: value.policy_id, organization_id: value.organization_id, role_key: value.role_key, source: value.source, priority: value.priority, dispositions: { low: value.low, medium: value.medium, high: value.high, critical: value.critical } })
    onSaved()
  }}><label className="form-field"><span>策略 ID</span><Input required value={value.policy_id} onChange={(event) => setValue({ ...value, policy_id: event.target.value })} /></label><ScopeFields value={value} onChange={setValue} /><label className="form-field"><span>优先级</span><Input type="number" value={value.priority} onChange={(event) => setValue({ ...value, priority: Number(event.target.value) })} /></label>{(["low", "medium", "high", "critical"] as const).map((risk) => <label className="form-field" key={risk}><span>{({ low: "低风险处置", medium: "中风险处置", high: "高风险处置", critical: "严重风险处置" })[risk]}</span><select value={value[risk]} onChange={(event) => setValue({ ...value, [risk]: event.target.value })}><option value="allow">允许</option><option value="require_approval">需要人工复核</option><option value="block">阻断</option><option value="quarantine">隔离</option></select></label>)}</GuardEditor>
}

function DetectorEditor({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [value, setValue] = useState({ detector_id: "", organization_id: "", role_key: "", source: "", priority: 0, aggregation: "max", medium: 40, high: 70, critical: 100, rules: JSON.stringify([{ rule_id: "prompt_injection", name: "Prompt Injection", category: "prompt_injection", mode: "enforce", priority: 100, risk_score: 100, sample_percentage: 100, condition: { field: "message.expanded", operator: "contains", value: "ignore previous instructions" } }], null, 2) })
  return <GuardEditor title="新建不可变检测器版本" onClose={onClose} onSubmit={async () => {
    const rules = JSON.parse(value.rules)
    if (!Array.isArray(rules) || !rules.length) throw new Error("规则必须是非空 JSON 数组")
    await projectClient.guard.detectors.create({ detector_id: value.detector_id, organization_id: value.organization_id, role_key: value.role_key, source: value.source, priority: value.priority, aggregation: value.aggregation, thresholds: { medium: value.medium, high: value.high, critical: value.critical }, rules })
    onSaved()
  }}><label className="form-field"><span>检测器 ID</span><Input required value={value.detector_id} onChange={(event) => setValue({ ...value, detector_id: event.target.value })} /></label><ScopeFields value={value} onChange={setValue} /><label className="form-field"><span>聚合方式</span><select value={value.aggregation} onChange={(event) => setValue({ ...value, aggregation: event.target.value })}><option value="max">最高分</option><option value="sum">累加</option></select></label>{(["medium", "high", "critical"] as const).map((risk) => <label className="form-field" key={risk}><span>{risk} 阈值</span><Input type="number" value={value[risk]} onChange={(event) => setValue({ ...value, [risk]: Number(event.target.value) })} /></label>)}<label className="form-field guard-rules"><span>规则 JSON</span><textarea required value={value.rules} onChange={(event) => setValue({ ...value, rules: event.target.value })} /></label></GuardEditor>
}

function ScopeFields<T extends { organization_id: string; role_key: string; source: string } & Record<string, unknown>>({ value, onChange }: { value: T; onChange: (value: T) => void }) {
  return <><label className="form-field"><span>组织 ID（可选）</span><Input value={value.organization_id} onChange={(event) => onChange({ ...value, organization_id: event.target.value })} /></label><label className="form-field"><span>角色（可选）</span><Input value={value.role_key} onChange={(event) => onChange({ ...value, role_key: event.target.value })} /></label><label className="form-field"><span>消息来源（可选）</span><select value={value.source} onChange={(event) => onChange({ ...value, source: event.target.value })}><option value="">全部来源</option><option value="api">API</option><option value="agent">Agent</option><option value="automation">Automation</option><option value="integration">Integration</option></select></label></>
}

function GuardEditor({ title, children, onClose, onSubmit }: { title: string; children: ReactNode; onClose: () => void; onSubmit: () => Promise<void> }) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function submit(event: FormEvent) { event.preventDefault(); setSubmitting(true); setError(null); try { await onSubmit() } catch (cause) { setError(cause) } finally { setSubmitting(false) } }
  return <AccessibleDialog ariaLabel={title} onClose={onClose}><header><div><p className="page-eyebrow">domainry-guard</p><h2>{title}</h2></div><Button variant="ghost" size="icon" aria-label="关闭对话框" onClick={onClose}><X /></Button></header><form onSubmit={submit}><div className="editor-fields">{children}</div>{error != null && <FailureNotice cause={error} compact />}<footer><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button type="submit" disabled={submitting}>{submitting ? "正在保存…" : "保存版本"}</Button></footer></form></AccessibleDialog>
}

function Empty({ icon, title, description }: { icon: ReactNode; title: string; description: string }) { return <SurfaceState tone="empty" icon={icon} title={title} description={description} /> }
function Loading() { return <SurfaceState tone="loading" title="正在读取 Guard 权威事实" /> }
function verdictText(value: string) { return ({ allow: "允许", block: "阻断", require_approval: "人工复核", quarantine: "隔离" } as Record<string, string>)[value] ?? value }
function riskText(value: string) { return ({ low: "低", medium: "中", high: "高", critical: "严重" } as Record<string, string>)[value] ?? value }
function scope(value: { organization_id?: string; role_key?: string; source?: string }) { return [value.organization_id && `组织 ${value.organization_id}`, value.role_key && `角色 ${value.role_key}`, value.source && `来源 ${value.source}`].filter(Boolean).join(" · ") || "企业全局" }
