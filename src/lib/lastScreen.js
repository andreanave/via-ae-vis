// Ultima schermata aperta, per riaprire l'app dove la si era lasciata. Scade dopo 12 ore: il giorno dopo si
// riparte da Oggi.
const LAST_SCREEN = id => `app.last-screen.${id}`;
const LAST_SCREEN_MAX = 12 * 3600 * 1000;
export function readLastScreen(id, now = Date.now(), storage = globalThis.localStorage) {
  try {
    const v = JSON.parse(storage.getItem(LAST_SCREEN(id)) || "null");
    if (!v?.path || typeof v.path !== "string" || !v.path.startsWith("/") || now - (v.at || 0) > LAST_SCREEN_MAX) return null;
    if (["/invito", "/attiva", "/nuova-password"].some(p => v.path.startsWith(p))) return null;
    return v;
  } catch { return null; }
}
export function writeLastScreen(id, path, y = 0, now = Date.now(), storage = globalThis.localStorage) {
  try { storage.setItem(LAST_SCREEN(id), JSON.stringify({ path, y: Math.round(y), at: now })); } catch { /* spazio pieno */ }
}
