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
