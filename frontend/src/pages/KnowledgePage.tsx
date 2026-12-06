import { useEffect, useState } from "react"
import { configureKnowledgeTransport, knowledgeClient, KnowledgeWorkspace } from "@domainry/knowledge-ui"
import "@domainry/knowledge-ui/styles.css"

import type { IdentitySession } from "@/auth-client"
import { projectKnowledgeTransport } from "@/project-client"

export function KnowledgePage({ session }: { session: IdentitySession }) {
  const [transportReady, setTransportReady] = useState(false)

  useEffect(() => {
    const resetTransport = configureKnowledgeTransport(projectKnowledgeTransport)
    setTransportReady(true)
    return resetTransport
  }, [])

  if (!transportReady) return <div className="knowledge-bootstrap" role="status">正在建立知识库会话…</div>

  return <KnowledgeWorkspace
    client={knowledgeClient}
    currentUserID={session.user.id}
    locale="zh-CN"
    showHeaderSearch={false}
    theme="light"
  />
}
