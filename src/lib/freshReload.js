// Ricarica pulita dalla rete: tolgo il service worker e la sua cache e riapro la pagina con un indirizzo nuovo,
// così il browser non può riusare la versione vecchia. Usata da «Aggiorna l'app» nelle impostazioni e
// all'uscita dall'account (Nave 13/12: «ogni volta che ci si disconnette l'app si aggiorni da sola, soprattutto da web»).
// Senza rete non tocco nulla: senza service worker l'app non si aprirebbe più offline.
export async function freshReload({ hash } = {}) {
  if (navigator.onLine !== false) {
    try {
      const regs = (await navigator.serviceWorker?.getRegistrations?.()) || [];
      await Promise.all(regs.map(r => r.unregister().catch(() => false)));
      if (window.caches) await Promise.all((await caches.keys()).map(k => caches.delete(k).catch(() => false)));
    } catch { /* si ricarica comunque */ }
  }
  const url = new URL(window.location.href);
  url.searchParams.set("v", Date.now().toString(36));
  if (hash !== undefined) url.hash = hash;
  window.location.replace(url.toString());
}
