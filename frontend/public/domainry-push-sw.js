self.addEventListener("push", (event) => {
  let payload = {}
  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = { text: event.data ? event.data.text() : "" }
  }
  const action = Array.isArray(payload.actions) ? payload.actions[0] : null
  const target = action && typeof action.url === "string" ? action.url : "/#notifications"
  event.waitUntil(self.registration.showNotification(payload.title || "Domainry", {
    body: payload.text || payload.message || "你有一条新的工作通知",
    tag: payload.metadata?.event_id || payload.template_key || "domainry-notification",
    data: { url: target },
    actions: action ? [{ action: "open", title: action.label || "打开" }] : [],
  }))
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const target = new URL(event.notification.data?.url || "/#notifications", self.location.origin).href
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true })
    const existing = windows.find((client) => new URL(client.url).origin === new URL(target).origin)
    if (existing && new URL(target).origin === self.location.origin) {
      await existing.navigate(target)
      return existing.focus()
    }
    return self.clients.openWindow(target)
  })())
})
