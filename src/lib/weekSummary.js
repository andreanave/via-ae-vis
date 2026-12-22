// Testo della settimana per il riassunto con l'IA (Nave 21/12): valori, confronto con la settimana prima e note.
// Niente nome: quello dell'atleta e i contatti si tolgono anche dalle note prima che il testo esca dall'app.
import { FIELD_BY_KEY } from "./checkinFields.js";
import { addDays, dailyValue, formatNumber, groupEntries } from "./checkinMath.js";
import { averageText, weekTable } from "./reportWeek.js";
import { WEEKDAYS } from "./checkinFields.js";

const dayName = iso => WEEKDAYS[new Date(`${iso}T12:00:00`).getDay()].toLowerCase();

export function hideNames(text, names = []) {
  const words = names.flatMap(n => String(n || "").split(/\s+/)).filter(w => w.length >= 3).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const out = String(text || "").replace(/[^\s@]+@[^\s@]+\.[a-z]{2,}/gi, "").replace(/(?:\+39[\s.]?)?\b3\d{2}[\s.-]?\d{6,7}\b/g, "");
  return words.length ? out.replace(new RegExp(`(?<!\\p{L})(${words.join("|")})(?!\\p{L})`, "giu"), "l'atleta") : out;
}

/** → testo, oppure "" se nella settimana non c'è niente da riassumere. */
export function weekText({ config, entries, weekly = null, workouts = [], weekEnd, names = [] }) {
  const line = (end, row) => averageText(row, (v, f) => formatNumber(v, f));
  const now = weekTable(config, entries, weekEnd);
  const before = new Map(weekTable(config, entries, addDays(weekEnd, -7)).rows.map(r => [r.key, r]));
  const values = now.rows.filter(r => r.field.type !== "text" && r.count > 0).map(r => {
    const b = before.get(r.key);
    return `- ${r.field.label}: ${line(weekEnd, r)}${b?.count ? ` (settimana prima: ${line(weekEnd, b)})` : ""}`;
  });
  const byDay = groupEntries(entries);
  const notes = now.rows.filter(r => r.field.type === "text").flatMap(r => now.days.flatMap(d => {
    const v = dailyValue(byDay[d], r.key)?.v;
    return v ? [`- ${dayName(d)}, ${r.field.label}: ${String(v).replace(/\s+/g, " ").slice(0, 400)}`] : [];
  }));
  for (const [key, v] of Object.entries(weekly?.answers || {})) {
    if (typeof v === "string" && v.trim() && FIELD_BY_KEY[key]?.type === "text") notes.push(`- fine settimana, ${FIELD_BY_KEY[key].label}: ${v.replace(/\s+/g, " ").slice(0, 600)}`);
  }
  if (weekly?.notes?.trim()) notes.push(`- fine settimana: ${weekly.notes.replace(/\s+/g, " ").slice(0, 600)}`);
  const first = addDays(weekEnd, -6);
  const count = (from, to, status) => workouts.filter(w => w.performed_on >= from && w.performed_on <= to && w.status === status).length;
  const done = count(first, weekEnd, "done"), skipped = count(first, weekEnd, "skipped");
  const doneBefore = count(addDays(first, -7), addDays(first, -1), "done");
  if (!values.length && !notes.length && !done && !skipped) return "";
  const text = [
    "Valori:", ...values, `- Sedute fatte: ${done}${skipped ? `, saltate: ${skipped}` : ""} (settimana prima: ${doneBefore})`,
    ...(notes.length ? ["Note dell'atleta:", ...notes] : ["Note dell'atleta: nessuna"]),
  ].join("\n");
  return hideNames(text, names).slice(0, 8000);
}
