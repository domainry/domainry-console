import type { LucideIcon } from "lucide-react"
import {
  Activity, AppWindow, Archive, BarChart3, Bell, Blocks, BookOpen, Bot,
  Boxes, Braces, Building2, CircleDollarSign, Cloud, Code2, Cpu, Database,
  Fingerprint, Gauge, GitBranch, KeyRound, LayoutDashboard, LockKeyhole,
  FileClock, Network, PlugZap, ReceiptText, Rocket, ScrollText, Server, Settings2,
  ShieldCheck, SlidersHorizontal, Sparkles, UserCog, Users, Workflow,
} from "lucide-react"

export type NavigationItem = {
  key: string
  label: string
  icon: LucideIcon
  permission?: string
  sourceOwner: string
  status?: "ready" | "planned"
}

export type NavigationGroup = {
  label: string
  items: NavigationItem[]
}

export const navigationGroups: NavigationGroup[] = [
  {
    label: "企业概览",
    items: [
      { key: "overview", label: "企业总览", icon: LayoutDashboard, sourceOwner: "domainry-console" },
      { key: "analytics", label: "数据分析", icon: BarChart3, permission: "monitoring.snapshot.", sourceOwner: "domainry-report · domainry-monitoring" },
    ],
  },
  {
    label: "组织与权限",
    items: [
      { key: "organizations", label: "组织管理", icon: Network, permission: "identity.organization_units.", sourceOwner: "domainry-identity" },
      { key: "members", label: "用户管理", icon: Users, permission: "identity.users.", sourceOwner: "domainry-identity" },
      { key: "roles", label: "角色权限", icon: ShieldCheck, permission: "identity.roles.", sourceOwner: "domainry-identity" },
      { key: "identity", label: "身份认证", icon: Fingerprint, permission: "auth.providers.", sourceOwner: "domainry-identity" },
      { key: "service-users", label: "服务账号", icon: Bot, permission: "identity.users.", sourceOwner: "domainry-identity" },
      { key: "devices", label: "设备管理", icon: AppWindow, permission: "device_registration.", sourceOwner: "domainry-console" },
    ],
  },
  {
    label: "资源与消费",
    items: [
      { key: "usage", label: "用量账单", icon: ReceiptText, permission: "enterprise_setting.", sourceOwner: "domainry-usage" },
      { key: "budgets", label: "预算额度", icon: Gauge, permission: "enterprise_setting.", sourceOwner: "domainry-usage" },
      { key: "models", label: "模型管理", icon: Cpu, permission: "enterprise_setting.", sourceOwner: "domainry-model" },
      { key: "sessions", label: "会话管理", icon: Activity, permission: "code.sessions.", sourceOwner: "domainry-code-control" },
      { key: "notifications", label: "通知中心", icon: Bell, permission: "notification.inbox.", sourceOwner: "domainry-notification" },
    ],
  },
  {
    label: "研发资产",
    items: [
      { key: "repositories", label: "代码库", icon: GitBranch, permission: "code.repository_bindings.", sourceOwner: "domainry-code-control" },
      { key: "knowledge", label: "知识库", icon: BookOpen, permission: "knowledge.", sourceOwner: "domainry-knowledge" },
      { key: "rules-skills", label: "规则技能", icon: ScrollText, permission: "asset_binding.", sourceOwner: "domainry-console" },
      { key: "plugins", label: "插件管理", icon: Blocks, permission: "asset_binding.", sourceOwner: "domainry-console" },
      { key: "mcp-servers", label: "MCP 工具", icon: Server, permission: "asset_binding.", sourceOwner: "domainry-console" },
      { key: "secrets", label: "密钥管理", icon: KeyRound, permission: "enterprise_setting.", sourceOwner: "domainry-secret" },
      { key: "role-modules", label: "职业模块", icon: Boxes, permission: "role_module_release.", sourceOwner: "domainry-console" },
      { key: "asset-bindings", label: "资产绑定", icon: Braces, permission: "asset_binding.", sourceOwner: "domainry-console" },
    ],
  },
  {
    label: "研发环境",
    items: [
      { key: "environments", label: "环境管理", icon: Database, permission: "code.environments.", sourceOwner: "domainry-code-control" },
      { key: "blueprints", label: "环境模板", icon: Boxes, permission: "code.environment_blueprints.", sourceOwner: "domainry-code-control" },
      { key: "deployment", label: "部署管理", icon: Cloud, permission: "delivery.", sourceOwner: "domainry-delivery", status: "planned" },
      { key: "automations", label: "自动化", icon: Workflow, permission: "scheduler.", sourceOwner: "domainry-scheduler" },
      { key: "integrations", label: "企业集成", icon: PlugZap, permission: "integration.", sourceOwner: "domainry-integration" },
    ],
  },
  {
    label: "安全与治理",
    items: [
      { key: "guard", label: "AI 安全策略", icon: Sparkles, permission: "guard.", sourceOwner: "domainry-guard" },
      { key: "access-policies", label: "访问策略", icon: LockKeyhole, permission: "identity.access", sourceOwner: "domainry-identity" },
      { key: "code-message-bindings", label: "服务投递授权", icon: ShieldCheck, permission: "code_message_binding.", sourceOwner: "domainry-console" },
      { key: "audit", label: "审计日志", icon: Archive, permission: "audit.", sourceOwner: "domainry-audit" },
      { key: "lifecycle", label: "数据生命周期", icon: FileClock, permission: "lifecycle.", sourceOwner: "domainry-lifecycle" },
      { key: "client-policies", label: "客户端策略", icon: SlidersHorizontal, permission: "client_policy.", sourceOwner: "domainry-console" },
      { key: "enterprise-settings", label: "企业设置", icon: Settings2, permission: "enterprise_setting.", sourceOwner: "domainry-console" },
    ],
  },
]

export function accessibleNavigation(_defaultRole: string, permissions: string[] = []) {
  const keys = permissions.map((permission) => permission.split(";", 1)[0])
  return navigationGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        item.key === "overview" || !item.permission || keys.some((key) => key.startsWith(item.permission!)),
      ),
    }))
    .filter((group) => group.items.length > 0)
}

export function navigationItem(key: string) {
  return navigationGroups.flatMap((group) => group.items).find((item) => item.key === key)
}

export const productIcon = Building2
export const engineerIcon = Code2
export const deploymentIcon = Rocket
export const billingIcon = CircleDollarSign
export const userIcon = UserCog
