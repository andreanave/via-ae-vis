import { dropQueued, enqueue, isNetworkError } from "../../lib/outbox.js";
import { supabase } from "../../lib/supabase.js";
import { normalizeConfig } from "../../lib/checkinFields.js";
import { withWorkouts } from "../../lib/checkinMath.js";

export const loadSettings = async athleteId => {
  const { data } = await supabase.from("checkin_settings").select("config, updated_at").eq("athlete_id", athleteId).maybeSingle();
  return data ? normalizeConfig(data.config) : null;
};

// Righe dei giorni, con le sedute fatte contate in "workouts_done" (solo in lettura).
export const loadEntries = async (athleteId, fromDay, toDay) => {
  const [{ data, error }, { data: workouts, error: wError }] = await Promise.all([
    supabase.from("daily_entries").select("id, day, moment, values, status, updated_at")
      .eq("athlete_id", athleteId).gte("day", fromDay).lte("day", toDay),
    supabase.from("workout_logs").select("performed_on, status")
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
