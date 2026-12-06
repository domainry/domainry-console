import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from "react"
import { Archive, BookOpen, Check, Database, FilePlus2, FolderKanban, Link2, Plus, RefreshCw, RotateCcw, X } from "lucide-react"

import type { IdentitySession } from "@/auth-client"
import { AccessibleDialog } from "@/components/AccessibleDialog"
import { FailureNotice, SurfaceState } from "@/components/SurfaceState"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { projectClient, type KnowledgeDocument, type KnowledgeLibrary, type KnowledgeLibrarySources, type KnowledgePage as KnowledgePageRecord } from "@/project-client"

type DialogState = "library" | "page" | "binding" | "source" | null

export function KnowledgePage({ session }: { session: IdentitySession }) {
  const [libraries, setLibraries] = useState<KnowledgeLibrary[]>([])
  const [selectedID, setSelectedID] = useState("")
  const [pages, setPages] = useState<KnowledgePageRecord[]>([])
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([])
  const [loading, setLoading] = useState(true)
  const [pagesLoading, setPagesLoading] = useState(false)
  const [documentsLoading, setDocumentsLoading] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState("")
  const [dialog, setDialog] = useState<DialogState>(null)
  const selected = useMemo(() => libraries.find((library) => library.id === selectedID) ?? libraries[0], [libraries, selectedID])
  const canCreateLibrary = has(session, "knowledge.libraries.create")
  const canChangeLibrary = has(session, "knowledge.libraries.archive") || has(session, "knowledge.libraries.restore")
  const canCreatePage = has(session, "knowledge.pages.create")
  const canBind = has(session, "asset_binding.create")
  const canListDocuments = has(session, "knowledge.documents.list")
  const canManageSources = has(session, "knowledge.sources.list") && has(session, "knowledge.sources.bind")

  const loadLibraries = useCallback(() => {
    setLoading(true); setError(null)
    void projectClient.knowledge.libraries().then((result) => {
      setLibraries(result.items)
      setSelectedID((current) => result.items.some((item) => item.id === current) ? current : result.items[0]?.id ?? "")
    }).catch((cause) => setError(cause)).finally(() => setLoading(false))
  }, [])

  useEffect(loadLibraries, [loadLibraries])
  useEffect(() => {
    if (!selected?.id) { setPages([]); setDocuments([]); return }
    setPagesLoading(true); setDocumentsLoading(canListDocuments); setError(null)
    const pagesRequest = projectClient.knowledge.pages(selected.id).then((result) => setPages(result.items))
    const documentsRequest = canListDocuments ? projectClient.knowledge.documents(selected.id).then((result) => setDocuments(result.items)) : Promise.resolve()
    void Promise.allSettled([pagesRequest, documentsRequest]).then((results) => {
      const failure = results.find((result): result is PromiseRejectedResult => result.status === "rejected")
      if (failure) setError(failure.reason)
    }).finally(() => { setPagesLoading(false); setDocumentsLoading(false) })
  }, [canListDocuments, selected?.id])

  async function setArchived(library: KnowledgeLibrary) {
    setError(null)
    try {
      const next = library.archived ? await projectClient.knowledge.restoreLibrary(library) : await projectClient.knowledge.archiveLibrary(library)
      setLibraries((items) => items.map((item) => item.id === next.id ? next : item))
      setNotice(next.archived ? "资料库已归档" : "资料库已恢复")
    } catch (cause) { setError(cause) }
  }

  function completed(message: string) { setDialog(null); setNotice(message); loadLibraries() }

  return <div className="workspace-page knowledge-page">
    <header className="page-heading"><div><p className="page-eyebrow">Enterprise Knowledge</p><h1>知识库</h1><p>资料库、页面、成员和检索权限由 Knowledge 持有；Console 只组合入口，并把资料库 ID 绑定到组织、角色、项目或 Environment。</p></div><div className="heading-actions"><Button variant="outline" onClick={loadLibraries} disabled={loading}><RefreshCw />刷新</Button>{canCreateLibrary && <Button onClick={() => setDialog("library")}><Plus />新建资料库</Button>}</div></header>
    <div className="owner-strip"><span><Check />权威数据源</span><code>domainry-knowledge</code><span className="owner-status">同库组合模块 · Identity 实时鉴权</span></div>
    <div className="knowledge-boundary"><BookOpen /><div><strong>原件存储与远程索引是两个独立事实</strong><span>Console 启动时只把部署选择的本地/S3 原件存储和可选 Provider 交给 Knowledge。资料库必须显式绑定可用数据源后才会进入远程索引；未绑定时不会冒充检索已就绪。</span></div></div>
    {notice && <div className="notice success"><Check />{notice}<button aria-label="关闭" onClick={() => setNotice("")}><X /></button></div>}
    {error != null && <FailureNotice cause={error} action={loadLibraries} actionLabel="重试" />}

    <div className="knowledge-layout">
      <aside className="knowledge-libraries" aria-label="资料库列表"><header><div><p className="page-eyebrow">Libraries</p><h2>企业资料库</h2></div><span>{libraries.length}</span></header>{loading ? <Loading /> : libraries.length ? <div>{libraries.map((library) => <button key={library.id} className={selected?.id === library.id ? "is-active" : ""} onClick={() => setSelectedID(library.id)}><span><FolderKanban /></span><div><strong>{library.name}</strong><small>{library.role} · {library.archived ? "已归档" : "使用中"}</small></div></button>)}</div> : <div className="knowledge-empty"><BookOpen /><strong>还没有资料库</strong><span>创建共享资料库后才能登记页面和企业绑定。</span></div>}</aside>

      <main className="knowledge-detail">{selected ? <><header className="knowledge-detail-heading"><div><p className="page-eyebrow">{selected.kind} library</p><h2>{selected.name}</h2><p>{selected.description || "暂无说明"}</p><div className="knowledge-tags"><span>{selected.role}</span><span>{selected.archived ? "已归档" : "使用中"}</span><span>{selected.documents_configured ? "原件存储已配置" : "未配置原件存储"}</span><span>{selected.datasource_key ? `检索数据源 ${selected.datasource_key}` : "未绑定检索数据源"}</span></div></div><div className="heading-actions">{canManageSources && selected.sources_manageable && <Button variant="outline" onClick={() => setDialog("source")}><Database />检索数据源</Button>}{canBind && <Button variant="outline" onClick={() => setDialog("binding")}><Link2 />绑定范围</Button>}{canChangeLibrary && <Button variant="ghost" onClick={() => void setArchived(selected)}>{selected.archived ? <RotateCcw /> : <Archive />}{selected.archived ? "恢复" : "归档"}</Button>}{canCreatePage && !selected.archived && <Button onClick={() => setDialog("page")}><FilePlus2 />新建页面</Button>}</div></header><section className="catalog-section knowledge-pages"><header><div><p className="page-eyebrow">Pages</p><h2>页面目录</h2><p>页面类型、发布版本、访问模式和投影状态全部来自 Knowledge。</p></div><span className="table-total">共 {pages.length} 条</span></header><div className="data-region" aria-busy={pagesLoading}>{pagesLoading ? <Loading /> : pages.length ? <table className="data-table"><thead><tr><th>页面</th><th>类型</th><th>层级</th><th>发布版本</th><th>访问</th><th>投影</th><th>状态</th><th>更新时间</th></tr></thead><tbody>{pages.map((page) => <tr key={page.id}><td data-label="页面"><strong>{page.title}</strong><small className="table-description mono">{page.id}</small></td><td data-label="类型">{pageType(page.content_type)}</td><td data-label="层级">{page.parent_page_id ? "子页面" : "顶层"}</td><td data-label="发布版本">{page.published_version || "草稿"}</td><td data-label="访问"><span className={`status-label status-${page.access_status === "ready" ? "active" : "pending"}`}>{page.access_mode === "restricted" ? "受限" : "继承"}</span></td><td data-label="投影">{page.projection_status || "none"}</td><td data-label="状态"><span className={`status-label status-${page.state === "active" ? "active" : "disabled"}`}>{page.state === "active" ? "使用中" : "已归档"}</span></td><td data-label="更新时间">{formatDate(page.updated_at)}</td></tr>)}</tbody></table> : <SurfaceState tone="empty" icon={<FilePlus2 />} title="还没有页面" description="创建页面后，编辑、发布和协作继续使用 Knowledge 的原生页面契约。" />}</div></section>{canListDocuments && <section className="catalog-section knowledge-documents"><header><div><p className="page-eyebrow">Documents</p><h2>文档处理状态</h2><p>原件、安全扫描和索引状态分别展示，不把“已保存”冒充为“已索引”。</p></div><span className="table-total">共 {documents.length} 条</span></header><div className="data-region" aria-busy={documentsLoading}>{documentsLoading ? <Loading /> : documents.length ? <table className="data-table"><thead><tr><th>文档</th><th>大小</th><th>处理阶段</th><th>安全扫描</th><th>索引</th><th>更新时间</th></tr></thead><tbody>{documents.map((document) => <tr key={document.id}><td data-label="文档"><strong>{document.filename}</strong><small className="table-description mono">{document.id}</small></td><td data-label="大小">{formatBytes(document.bytes)}</td><td data-label="处理阶段"><span className={`status-label status-${document.state === "ready" ? "active" : document.state === "failed" ? "disabled" : "pending"}`}>{document.processing_stage || document.state}</span></td><td data-label="安全扫描">{document.security_status}</td><td data-label="索引">{document.index_status || "未绑定"}{document.error_code ? <small className="table-description">{document.error_code}</small> : null}</td><td data-label="更新时间">{formatDate(document.updated_at)}</td></tr>)}</tbody></table> : <SurfaceState tone="empty" icon={<Database />} title="还没有文档原件" description="完整上传入口由 Knowledge UI 包提供；Console 不复制分片上传和完整性校验实现。" />}</div></section>}</> : <SurfaceState tone="empty" icon={<BookOpen />} title="选择或创建资料库" description="资料库详情和页面证据会显示在这里。" />}</main>
    </div>

    {dialog === "library" && <LibraryDialog onClose={() => setDialog(null)} onCompleted={() => completed("资料库已创建")} />}
    {dialog === "page" && selected && <PageDialog library={selected} pages={pages} onClose={() => setDialog(null)} onCompleted={(page) => { setDialog(null); setNotice("页面已创建"); setPages((items) => [...items, page]) }} />}
    {dialog === "binding" && selected && <BindingDialog library={selected} onClose={() => setDialog(null)} onCompleted={() => completed("资料库范围已绑定")} />}
    {dialog === "source" && selected && <SourceDialog library={selected} onClose={() => setDialog(null)} onCompleted={() => completed("检索数据源已绑定")} />}
  </div>
}

function SourceDialog({ library, onClose, onCompleted }: { library: KnowledgeLibrary; onClose: () => void; onCompleted: () => void }) {
  const [sources, setSources] = useState<KnowledgeLibrarySources | null>(null); const [selectedKey, setSelectedKey] = useState(""); const [loading, setLoading] = useState(true); const [submitting, setSubmitting] = useState(false); const [error, setError] = useState<unknown>(null)
  useEffect(() => { const controller = new AbortController(); void projectClient.knowledge.sources(library.id).then((result) => { if (!controller.signal.aborted) { setSources(result); setSelectedKey(result.current_key || result.items.find((item) => item.available)?.key || "") } }).catch((cause) => { if (!controller.signal.aborted) setError(cause) }).finally(() => { if (!controller.signal.aborted) setLoading(false) }); return () => controller.abort() }, [library.id])
  async function submit(event: FormEvent) { event.preventDefault(); if (!sources) return; setSubmitting(true); setError(null); try { await projectClient.knowledge.bindSource(library.id, selectedKey, sources.revision); onCompleted() } catch (cause) { setError(cause) } finally { setSubmitting(false) } }
  return <Dialog title="绑定检索数据源" onClose={onClose}><form onSubmit={submit}><div className="editor-fields"><div className="knowledge-binding-target"><span>资料库</span><code>{library.id}</code><span>当前状态</span><code>{sources?.status || (loading ? "读取中" : "不可用")}</code></div>{loading ? <Loading /> : sources ? <label className="form-field"><span>数据源</span><select value={selectedKey} onChange={(event) => setSelectedKey(event.target.value)}>{!sources.current_key && <option value="">请选择</option>}{sources.items.map((source) => <option key={source.key} value={source.key} disabled={!source.available && source.key !== sources.current_key}>{source.name}{source.available || source.key === sources.current_key ? "" : "（不可用）"}</option>)}</select></label> : null}<p className="knowledge-binding-note">数据源目录、凭据、索引状态和检索行为仍由 Knowledge 持有。Console 只提交 Source Owner 返回的 Key 与并发 Revision；当前契约不支持从浏览器解除已建立的索引绑定。</p>{error != null && <FailureNotice cause={error} compact />}</div><footer><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button type="submit" disabled={loading || submitting || !sources?.can_bind || !selectedKey || selectedKey === (sources.current_key || "")}>{submitting ? "正在绑定…" : "保存绑定"}</Button></footer></form></Dialog>
}

function LibraryDialog({ onClose, onCompleted }: { onClose: () => void; onCompleted: () => void }) {
  const [name, setName] = useState(""); const [description, setDescription] = useState(""); const [submitting, setSubmitting] = useState(false); const [error, setError] = useState<unknown>(null)
  async function submit(event: FormEvent) { event.preventDefault(); setSubmitting(true); setError(null); try { await projectClient.knowledge.createLibrary({ name, description }); onCompleted() } catch (cause) { setError(cause) } finally { setSubmitting(false) } }
  return <Dialog title="新建共享资料库" onClose={onClose}><form onSubmit={submit}><div className="editor-fields"><label className="form-field"><span>名称<em>必填</em></span><Input required maxLength={160} value={name} onChange={(event) => setName(event.target.value)} /></label><label className="form-field guard-rules"><span>说明</span><textarea maxLength={1200} value={description} onChange={(event) => setDescription(event.target.value)} /></label>{error != null && <FailureNotice cause={error} compact />}</div><footer><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button type="submit" disabled={submitting || !name.trim()}>{submitting ? "正在创建…" : "创建资料库"}</Button></footer></form></Dialog>
}

function PageDialog({ library, pages, onClose, onCompleted }: { library: KnowledgeLibrary; pages: KnowledgePageRecord[]; onClose: () => void; onCompleted: (page: KnowledgePageRecord) => void }) {
  const [title, setTitle] = useState(""); const [contentType, setContentType] = useState("document"); const [parentPageID, setParentPageID] = useState(""); const [submitting, setSubmitting] = useState(false); const [error, setError] = useState<unknown>(null)
  async function submit(event: FormEvent) { event.preventDefault(); setSubmitting(true); setError(null); try { const result = await projectClient.knowledge.createPage(library.id, { title, content_type: contentType, parent_page_id: parentPageID || undefined }); onCompleted(result.page) } catch (cause) { setError(cause) } finally { setSubmitting(false) } }
  return <Dialog title="新建知识页面" onClose={onClose}><form onSubmit={submit}><div className="editor-fields"><label className="form-field"><span>标题<em>必填</em></span><Input required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} /></label><label className="form-field"><span>页面类型</span><select value={contentType} onChange={(event) => setContentType(event.target.value)}><option value="document">文档</option><option value="multidimensional_table">多维表格</option><option value="spreadsheet">电子表格</option><option value="presentation">演示文稿</option><option value="form">表单</option><option value="whiteboard">白板</option></select></label><label className="form-field"><span>父页面</span><select value={parentPageID} onChange={(event) => setParentPageID(event.target.value)}><option value="">顶层页面</option>{pages.filter((page) => page.state === "active").map((page) => <option key={page.id} value={page.id}>{page.title}</option>)}</select></label>{error != null && <FailureNotice cause={error} compact />}</div><footer><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button type="submit" disabled={submitting || !title.trim()}>{submitting ? "正在创建…" : "创建页面"}</Button></footer></form></Dialog>
}

function BindingDialog({ library, onClose, onCompleted }: { library: KnowledgeLibrary; onClose: () => void; onCompleted: () => void }) {
  const [organizationID, setOrganizationID] = useState(""); const [roleKey, setRoleKey] = useState(""); const [projectKey, setProjectKey] = useState(""); const [environmentID, setEnvironmentID] = useState(""); const [submitting, setSubmitting] = useState(false); const [error, setError] = useState<unknown>(null)
  async function submit(event: FormEvent) { event.preventDefault(); setSubmitting(true); setError(null); try { await projectClient.assetBindings.create({ binding_key: `knowledge_${library.id}_${crypto.randomUUID()}`, asset_type: "knowledge", source_owner: "domainry-knowledge", resource_id: library.id, organization_id: organizationID, role_key: roleKey, project_key: projectKey, environment_id: environmentID, status: "active" }); onCompleted() } catch (cause) { setError(cause) } finally { setSubmitting(false) } }
  return <Dialog title="绑定企业使用范围" onClose={onClose}><form onSubmit={submit}><div className="editor-fields"><div className="knowledge-binding-target"><span>资料库</span><code>{library.id}</code></div><label className="form-field"><span>组织 ID</span><Input value={organizationID} onChange={(event) => setOrganizationID(event.target.value)} /></label><label className="form-field"><span>角色 Key</span><Input value={roleKey} onChange={(event) => setRoleKey(event.target.value)} /></label><label className="form-field"><span>项目 Key</span><Input value={projectKey} onChange={(event) => setProjectKey(event.target.value)} /></label><label className="form-field"><span>Environment ID</span><Input value={environmentID} onChange={(event) => setEnvironmentID(event.target.value)} /></label><p className="knowledge-binding-note">AssetBinding 只保存作用域与 Knowledge 资源 ID，不复制资料库、页面、索引或成员权限。</p>{error != null && <FailureNotice cause={error} compact />}</div><footer><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button type="submit" disabled={submitting || ![organizationID, roleKey, projectKey, environmentID].some((value) => value.trim())}>{submitting ? "正在绑定…" : "保存绑定"}</Button></footer></form></Dialog>
}

function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) { return <AccessibleDialog ariaLabel={title} onClose={onClose}><header><div><p className="page-eyebrow">domainry-knowledge</p><h2>{title}</h2></div><Button variant="ghost" size="icon" aria-label="关闭对话框" onClick={onClose}><X /></Button></header>{children}</AccessibleDialog> }
function Loading() { return <SurfaceState tone="loading" title="正在读取 Knowledge 权威事实" /> }
function has(session: IdentitySession, permission: string) { return (session.permissions ?? []).some((value) => value.split(";", 1)[0] === permission) }
function formatDate(value?: string) { if (!value) return "—"; const date = new Date(value); return Number.isNaN(date.getTime()) ? value : date.toLocaleString("zh-CN", { dateStyle: "short", timeStyle: "short" }) }
function formatBytes(value: number) { if (!Number.isFinite(value) || value < 0) return "—"; if (value < 1024) return `${value} B`; if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KiB`; if (value < 1024 * 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MiB`; return `${(value / 1024 / 1024 / 1024).toFixed(1)} GiB` }
function pageType(value: string) { return ({ document: "文档", multidimensional_table: "多维表格", spreadsheet: "电子表格", presentation: "演示文稿", form: "表单", mind_note: "脑图笔记", whiteboard: "白板", mind_map: "思维导图", flowchart: "流程图", file: "文件" } as Record<string, string>)[value] ?? value }
