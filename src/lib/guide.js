import { studioAddress } from "./address.js";

// Quale guida mostrare all'apertura e con quali passi.
//  - prima volta: benvenuto completo;
//  - chi usava già l'app: solo le novità sulle notifiche, una volta;
//  - chi è passato alla sua e-mail con il link di attivazione: come togliere la vecchia icona e mettere la nuova, una volta per dispositivo;
//  - telefono nuovo con le notifiche spente: solo il passo che manca, al massimo due volte a una settimana di distanza.
export const LATER_DAYS = 7;
export const MAX_ASKS = 2;

// Passi legati al dispositivo. Su iPhone fuori dalla Home le notifiche non esistono: prima si installa.
export function deviceSteps({ push, standalone, phone, canPrompt }) {
  const steps = [];
  if (!standalone && (push === "install" || phone || canPrompt)) steps.push("installa");
  if (push !== "install" && push !== "unsupported") steps.push("notifiche");
  return steps;
}

export function guideFor({ done, master = false, device, moved = false, asked = null, now = Date.now() }) {
  if (!done) return null; // non ancora letto (o senza rete): niente finestre
  // La vecchia icona è uguale alla nuova: si toglie prima di aggiungere l'altra.
  const steps = [...(moved ? ["vecchia"] : []), ...deviceSteps(device)];
  const tired = (asked?.n || 0) >= MAX_ASKS;
  if (!master && !done.has("benvenuto")) return tired ? null : { kind: "benvenuto", steps: ["benvenuto", "giornata", ...steps, "personale"] };
  if (!done.has("notifiche")) return tired || !steps.length ? null : { kind: "novita", steps };
  if (moved && !tired) return { kind: "trasloco", steps };
  const waiting = asked && now - asked.at < LATER_DAYS * 86400000;
  if (!device.phone || !["off", "install"].includes(device.push) || tired || waiting) return null;
  return { kind: "dispositivo", steps };
}

// Quante volte la guida è stata aperta su questo dispositivo senza arrivare in fondo.
const KEY = userId => `app.guida.${userId}`;
export function readAsked(userId, storage = globalThis.localStorage) {
  try { const v = JSON.parse(storage.getItem(KEY(userId))); return v && Number.isFinite(v.n) && Number.isFinite(v.at) ? v : null; } catch { return null; }
}
export function writeAsked(userId, storage = globalThis.localStorage, now = Date.now()) {
  try { storage.setItem(KEY(userId), JSON.stringify({ n: (readAsked(userId, storage)?.n || 0) + 1, at: now })); } catch { /* */ }
}
// Finita: su questo dispositivo si riparte da capo solo se le notifiche restano spente (una settimana dopo, una volta).
export function closeAsked(userId, storage = globalThis.localStorage, now = Date.now()) {
  try { storage.setItem(KEY(userId), JSON.stringify({ n: 1, at: now })); } catch { /* */ }
}

// Account passato alla sua e-mail (claimed_at lo scrive il link di attivazione), aperto su un indirizzo del dominio e non ancora avvisato qui.
const MOVED = userId => `app.trasloco.${userId}`;
export const wasMoved = (user, host, domain) => Boolean(user?.app_metadata?.claimed_at && studioAddress(host, domain));
export function movedSeen(userId, storage = globalThis.localStorage) {
  try { return storage.getItem(MOVED(userId)) === "1"; } catch { return true; }
}
export function closeMoved(userId, storage = globalThis.localStorage) {
  try { storage.setItem(MOVED(userId), "1"); } catch { /* */ }
}
