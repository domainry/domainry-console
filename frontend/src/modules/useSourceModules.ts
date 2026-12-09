import { useEffect, useMemo, useState } from "react"

import type { IdentitySession } from "../auth-client"
import type { ConsoleModuleRoute, ConsoleSourceModule } from "./contracts"
import { fetchModuleCatalog } from "./transport"

export type AuthorizedModuleRoute = { module: ConsoleSourceModule; route: ConsoleModuleRoute }

export function authorizedModuleRoutes(modules: ConsoleSourceModule[], capabilities: Set<string>): Map<string, AuthorizedModuleRoute> {
  const values = new Map<string, AuthorizedModuleRoute>()
  for (const module of modules) {
    for (const route of module.routes) {
      if (route.required_capabilities.every((capability) => capabilities.has(capability))) values.set(route.path, { module, route })
    }
  }
  return values
}

export function useSourceModules(session: IdentitySession) {
  const [state, setState] = useState<{ status: "loading" | "ready" | "failed"; modules: ConsoleSourceModule[] }>({ status: "loading", modules: [] })
  const capabilities = useMemo(() => new Set((session.permissions ?? []).map((permission) => permission.split(";", 1)[0])), [session.permissions])

  useEffect(() => {
    let active = true
    setState({ status: "loading", modules: [] })
    void fetchModuleCatalog(session)
      .then((catalog) => { if (active) setState({ status: "ready", modules: catalog.modules }) })
      .catch(() => { if (active) setState({ status: "failed", modules: [] }) })
    return () => { active = false }
  }, [session.access_token, session.tenant_id])

  const routes = useMemo(() => {
    return authorizedModuleRoutes(state.modules, capabilities)
  }, [capabilities, state.modules])

  return { ...state, capabilities, routes }
}
