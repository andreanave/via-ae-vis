// Confronto tra due settimane di check-in scelte dal coach (Nave 11/12: «può però decidere il coach»).
import { FIELD_BY_KEY } from "./checkinFields.js";
import { aggregateField, choiceWeek, resolveWeeklyValue, weekDays, weeklyFor } from "./checkinMath.js";

// Valore di una settimana: quello confermato (fotografia al momento dell'invio) o quello calcolato ora,
// come nello storico dei report.
export function weekValue(key, end, byDay, weekly) {
  const exact = !weekly?.week_end || weekly.week_end === end;
  const sent = weekly?.status === "confirmed" ? weekly.snapshot?.[key] : null;
  if (exact && sent) return sent;
  const value = resolveWeeklyValue(aggregateField(key, weekDays(end), byDay), exact ? weekly?.overrides?.[key] : undefined);
  return value.value === null && sent ? sent : value; // giorno del resoconto cambiato: prima i giorni, poi la fotografia
}

const isText = f => f.type === "text";
const num = v => (v === null || v === undefined || v === "" || Array.isArray(v) ? null : Number.isFinite(Number(v)) ? Number(v) : null);

// Righe del confronto: per i numeri anche la differenza (B meno A), per i testi le due risposte.
export function compareWeeks({ keys, byDay, weeklies, a, b }) {
  const weeklyOf = end => weeklyFor(weeklies, end);
  const wa = weeklyOf(a), wb = weeklyOf(b);
  const numeric = [], texts = [];
  for (const key of keys) {
    const f = FIELD_BY_KEY[key];
    if (!f) continue;
    if (f.type === "choice") {
      texts.push({ key, field: f, a: choiceWeek(key, weekDays(a), byDay, wa?.answers?.[key]) || null, b: choiceWeek(key, weekDays(b), byDay, wb?.answers?.[key]) || null });
      continue;
    }
    if (isText(f)) {
      texts.push({ key, field: f, a: wa?.answers?.[key] || null, b: wb?.answers?.[key] || null });
      continue;
    }
    const va = weekValue(key, a, byDay, wa), vb = weekValue(key, b, byDay, wb);
    const na = num(va.value), nb = num(vb.value);
    numeric.push({ key, field: f, a: va, b: vb, diff: na !== null && nb !== null && f.type !== "bristol" && f.format !== "clock" ? Math.round((nb - na) * 100) / 100 : null });
  }
  return {
    numeric, texts,
    status: { a: wa?.status || null, b: wb?.status || null },
    notes: { a: wa?.notes || "", b: wb?.notes || "" },
  };
}

// «+1,2», «−0,4», «=».
export function diffLabel(diff, field) {
  if (diff === null || diff === undefined) return "";
  if (diff === 0) return "=";
  const decimals = field?.format === "duration" || field?.type === "scale" || (field?.step && field.step < 1) ? 1 : 0;
  const abs = Math.abs(diff).toLocaleString("it-IT", { maximumFractionDigits: decimals, useGrouping: "always" });
  if (abs === "0") return "=";
  return `${diff > 0 ? "+" : "−"}${abs}`;
}
