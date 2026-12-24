import { dropQueued, enqueue, isNetworkError } from "../../lib/outbox.js";
import { supabase } from "../../lib/supabase.js";
import { normalizeConfig, shortConfig } from "../../lib/checkinFields.js";
import { addDays, dueWeekEnd, weekEndFor, withWorkouts } from "../../lib/checkinMath.js";

export const loadSettings = async athleteId => {
  const [{ data }, nutritionOnly] = await Promise.all([
    supabase.from("checkin_settings").select("config, updated_at").eq("athlete_id", athleteId).maybeSingle(),
    loadNutritionOnly(athleteId),
  ]);
  if (!data) return null;
  const config = normalizeConfig(data.config);
  return nutritionOnly ? shortConfig(config) : config;
};

// Seguito solo per l'alimentazione, senza nessuno per l'allenamento. Lo dice il database: un coach vede solo il
// proprio collegamento e non saprebbe se un altro segue l'allenamento.
export const loadNutritionOnly = async athleteId => {
  try { return (await supabase.rpc("nutrition_only", { athlete: athleteId })).data === true; } catch { return false; }
};

// Righe dei giorni, con le sedute fatte contate in "workouts_done" (solo in lettura).
export const loadEntries = async (athleteId, fromDay, toDay) => {
  const [{ data, error }, { data: workouts, error: wError }] = await Promise.all([
    supabase.from("daily_entries").select("id, day, moment, values, status, updated_at")
      .eq("athlete_id", athleteId).gte("day", fromDay).lte("day", toDay),
    supabase.from("workout_logs").select("performed_on, status, session_name, bonus")
      .eq("athlete_id", athleteId).eq("status", "done").gte("performed_on", fromDay).lte("performed_on", toDay),
  ]);
  if (error) throw error;
  // Registro sedute non letto: niente zeri finti, il settimanale lo mostra come "non disponibile".
  return withWorkouts(data || [], wError ? null : workouts || []);
};

// Senza rete il check-in resta sul telefono e parte da solo appena torna (risposta { queued: true }).
export const saveEntry = async (athleteId, day, moment, values, status) => {
  const updatedAt = new Date().toISOString();
  const queue = () => (enqueue({ key: `entry:${athleteId}:${day}:${moment}`, kind: "entry", args: { athleteId, day, moment, values, status, updatedAt } })
    ? { data: null, error: null, queued: true } : null);
  if (globalThis.navigator?.onLine === false) { const q = queue(); if (q) return q; }
  let res;
  try {
    res = await supabase.from("daily_entries")
      .upsert({ athlete_id: athleteId, day, moment, values, status, updated_at: updatedAt }, { onConflict: "athlete_id,day,moment" })
      .select("id, status, updated_at").single();
  } catch (error) { res = { data: null, error }; }
  if (res.error && isNetworkError(res.error)) return queue() || res;
  if (!res.error) dropQueued(`entry:${athleteId}:${day}:${moment}`);
  return res;
};

export const loadWeekly = async (athleteId, weekEnd) => {
  const { data } = await supabase.from("weekly_checkins").select("*").eq("athlete_id", athleteId).eq("week_end", weekEnd).maybeSingle();
  return data;
};

// Check settimanale da chiedere adesso (Nave 13/12): la sera dell'ultimo giorno della settimana e poi ogni giorno,
// finché non è inviato. Una settimana senza nessun giorno registrato (es. atleta appena arrivato) non si chiede.
// Risposta: { end, weekly, show, done, late } — late = la settimana è già finita (si chiede da lunedì in poi).
export const loadDueWeekly = async (athleteId, config, now = new Date()) => {
  if (!config?.weekly?.length) return { show: false };
  const today = todayOf(now);
  const thisEnd = weekEndFor(today, config.weekday);
  const end = dueWeekEnd(today, config.weekday, now.getHours());
  const [weekly, lastDraft, any] = await Promise.all([
    loadWeekly(athleteId, end),
    // Una bozza lasciata a metà resta da inviare anche se nel frattempo è finita un'altra settimana (revisione Codex 13/12).
    supabase.from("weekly_checkins").select("*").eq("athlete_id", athleteId).eq("status", "draft").lte("week_end", thisEnd)
      .order("week_end", { ascending: false }).limit(1).maybeSingle().then(r => r.data || null),
    supabase.from("daily_entries").select("day", { count: "exact", head: true })
      .eq("athlete_id", athleteId).gte("day", addDays(end, -6)).lte("day", end).then(r => r.count || 0),
  ]);
  const late = end < today;
  const draft = lastDraft && lastDraft.week_end !== end ? { end: lastDraft.week_end, weekly: lastDraft, show: true, done: false, late: lastDraft.week_end < today } : null;
  if (weekly?.status === "confirmed") {
    // Inviato: resta come fatto fino al giorno dopo, poi sparisce (o lascia il posto a una bozza ancora da inviare).
    if (draft) return draft;
    return { end, weekly, show: addDays(end, 1) >= today, done: true, late };
  }
  if (weekly?.status === "draft" || any > 0) return { end, weekly, show: true, done: false, late };
  if (draft) return draft;
  return { end, weekly: null, show: false, done: false, late };
};
const todayOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
