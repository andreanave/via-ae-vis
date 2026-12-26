// Notifiche dell'app nel service worker: quelle mostrate dall'app (recupero) e quelle push dal server (function "avvisi").

// Icona delle notifiche: Vis Æ Vis tiene la sua dal suo indirizzo (e dal vecchio github.io), gli altri hanno PhysioGraph.
// Stessa regola di brandFor() in src/config/brand.js, che qui non si può importare.
const NOTIFY_DIR = /^visaevis\.|\.github\.io$/.test(self.location.hostname) ? "brand" : "brand/physiograph";

// Tocco su una notifica: riporta in primo piano l'app sulla pagina giusta.
// Con l'app già aperta la pagina si cambia due volte, apposta: il messaggio all'app (non ricarica niente) e client.navigate,
// perché su iPhone l'una o l'altra strada può non arrivare quando l'app era sospesa. La seconda non fa niente se si è già lì.
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const hash = event.notification.data?.url || "";
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const client = all.find(c => c.url.startsWith(self.registration.scope));
    if (client) {
      await client.focus().catch(() => {});
      if (hash) {
        client.postMessage({ type: "app:apri", hash });
        if ("navigate" in client) await client.navigate(self.registration.scope + hash).catch(() => {});
      }
      return;
    }
    await self.clients.openWindow(self.registration.scope + hash);
  })());
});

// Push dal server: titolo, una riga neutra, link nell'app e tag. Lo stesso tag sostituisce la notifica precedente
// (la fine del recupero, oppure un altro messaggio della stessa chat).
self.addEventListener("push", event => {
  let msg = {};
  try { msg = event.data ? event.data.json() : {}; } catch { msg = { title: event.data?.text() || "" }; }
  const title = msg.title || "Nuovo avviso";
  // Numero sull'icona dell'app (Nave 12/12). Spento dalle impostazioni: la scelta sta nella Cache Storage (src/lib/appBadge.js).
  const count = typeof msg.badge === "number" ? msg.badge : undefined;
  const badge = msg.badge && self.navigator?.setAppBadge
    ? caches.match("/__prefs/badge-off").then(off => (off ? null : self.navigator.setAppBadge(count))).catch(() => {})
    : Promise.resolve();
  event.waitUntil(Promise.all([badge, self.registration.showNotification(title, {
    body: msg.body || "",
    tag: msg.tag || undefined,
    renotify: Boolean(msg.tag),
    lang: "it",
    icon: `${NOTIFY_DIR}/icona-192.png`,
    // Android: sagoma bianca nella barra di stato (un'immagine piena diventerebbe un quadrato grigio).
    badge: `${NOTIFY_DIR}/notifica-96.png`,
    vibrate: msg.tag === "rest" ? [300, 120, 300] : [120, 60, 120],
    timestamp: Date.now(),
    data: { url: msg.url || "" },
  })]));
});
