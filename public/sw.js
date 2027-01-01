// Only notifications. Nothing is stored for offline use, so the app is never an old copy.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  let m = {}; try { m = e.data.json(); } catch { /* shown as a plain reminder */ }
  e.waitUntil(self.registration.showNotification(m.title || "Time for a follow-up", { body: m.body || "", tag: m.tag || "crm", data: { path: m.path || "/" }, icon: "/icon-192.png" }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const path = e.notification.data?.path || "/", to = new URL(path.startsWith("/") && !path.startsWith("//") ? path : "/", self.location.origin);
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (all) => {
    const open = all[0]; if (!open) return self.clients.openWindow(to.href);
    await open.focus().catch(() => {}); open.postMessage({ go: to.pathname });
  }));
});
