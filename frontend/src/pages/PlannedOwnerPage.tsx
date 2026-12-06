import { ArrowUpRight, CheckCircle2 } from "lucide-react"

import type { NavigationItem } from "@/navigation"
import { FailureNotice, SurfaceState } from "@/components/SurfaceState"

export function PlannedOwnerPage({ item }: { item: NavigationItem }) {
  return (
    <div className="workspace-page">
      <header className="page-heading"><div><p className="page-eyebrow">Source-owned capability</p><h1>{item.label}</h1><p>入口已经纳入统一权限导航，业务事实与状态机将在对应 Source Owner 接入后开放。</p></div></header>
      <section className="planned-panel">
        <span className="planned-icon"><ArrowUpRight /></span>
        <div><strong>由 {item.sourceOwner} 负责实现</strong><p>Console 不在本地伪造数据，也不复制该模块的领域逻辑。当前页保留真实边界和后续接入位置。</p></div>
        <span className="planned-state"><CheckCircle2 />边界已确定</span>
      </section>
    </div>
  )
}

export function AccessDeniedPage() {
  return (
    <div className="workspace-page">
      <header className="page-heading"><div><p className="page-eyebrow">访问被拒绝</p><h1>当前账号没有这个页面的 Capability</h1><p>导航隐藏只是体验收敛；服务端仍会对每个请求重新校验权限与 Data Scope。</p></div></header>
      <SurfaceState tone="denied" title="没有访问权限" description="请联系企业管理员分配对应角色或 Capability。刷新会话后新的授权才会生效。" />
    </div>
  )
}
