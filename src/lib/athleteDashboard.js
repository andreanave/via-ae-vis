// Panoramica dell'atleta per il coach (Nave 19/12: «scheda molto più dettagliata, tutte le informazioni subito a
// portata di mano, stile dashboard moderna»). Qui solo i conti, senza React, così si provano nei test.
import { addDays } from "./checkinMath.js";

const num = v => {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const round1 = v => Math.round(v * 10) / 10;

// Peso: ultimo valore, differenza con circa una settimana prima e la serie degli ultimi 30 giorni.
export function weightSummary(entries = [], today) {
  const from = addDays(today, -29);
  const series = entries
    .filter(e => e.moment === "morning" && e.day >= from && e.day <= today)
    .map(e => ({ day: e.day, value: num(e.values?.weight?.v) }))
    .filter(e => e.value > 0)
    .sort((a, b) => a.day.localeCompare(b.day));
  const last = series.at(-1) || null;
  if (!last) return { series, last: null, diff: null };
  // Il confronto è con l'ultima pesata di almeno 6 giorni prima: se non c'è, con la prima della serie.
  const ref = series.filter(e => e.day <= addDays(last.day, -6)).at(-1) || (series.length > 1 ? series[0] : null);
  return { series, last, diff: ref ? round1(last.value - ref.value) : null, refDay: ref?.day || null };
}

// Sedute: fatte negli ultimi 7 e 28 giorni, saltate, l'ultima fatta.
export function sessionSummary(workouts = [], today) {
  const in7 = addDays(today, -6), in28 = addDays(today, -27);
  const done = workouts.filter(w => w.status === "done" && w.performed_on <= today);
  const last = [...done].sort((a, b) => b.performed_on.localeCompare(a.performed_on))[0] || null;
  return {
    week: done.filter(w => w.performed_on >= in7).length,
    month: done.filter(w => w.performed_on >= in28).length,
    skipped: workouts.filter(w => w.status === "skipped" && w.performed_on >= in7 && w.performed_on <= today).length,
    last,
  };
}

// Media di una voce da 1 a 10 negli ultimi 7 giorni (energia, aderenza...): { value, count } o null.
export function scaleAverage(entries = [], key, today) {
  const from = addDays(today, -6);
  const vals = entries.filter(e => e.day >= from && e.day <= today).map(e => num(e.values?.[key]?.v)).filter(v => v !== null);
  return vals.length ? { value: round1(vals.reduce((a, b) => a + b, 0) / vals.length), count: vals.length } : null;
}

const hasValues = e => e && Object.values(e.values || {}).some(c => c && c.v !== undefined && c.v !== null && c.v !== "");

// Ultimi N giorni a colpo d'occhio: per ogni giorno check-in del mattino, della sera e seduta (fatta, saltata, riposo).
export function dayStrip(entries = [], workouts = [], today, n = 14) {
  return Array.from({ length: n }, (_, i) => {
    const day = addDays(today, i - n + 1);
    const ofDay = entries.filter(e => e.day === day);
    const w = workouts.filter(x => x.performed_on === day);
    const workout = w.some(x => x.status === "done") ? "done" : w.some(x => x.status === "skipped") ? "skipped" : null;
    return {
      day,
      morning: hasValues(ofDay.find(e => e.moment === "morning")),
      evening: hasValues(ofDay.find(e => e.moment === "evening")),
      workout,
    };
  });
}

// Quanto è costante: giorni con almeno un check-in sugli ultimi N.
export const stripScore = strip => strip.filter(d => d.morning || d.evening).length;

export function ageFrom(birth, today) {
  if (!birth || !/^\d{4}-\d{2}-\d{2}/.test(birth)) return null;
  const [y, m, d] = birth.slice(0, 10).split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  const age = ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
  return age > 0 && age < 120 ? age : null;
}

const text = v => (Array.isArray(v) ? v.join(", ") : typeof v === "string" ? v.trim() : v === undefined || v === null ? "" : String(v));
const yes = v => v === "yes" || v === true;

// I fatti principali dell'anamnesi per la scheda «Chi è»: solo quelli con una risposta.
export function personFacts(answers = {}, today) {
  const a = answers || {};
  const facts = [];
  const age = ageFrom(a.birth_date, today);
  if (age) facts.push({ key: "age", label: "Età", value: `${age} anni` });
  if (text(a.sex)) facts.push({ key: "sex", label: "Sesso", value: text(a.sex) });
  if (num(a.height)) facts.push({ key: "height", label: "Altezza", value: `${num(a.height)} cm` });
  if (text(a.goal)) facts.push({ key: "goal", label: "Obiettivo", value: text(a.goal), wide: true });
  if (num(a.days_week)) facts.push({ key: "days", label: "Allenamenti", value: `${num(a.days_week)} a settimana` });
  if (text(a.where)) facts.push({ key: "where", label: "Dove", value: text(a.where) });
  if (text(a.training_years)) facts.push({ key: "years", label: "Esperienza", value: text(a.training_years) });
  if (text(a.job_activity)) facts.push({ key: "job", label: "Lavoro", value: text(a.job_activity) });
  if (num(a.sleep_hours)) facts.push({ key: "sleep", label: "Sonno", value: `${num(a.sleep_hours)} ore` });
  return facts;
}

// Cose da tenere d'occhio dall'anamnesi (infortuni, patologie, farmaci, intolleranze): testo breve, in evidenza.
export function healthFlags(answers = {}) {
  const a = answers || {};
  const out = [];
  const add = (key, label, v) => { const t = text(v); if (t && !/^(no|nessun[oa]?|niente|-)$/i.test(t)) out.push({ key, label, value: t }); };
  add("injuries", "Infortuni e dolori", a.injuries);
  add("conditions", "Patologie", a.conditions);
  add("medicines", "Farmaci", a.medicines);
  add("surgery", "Interventi", a.surgery);
  if (yes(a.lactose)) out.push({ key: "lactose", label: "Intolleranza", value: "Lattosio" });
  return out;
}

// Note scritte dall'atleta negli ultimi 7 giorni (diario, sonno, pancia, nutrizione...), dalla più recente.
// fields = { key: { label, type } }: si prendono solo le voci di testo.
const MOMENT_ORDER = { evening: 0, morning: 1 };
export function weekNotes(entries = [], fields = {}, today, days = 7) {
  const from = addDays(today, -(days - 1));
  const out = [];
  for (const e of entries) {
    if (e.day < from || e.day > today) continue;
    for (const [key, cell] of Object.entries(e.values || {})) {
      const f = fields[key];
      const t = Array.isArray(cell?.log) ? cell.log.map(n => n.text).join("\n").trim() : typeof cell?.v === "string" ? cell.v.trim() : "";
      if (f?.type === "text" && t) out.push({ day: e.day, moment: e.moment, key, label: f.label, text: t });
    }
  }
  return out.sort((a, b) => b.day.localeCompare(a.day) || (MOMENT_ORDER[a.moment] ?? 2) - (MOMENT_ORDER[b.moment] ?? 2));
}
