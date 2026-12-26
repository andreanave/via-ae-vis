import { supabase } from "../../lib/supabase.js";
import { fetchAll, fetchIn } from "../../lib/fetchPages.js";

// Tutto l'anno dell'atleta. Si legge con le regole di accesso di sempre e i conti si fanno sul telefono.
export async function loadYear(athleteId, year) {
  const from = `${year}-01-01`, to = `${year}-12-31`;
  const own = (table, cols, day) => fetchAll(() => supabase.from(table).select(cols).eq("athlete_id", athleteId).gte(day, from).lte(day, to).order(day).order("id"));
  const [workouts, entries, meals, intake] = await Promise.all([
    own("workout_logs", "id, performed_on, status, started_at, finished_at", "performed_on"),
    own("daily_entries", "id, day, moment, values", "day"),
    own("meal_logs", "id, day, kind, item_key, status, choices", "day"),
    supabase.from("athlete_intakes").select("answers").eq("athlete_id", athleteId).eq("status", "done").order("submitted_at", { ascending: false }).limit(1).then(r => r.data?.[0] || null),
  ]);
  const ids = workouts.filter(w => w.status === "done").map(w => w.id);
  const sets = ids.length ? await fetchIn("set_logs", "id, workout_id, exercise_name, load, reps, timed, done_at, kind", "workout_id", ids, q => q.order("id")) : [];
  return { year, workouts, sets, entries, meals, goal: String(intake?.answers?.goal || "") };
}

// C'è abbastanza da raccontare? Due conteggi leggeri, solo nei giorni in cui compare l'invito.
export async function hasYear(athleteId, year) {
  const count = (table, day) => supabase.from(table).select("id", { count: "exact", head: true }).eq("athlete_id", athleteId).gte(day, `${year}-01-01`).lte(day, `${year}-12-31`);
  const [w, e] = await Promise.all([count("workout_logs", "performed_on").eq("status", "done"), count("daily_entries", "day")]);
  return (w.count || 0) >= 3 || (e.count || 0) >= 10;
}
