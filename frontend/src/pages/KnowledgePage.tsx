import { useEffect } from "react"
import { configureKnowledgeTransport, knowledgeClient, KnowledgeWorkspace } from "@domainry/knowledge-ui"
import "@domainry/knowledge-ui/styles.css"

import type { IdentitySession } from "@/auth-client"
import { projectKnowledgeTransport } from "@/project-client"

export function KnowledgePage({ session }: { session: IdentitySession }) {
  useEffect(() => configureKnowledgeTransport(projectKnowledgeTransport), [])

  return <KnowledgeWorkspace
    client={knowledgeClient}
    currentUserID={session.user.id}
    locale="zh-CN"
    showHeaderSearch={false}
    theme="light"
  />
}
