import { useEffect, useMemo, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import type { IdentitySession } from "../auth-client"
import type { ConsoleModuleRoute, ConsoleSourceModule, MountedSourceModule, SourceModuleHost, SupportedLocale } from "./contracts"
import { forgetSourceModule, loadSourceModule } from "./loader"
import { moduleMessage } from "./messages"
import { sourceModuleRequest } from "./transport"

export function SourceModulePage({ module, route, session, locale }: {
  module: ConsoleSourceModule
  route: ConsoleModuleRoute
  session: IdentitySession
  locale: SupportedLocale
}) {
  const container = useRef<HTMLDivElement>(null)
  const mounted = useRef<MountedSourceModule | undefined>(undefined)
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading")
  const capabilities = useMemo(() => new Set((session.permissions ?? []).map((permission) => permission.split(";", 1)[0])), [session.permissions])

  useEffect(() => {
    let active = true
    setState("loading")
    void loadSourceModule(module).then((registration) => {
      if (!active || !container.current) return
      const host: SourceModuleHost = Object.freeze({
        locale,
        hasCapability: (candidate: string) => capabilities.has(candidate),
        request: (input) => sourceModuleRequest(session, module, input),
      })
      const value = registration.exports[route.export](container.current, host)
      if (!value || typeof value.unmount !== "function") throw new Error("console.module_mount_invalid")
      mounted.current = value
      setState("ready")
    }).catch(() => {
      if (active) setState("failed")
    })
    return () => {
      active = false
      mounted.current?.unmount()
      mounted.current = undefined
    }
  }, [attempt, capabilities, locale, module, route, session])

  function retry() {
    forgetSourceModule(module)
    setAttempt((value) => value + 1)
  }

  return <section className="source-module-boundary" aria-busy={state === "loading"}>
    {state === "loading" && <div className="source-module-state" role="status"><span className="loading-dot" />{moduleMessage(locale, "loading")}</div>}
    {state === "failed" && <div className="source-module-state source-module-state-error" role="alert"><strong>{moduleMessage(locale, "failed")}</strong><Button variant="outline" onClick={retry}>{moduleMessage(locale, "retry")}</Button></div>}
    <div ref={container} className={state === "ready" ? "source-module-mount" : "source-module-mount is-pending"} />
  </section>
}

export function SourceModuleCatalogState({ locale, failed = false }: { locale: SupportedLocale; failed?: boolean }) {
  return <section className="source-module-boundary">
    <div className={`source-module-state${failed ? " source-module-state-error" : ""}`} role={failed ? "alert" : "status"}>
      {!failed && <span className="loading-dot" />}
      {moduleMessage(locale, failed ? "catalogFailed" : "loading")}
    </div>
  </section>
}
