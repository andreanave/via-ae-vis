// I prossimi giorni del piano: per ogni data, il tipo di giorno (A/B) e l'alimento scelto per ogni gruppo.
import { dayTypeFor, supplementsFor } from "../fiber/planDay.js";

export const isoOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return isoOf(d); };
export const dateOf = iso => new Date(`${iso}T12:00:00`);

const WEEKDAY = new Intl.DateTimeFormat("it-IT", { weekday: "long" });
const SHORT = new Intl.DateTimeFormat("it-IT", { weekday: "short", day: "numeric" });
export const weekdayName = iso => WEEKDAY.format(dateOf(iso));
export const shortDay = iso => SHORT.format(dateOf(iso));

const customOf = v => (v && typeof v === "object" ? v.custom : null);

// Abitudini dell'atleta: per ogni gruppo, la scelta fatta più spesso nel diario recente (opzione del piano o sostituzione).
// logs: righe di meal_logs. Ritorna Map(gruppo → valore di choices).
export function habitChoices(logs = []) {
  const counts = new Map();
  for (const l of logs) {
    if (l.kind !== "meal" || l.status !== "done") continue;
    for (const [group, raw] of Object.entries(l.choices || {})) {
      // Ritoccato o aggiunto per compensare una sostituzione (Nave 25/12): vale solo per quel pasto, resta l'alternativa scelta.
      const value = customOf(raw)?.by === "ricalibra" ? customOf(raw).optionKey : raw;
      if (!value || group.startsWith("+") || group.startsWith("@") || group.includes("~")) continue; // "~": un solo alimento di un'opzione composta // "@giorno": pasto preso da un altro tipo di giorno, non è una scelta di gruppo
      // Tolto o in un'altra quantità solo per quel giorno (Nave 24/12): spesa e meal prep restano quelli del piano.
      if (customOf(value)?.skipped || customOf(value)?.by === "quantita") continue;
      const id = customOf(value) ? `custom:${customOf(value).foodId}` : String(value);
      const byGroup = counts.get(group) || new Map();
      const prev = byGroup.get(id);
      byGroup.set(id, { value, n: (prev?.n || 0) + 1, last: l.day > (prev?.last || "") ? l.day : prev?.last });
      counts.set(group, byGroup);
    }
  }
  const out = new Map();
  for (const [group, byGroup] of counts) {
    const [best] = [...byGroup.values()].sort((a, b) => b.n - a.n || (b.last || "").localeCompare(a.last || ""));
    out.set(group, best.value);
  }
  return out;
}

// Componenti scelti per un gruppo: prima la scelta esplicita (picks), poi l'abitudine, poi la prima opzione del piano
// che non contiene alimenti esclusi (avoid). Se nessuna è compatibile non propone nulla.
export function chosenComponents(group, picks = new Map(), habits = new Map(), avoid = null) {
  const value = picks.has(group.key) ? picks.get(group.key) : habits.get(group.key);
  const sw = customOf(value);
  if (sw?.skipped) return { optionKey: "custom:skipped", label: "", components: [], custom: true };
  if (sw) return { optionKey: `custom:${sw.foodId}`, label: sw.name, components: [{ name: sw.name, qty: sw.grams, unit: "g" }], custom: true };
  const ok = o => !avoid || !(o.components || []).some(c => avoid(c.name));
  const option = group.options.find(o => o.key === value && (picks.has(group.key) || ok(o))) || group.options.find(ok);
  if (!option) return { optionKey: null, label: "", components: [], custom: false, blocked: true };
  return { optionKey: option?.key, label: option?.components.map(c => c.name).join(" + "), components: option?.components || [], custom: false };
}

// Giorni da start per n giorni, con tipo di giorno e pasti.
export function planDays(content, start, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const day = addDays(start, i);
    const dayType = dayTypeFor(content, dateOf(day));
    out.push({ day, dayType, meals: dayType?.meals || [], supplements: supplementsFor(content, dateOf(day)).filter(s => s.today) });
  }
  return out;
}
