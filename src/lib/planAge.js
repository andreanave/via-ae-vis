// Età di dieta e scheda per il coach (Nave 11/12): da quante settimane l'atleta ha lo stesso piano alimentare e da
// quanto la scheda attiva non cambia esercizi. Nessuna scadenza: è solo un'informazione da tenere d'occhio.
import { supabase } from "./supabase.js";
import { formatDay, todayIso } from "./format.js";

const localIso = ts => {
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? null : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 864e5);

// Cosa non cambia la dieta (Nave 20/12): integratori e note di servizio della versione. Se una nuova versione
// differisce solo in questo, l'età della dieta non riparte.
const MINOR_KEYS = ["supplements", "editNote", "dietSince", "minorChanges"];
const stable = v => Array.isArray(v) ? v.map(stable)
  : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => [k, stable(v[k])])) : v;
const dietCore = content => {
  const out = { ...(content || {}) };
  for (const k of MINOR_KEYS) delete out[k];
  return JSON.stringify(stable(out));
};
export const sameDiet = (a, b) => dietCore(a) === dietCore(b);

// Data da cui conta la dieta: un piccolo cambio (solo integratori) se la porta dietro dalla versione di prima.
const carried = plan => plan.diet_since || plan.content?.dietSince || null;
const minorList = plan => plan.minor_changes || plan.content?.minorChanges || [];
export const lastMinorChange = plan => (plan ? minorList(plan).at(-1) || null : null);

// Contenuto della nuova versione dopo una modifica rapida: se cambiano solo gli integratori tiene la data della
// dieta e annota il piccolo cambio per il coach; altrimenti la dieta riparte da capo.
export function carryDietAge(plan, content, { on = todayIso(), note = "" } = {}) {
  const clean = { ...content };
  delete clean.dietSince; delete clean.minorChanges;
  if (!plan || !sameDiet(plan.content, content)) return clean;
  const since = dietSince(plan, on);
  const minor = [...minorList(plan), { on, note: note || "Piccolo cambio" }].slice(-20);
  return { ...clean, ...(since ? { dietSince: since } : {}), minorChanges: minor };
}

// Da quando vale il piano alimentare attivo: la data "dal" del piano se è già arrivata, altrimenti l'attivazione.
// Una versione nata da un piccolo cambio (solo integratori) conta dalla dieta di prima.
export function dietSince(plan, today = todayIso()) {
  if (!plan) return null;
  if (carried(plan)) return carried(plan);
  if (plan.valid_from && plan.valid_from <= today) return plan.valid_from;
  return localIso(plan.activated_at || plan.created_at);
}

// Da quando la scheda attiva ha gli stessi esercizi (colonna exercises_changed_at, migrazione 20261211002000).
export function programSince(program) {
  if (!program) return null;
  return localIso(program.exercises_changed_at || program.starts_on && `${program.starts_on}T12:00:00` || program.created_at);
}

// { days, weeks, since, short, long } oppure null.
export function ageOf(since, today = todayIso()) {
  if (!since) return null;
  const days = Math.max(0, daysBetween(since, today));
  const weeks = Math.floor(days / 7);
  // «0 g» si leggeva come grammi (giro di prove 21/12).
  const short = days === 0 ? "da oggi" : days < 7 ? `${days} ${days === 1 ? "giorno" : "giorni"}` : `${weeks} sett.`;
  const long = days === 0 ? "da oggi" : days < 7 ? `da ${days} ${days === 1 ? "giorno" : "giorni"}` : `da ${weeks} ${weeks === 1 ? "settimana" : "settimane"}`;
  return { days, weeks, since, short, long, sinceLabel: formatDay(since) };
}

// Età della dieta con l'ultimo piccolo cambio (per l'appunto al coach).
export function dietAgeOf(plan, today = todayIso()) {
  const age = ageOf(dietSince(plan, today), today);
  if (!age) return null;
  const minor = lastMinorChange(plan);
  return minor ? { ...age, minor: { ...minor, label: formatDay(minor.on) } } : age;
}

// "integrazione cambiata il 20 dic": appunto breve del piccolo cambio.
export const minorText = minor => (minor ? `${String(minor.note || "piccolo cambio").replace(/^./, c => c.toLowerCase())} il ${minor.label || formatDay(minor.on)}` : "");

// Riga breve per l'elenco atleti: "Dieta 6 sett. · Esercizi 3 sett.".
export function ageLine(age) {
  if (!age) return "";
  return [age.diet && `Dieta ${age.diet.short}`, age.program && `Esercizi ${age.program.short}`].filter(Boolean).join(" · ");
}

// Colonne che servono per l'età della dieta, senza scaricare tutto il contenuto del piano.
export const DIET_AGE_COLUMNS = "valid_from, activated_at, created_at, diet_since:content->>dietSince, minor_changes:content->minorChanges";

// Per tutti gli atleti del coach: { [athleteId]: { diet, program } }. Le regole RLS lasciano vedere solo
// i piani dei moduli che il coach segue.
export async function loadPlanAges(athletes, today = todayIso()) {
  if (!athletes.length) return {};
  const ids = athletes.map(a => a.id);
  const [plans, programs] = await Promise.all([
    supabase.from("nutrition_plans").select(`athlete_id, ${DIET_AGE_COLUMNS}`).in("athlete_id", ids).eq("status", "active").then(r => r.data || []),
    supabase.from("programs").select("athlete_id, exercises_changed_at, starts_on, created_at").in("athlete_id", ids).eq("status", "active").then(r => r.data || []),
  ]);
  const out = {};
  for (const a of athletes) {
    const plan = a.modules?.includes("nutrition") ? plans.find(p => p.athlete_id === a.id) : null;
    const program = a.modules?.includes("training") ? programs.find(p => p.athlete_id === a.id) : null;
    out[a.id] = { diet: dietAgeOf(plan, today), program: ageOf(programSince(program), today) };
  }
  return out;
}
