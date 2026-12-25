import { isAlone } from "./soloState.js";
// Novità dell'app a ogni aggiornamento (Nave 24/12: «come fanno gli app store»). Un file per aggiornamento in src/novita/:
// come si scrivono è in src/novita/LEGGIMI.md. Qui si decide cosa mostrare e a chi.
const files = import.meta.glob("../novita/*.js", { eager: true, import: "default" });

export const RELEASES = Object.entries(files)
  .map(([path, r]) => ({ ...r, id: path.split("/").pop().replace(/\.js$/, "") }))
  .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

export const AUDIENCES = ["atleta", "coach", "master"];
export const audienceOf = actor => (actor.isMaster ? "master" : actor.role === "professional" ? "coach" : "atleta");

// Dopo due mesi non è più una novità: chi torna dopo tanto non trova una lista infinita.
export const NEWS_DAYS = 60;
export function newsFrom(today) {
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - NEWS_DAYS);
  return d.toISOString().slice(0, 10);
}

const itemsFor = (release, audience, modules) =>
  release.items.filter(i => i.for.includes(audience) && (audience !== "atleta" || !i.module || !modules || modules.has(i.module))
    && !(isAlone() && /coach|chat/i.test(`${i.title} ${i.text}`))); // chi non ha un coach non legge novità su chat e coach

// Aggiornamenti con almeno una voce per questa persona, dal più recente.
export const releasesFor = (audience, modules, releases = RELEASES) =>
  releases.map(r => ({ ...r, items: itemsFor(r, audience, modules) })).filter(r => r.items.length);

// Da mostrare all'apertura: non ancora visti, recenti e usciti dopo l'iscrizione (per chi è nuovo è tutto nuovo).
export function pendingReleases({ audience, modules, seen, joined, today, releases = RELEASES }) {
  const from = newsFrom(today);
  const since = joined ? String(joined).slice(0, 10) : "";
  return releasesFor(audience, modules, releases).filter(r => !seen.has(r.id) && r.date >= from && r.date > since);
}

// Cosa salvare come visto: solo gli aggiornamenti ancora recenti, così l'elenco non cresce per sempre.
export function seenAfter(seen, shown, today, releases = RELEASES) {
  const from = newsFrom(today);
  const now = new Set([...seen, ...shown]);
  return releases.filter(r => r.date >= from && now.has(r.id)).map(r => r.id);
}

// Copia sul dispositivo: se il salvataggio non riesce, qui la finestra non ricompare comunque.
const KEY = userId => `app.novita-app.${userId}`;
export function readLocalSeen(userId, storage = globalThis.localStorage) {
  try { const v = JSON.parse(storage.getItem(KEY(userId))); return Array.isArray(v) ? v : []; } catch { return []; }
}
export function writeLocalSeen(userId, ids, storage = globalThis.localStorage) {
  try { storage.setItem(KEY(userId), JSON.stringify(ids)); } catch { /* */ }
}
