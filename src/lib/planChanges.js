// Segni sui grafici del coach quando cambiano scheda o alimentazione (Nave 11/12: «indicazioni su quando sono
// nate variazioni in scheda allenamento o alimentazione»). I cambi arrivano dalla tabella plan_changes.
import { addDays } from "./checkinMath.js";

export const CHANGE_AREAS = {
  nutrition: { short: "A", label: "Alimentazione" },
  training: { short: "S", label: "Scheda" },
};

export function changeLabel(c) {
  if (c.area === "nutrition") return `Dieta nuova${c.title ? ` · ${c.title}` : ""}`;
  if (c.kind === "exercises") return `Scheda: esercizi cambiati${c.title ? ` · ${c.title}` : ""}`;
  return `Scheda nuova${c.title ? ` · ${c.title}` : ""}`;
}

const days = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 864e5);

// Dove cade ogni cambio sull'asse dei grafici a punti settimanali (un punto = fine settimana).
// pos è un indice frazionario: 2 = sul punto della terza settimana, 1.5 = a metà fra seconda e terza.
// I cambi fuori dal periodo restano fuori; quelli dello stesso giorno e della stessa area si uniscono.
export function placeChanges(changes, rows) {
  if (!rows.length) return [];
  const first = addDays(rows[0].weekEnd, -6), last = rows.at(-1).weekEnd;
  const seen = new Map();
  for (const c of changes) {
    if (!c.changed_on || c.changed_on < first || c.changed_on > last) continue;
    const i = rows.findIndex(r => c.changed_on <= r.weekEnd);
    // Giorni dalla fine della settimana prima: 7 = sul punto, 1 = il giorno dopo il punto precedente.
    const into = 7 - days(c.changed_on, rows[i].weekEnd);
    const pos = Math.max(0, i - 1 + into / 7);
    const key = `${c.area}|${c.changed_on}`;
    const prev = seen.get(key);
    if (prev) { prev.items.push(c); continue; }
    seen.set(key, { area: c.area, day: c.changed_on, pos, items: [c] });
  }
  return [...seen.values()].sort((a, b) => a.day.localeCompare(b.day) || a.area.localeCompare(b.area));
}
