// Guarda la aplicación en el celular para que abra rápido. Siempre pide primero la versión nueva; los datos (/api) nunca se guardan.
const CAJA = "jardines-2";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CAJA).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// Aviso del servidor con la aplicación cerrada o la pantalla apagada.
self.addEventListener("push", e => {
  let d = {}; try { d = e.data.json(); } catch {}
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(cs => {
    const pagina = new URL(d.url || "/", location.origin).pathname;
    if (cs.some(c => c.visibilityState === "visible" && new URL(c.url).pathname === pagina)) return;      // ya lo está viendo
    return self.registration.showNotification(d.titulo || "Taxis Los Jardines", { body: d.texto || "", icon: "/img/icono-192.png", badge: "/img/sello.png", tag: d.tag, renotify: !!d.tag, requireInteraction: !!d.urgente, vibrate: d.urgente ? [400, 150, 400, 150, 400] : [200, 100, 200], data: { url: d.url || "/" } });
  }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close(); const u = new URL(e.notification.data?.url || "/", location.origin);
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(cs => { const c = cs.find(x => new URL(x.url).pathname === u.pathname); return c ? c.focus() : self.clients.openWindow(u.href); }));
});
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api")) return;
  const fijo = /\/(fonts|vendor|img)\//.test(u.pathname);
  const deRed = () => fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(CAJA).then(x => x.put(e.request, c))); } return r; });
  e.respondWith(fijo ? caches.match(e.request).then(r => r || deRed()) : deRed().catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
