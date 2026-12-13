// Tocco su una notifica locale dell'app (fine recupero, integratori): riporta in primo piano l'app sulla pagina giusta.
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const hash = event.notification.data?.url || "";
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const client = all.find(c => c.url.startsWith(self.registration.scope));
    if (client) {
      await client.focus();
      if (hash && "navigate" in client) client.navigate(self.registration.scope + hash).catch(() => {});
      return;
    }
    await self.clients.openWindow(self.registration.scope + hash);
  })());
});

// Notifiche push dal server (function "avvisi"): titolo, testo breve, link nell'app e tag
// (lo stesso tag sostituisce la notifica precedente, per esempio la fine del recupero mostrata dall'app).
self.addEventListener("push", event => {
  let msg = {};
  try { msg = event.data ? event.data.json() : {}; } catch { msg = { title: event.data?.text() || "" }; }
  const title = msg.title || "Nuovo avviso";
  // Messaggi e notifiche da leggere (Nave 12/12): pallino sull'icona dell'app finché non la apri. Il numero
  // preciso lo mette l'app stessa quando è aperta (setAppBadge in AppShell).
  // Spento dalle impostazioni dell'app: la scelta sta nella Cache Storage (src/lib/appBadge.js).
  const badge = msg.badge && self.navigator?.setAppBadge
    ? caches.match("/__prefs/badge-off").then(off => (off ? null : self.navigator.setAppBadge())).catch(() => {})
    : Promise.resolve();
  event.waitUntil(Promise.all([badge, self.registration.showNotification(title, {
    body: msg.body || "",
    tag: msg.tag || undefined,
    renotify: Boolean(msg.tag),
    icon: "brand/icona-512.png",
    badge: "brand/icona-512.png",
    vibrate: [300, 120, 300],
    data: { url: msg.url || "" },
  })]));
});
