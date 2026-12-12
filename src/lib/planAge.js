// Età di dieta e scheda per il coach (Nave 11/12): da quante settimane l'atleta ha lo stesso piano alimentare e da
// quanto la scheda attiva non cambia esercizi. Nessuna scadenza: è solo un'informazione da tenere d'occhio.
import { supabase } from "./supabase.js";
import { formatDay, todayIso } from "./format.js";

const localIso = ts => {
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? null : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 864e5);

// Da quando vale il piano alimentare attivo: la data "dal" del piano se è già arrivata, altrimenti l'attivazione.
export function dietSince(plan, today = todayIso()) {
  if (!plan) return null;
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
  const short = days < 7 ? `${days} g` : `${weeks} sett.`;
  const long = days === 0 ? "da oggi" : days < 7 ? `da ${days} ${days === 1 ? "giorno" : "giorni"}` : `da ${weeks} ${weeks === 1 ? "settimana" : "settimane"}`;
  return { days, weeks, since, short, long, sinceLabel: formatDay(since) };
}

// Riga breve per l'elenco atleti: "Dieta 6 sett. · Esercizi 3 sett.".
export function ageLine(age) {
  if (!age) return "";
  return [age.diet && `Dieta ${age.diet.short}`, age.program && `Esercizi ${age.program.short}`].filter(Boolean).join(" · ");
}

// Per tutti gli atleti del coach: { [athleteId]: { diet, program } }. Le regole RLS lasciano vedere solo
// i piani dei moduli che il coach segue.
export async function loadPlanAges(athletes, today = todayIso()) {
  if (!athletes.length) return {};
  const ids = athletes.map(a => a.id);
  const [plans, programs] = await Promise.all([
    supabase.from("nutrition_plans").select("athlete_id, valid_from, activated_at, created_at").in("athlete_id", ids).eq("status", "active").then(r => r.data || []),
    supabase.from("programs").select("athlete_id, exercises_changed_at, starts_on, created_at").in("athlete_id", ids).eq("status", "active").then(r => r.data || []),
  ]);
  const out = {};
  for (const a of athletes) {
    const plan = a.modules?.includes("nutrition") ? plans.find(p => p.athlete_id === a.id) : null;
    const program = a.modules?.includes("training") ? programs.find(p => p.athlete_id === a.id) : null;
    out[a.id] = { diet: ageOf(dietSince(plan, today), today), program: ageOf(programSince(program), today) };
  }
  return out;
}
