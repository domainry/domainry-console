import { Activity, Bot, Cpu, KeyRound, LockKeyhole, Network, ReceiptText, Server, ShieldCheck, Users, type LucideIcon } from "lucide-react"

import type { NavigationGroup, NavigationItem } from "../navigation"
import type { ConsoleSourceModule, SupportedLocale } from "./contracts"

const groupLabels: Record<string, string> = {
  identity: "组织与权限",
  resources: "资源与消费",
  development: "研发环境",
  security: "安全与治理",
  overview: "企业概览",
}

const icons: Record<string, LucideIcon> = {
  "key-round": KeyRound,
  cpu: Cpu,
  "receipt-text": ReceiptText,
  "shield-check": ShieldCheck,
  activity: Activity,
  server: Server,
  network: Network,
  users: Users,
  bot: Bot,
  "lock-keyhole": LockKeyhole,
}

export function mergeSourceNavigation(
  base: NavigationGroup[],
  modules: ConsoleSourceModule[],
  locale: SupportedLocale,
  capabilities: Set<string>,
): NavigationGroup[] {
  const groups = base.map((group) => ({ ...group, items: [...group.items] }))
  for (const module of modules) {
    for (const item of module.navigation) {
      if (!item.required_capabilities.every((capability) => capabilities.has(capability))) continue
      const group = groups.find((candidate) => candidate.label === groupLabels[item.group])
      const Icon = icons[item.icon]
      if (!group || !Icon) continue
      const routeKey = item.route.slice(1)
      const navigation: NavigationItem = { key: routeKey, label: item.labels[locale], icon: Icon, sourceOwner: module.owner_service }
      if (!group.items.some((candidate) => candidate.key === routeKey)) group.items.push(navigation)
    }
  }
  return groups.filter((group) => group.items.length > 0)
}
