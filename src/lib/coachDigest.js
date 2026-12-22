// Riepilogo delle variazioni per il coach (Nave 10/12): solo quello che si discosta dal piano, atleta per atleta.
// Stesse regole della notifica settimanale (supabase/migrations/20261210002000_promemoria_riepilogo.sql).
import { mealVariations } from "./mealVariations.js";

const num = v => (v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
const weightOf = e => num(e?.values?.weight?.v);
const fmt = v => String(Math.round(v * 10) / 10).replace(".", ",");

// rules (Nave 13/12): { meal, workout, move, weight, weightKg } scelte dal coach; mancanti = accese, 1 kg.
export const DIGEST_DEFAULTS = { meal: true, workout: true, move: true, weight: true, weightKg: 1 };
export function athleteDigest({ meals = [], workouts = [], overrides = [], entries = [], since, rules = {} }) {
  const r = { ...DIGEST_DEFAULTS, ...rules };
  const items = [];
  for (const m of meals.filter(x => x.kind === "meal" && x.day >= since).sort((a, b) => a.day.localeCompare(b.day))) {
    for (const v of mealVariations(m)) {
      const name = `${m.item_name || m.item_key}: `;
      // Un pasto extra si chiama già «Pasto extra»: il nome non si ripete (giro di prove 21/12).
      items.push({ kind: "meal", day: m.day, text: v.text.startsWith(name) ? v.text : name + v.text });
    }
  }
  for (const w of workouts.filter(x => x.status === "skipped" && x.performed_on >= since)) {
    items.push({ kind: "workout", day: w.performed_on, text: `Seduta saltata${w.session_name ? `: ${w.session_name}` : ""}` });
  }
  for (const o of overrides.filter(x => x.day >= since)) {
    items.push({ kind: "move", day: o.day, text: o.kind === "training" ? "Giorno spostato: allenamento" : "Giorno spostato: riposo" });
  }
  const weights = entries.map(e => ({ day: e.day, w: weightOf(e) })).filter(x => x.w != null).sort((a, b) => a.day.localeCompare(b.day));
  const before = weights.filter(x => x.day < since).at(-1);
  const after = weights.filter(x => x.day >= since);
  if (before && after.length) {
    const last = after.at(-1);
    const d = last.w - before.w;
    if (Math.abs(d) >= (Number(r.weightKg) > 0 ? Number(r.weightKg) : 1)) items.push({ kind: "weight", day: last.day, text: `Peso ${d > 0 ? "+" : "−"}${fmt(Math.abs(d))} kg (da ${fmt(before.w)} a ${fmt(last.w)})` });
  }
  return items.filter(it => r[it.kind] !== false).sort((a, b) => a.day.localeCompare(b.day));
}
