import { type FormEvent, useCallback, useEffect, useState } from "react"
import { Bell, BellOff, Settings2 } from "lucide-react"

import { FailureNotice } from "@/components/SurfaceState"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { configureWebPush, disableWebPush, enableWebPush, webPushState, type WebPushState } from "@/web-push"

const labels: Record<WebPushState, string> = {
  unsupported: "当前浏览器不支持离线通知",
  blocked: "浏览器已阻止通知",
  unconfigured: "企业尚未配置 Web Push",
  disabled: "此设备尚未启用离线通知",
  enabled: "此设备已启用离线通知",
}

export function NotificationPushPanel({ permissions }: { permissions: string[] }) {
  const [state, setState] = useState<WebPushState>("disabled")
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(true)
  const [failure, setFailure] = useState<{ cause: unknown; fallback: string } | null>(null)
  const [setupOpen, setSetupOpen] = useState(false)
  const [subject, setSubject] = useState("mailto:admin@example.com")
  const [publicKey, setPublicKey] = useState("")
  const [privateKey, setPrivateKey] = useState("")
  const canConfigure = permissions.some((permission) => permission.startsWith("integration.connections.upsert;"))

  const refresh = useCallback(async () => {
    setBusy(true)
    setFailure(null)
    try {
      const result = await webPushState()
      setState(result.state)
      setReason(result.reason ?? "")
    } catch (cause) {
      setFailure({ cause, fallback: "无法读取 Web Push 状态" })
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  async function toggle() {
    setBusy(true)
    setFailure(null)
    try {
      if (state === "enabled") await disableWebPush()
      else await enableWebPush()
      await refresh()
    } catch (cause) {
      setFailure({ cause, fallback: "无法更新离线通知" })
      setBusy(false)
    }
  }

  async function configure(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setFailure(null)
    try {
      await configureWebPush({ subject: subject.trim(), publicKey: publicKey.trim(), privateKey: privateKey.trim() })
      setPrivateKey("")
      setSetupOpen(false)
      await refresh()
    } catch (cause) {
      setFailure({ cause, fallback: "Web Push 配置失败" })
      setBusy(false)
    }
  }

  const enabled = state === "enabled"
  const toggleAllowed = state === "enabled" || state === "disabled"
  return (
    <section className="push-panel" aria-labelledby="push-title">
      <div className="push-panel-heading">
        <span className={enabled ? "push-icon enabled" : "push-icon"}>{enabled ? <Bell /> : <BellOff />}</span>
        <div><h2 id="push-title">离线通知</h2><p>{busy ? "正在读取设备状态…" : labels[state]}{reason ? ` · ${reason}` : ""}</p></div>
        <div className="push-panel-actions">
          {canConfigure && <Button type="button" variant="outline" onClick={() => setSetupOpen((open) => !open)}><Settings2 />企业配置</Button>}
          <Button type="button" disabled={busy || !toggleAllowed} onClick={() => void toggle()}>{enabled ? "关闭此设备" : "启用此设备"}</Button>
        </div>
      </div>
      {failure && <FailureNotice cause={failure.cause} fallback={failure.fallback} />}
      {setupOpen && <form className="push-setup" onSubmit={configure}>
        <label className="form-field"><span>VAPID Subject</span><Input value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="mailto:admin@example.com" required /></label>
        <label className="form-field"><span>VAPID Public Key</span><Input value={publicKey} onChange={(event) => setPublicKey(event.target.value)} required /></label>
        <label className="form-field"><span>VAPID Private Key</span><Input type="password" autoComplete="new-password" value={privateKey} onChange={(event) => setPrivateKey(event.target.value)} required /></label>
        <Button type="submit" disabled={busy}>保存并启用企业连接</Button>
      </form>}
    </section>
  )
}
