// Numero dei non letti sull'icona dell'app (Nave 12/12: "disattivabile dalle impostazioni interne").
// La scelta vale per questo dispositivo: sta in localStorage per l'app e nella Cache Storage per il
// service worker, che alla notifica push non può leggere localStorage.
export const BADGE_OFF_KEY = "app.badge.off";
export const BADGE_OFF_URL = "/__prefs/badge-off";
const PREFS_CACHE = "app-prefs";
export const BADGE_EVENT = "app:badge-pref";

export function badgeEnabled(storage = globalThis.localStorage) {
  try { return storage?.getItem(BADGE_OFF_KEY) !== "1"; } catch { return true; }
}

export async function setBadgeEnabled(on, { storage = globalThis.localStorage, cacheStorage = globalThis.caches, nav = globalThis.navigator } = {}) {
  try { on ? storage?.removeItem(BADGE_OFF_KEY) : storage?.setItem(BADGE_OFF_KEY, "1"); } catch { /* solo comodità */ }
  try {
    const cache = await cacheStorage?.open(PREFS_CACHE);
    if (cache) on ? await cache.delete(BADGE_OFF_URL) : await cache.put(BADGE_OFF_URL, new Response("1"));
  } catch { /* il service worker continua a mettere il pallino finché l'app non si riapre */ }
  if (!on) { try { await nav?.clearAppBadge?.(); } catch { /* */ } }
  try { globalThis.dispatchEvent?.(new Event(BADGE_EVENT)); } catch { /* */ }
}

// Numero da mostrare: null = togli il numero.
export const badgeCount = (unread, enabled) => (enabled && unread > 0 ? unread : null);

// «Cerca aggiornamenti» svuota la Cache Storage: all'avvio si riscrive lì la scelta, altrimenti il numero tornerebbe da solo.
export async function syncBadgePref({ storage = globalThis.localStorage, cacheStorage = globalThis.caches } = {}) {
  if (badgeEnabled(storage)) return;
  try { await (await cacheStorage?.open(PREFS_CACHE))?.put(BADGE_OFF_URL, new Response("1")); } catch { /* */ }
}
