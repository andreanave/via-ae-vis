import { supabase } from "../../lib/supabase.js";

// Impostazioni dei promemoria (Nave 10/12). Senza riga valgono quelle di base: promemoria del report acceso, riepilogo spento.
// Gli orari dei promemoria dell'atleta vengono dagli orari della giornata (profiles.day_times); wake_at e bed_at di riserva.
export const DEFAULTS = { checkin_on: true, wake_at: "07:00", bed_at: "23:00", digest_weekday: null, digest_at: "08:00" };
const HM = /^\d{2}:\d{2}$/;
const minus30 = t => {
  const [h, m] = t.split(":").map(Number);
  if (h < 4) return "23:30"; // chi va a dormire dopo mezzanotte riceve il check-out alle 23:30
  const tot = h * 60 + m - 30;
  return `${String(Math.floor(tot / 60)).padStart(2, "0")}:${String(tot % 60).padStart(2, "0")}`;
};
// Come promemoria_run nel database, sugli orari del giorno già calcolati (timesForDay).
export function reminderTimes(times = {}, s = DEFAULTS) {
  const ok = k => (HM.test(times[k] || "") ? times[k] : null);
  return {
    morning: ok("checkin:morning") || s.wake_at || DEFAULTS.wake_at,
    evening: ok("checkin:evening") || minus30(ok("pref:dormire") || s.bed_at || DEFAULTS.bed_at),
  };
}
const hm = t => (t ? String(t).slice(0, 5) : t);

export async function loadReminders(userId) {
  const { data, error } = await supabase.from("reminder_settings").select("checkin_on, wake_at, bed_at, digest_weekday, digest_at").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data ? { ...data, wake_at: hm(data.wake_at), bed_at: hm(data.bed_at), digest_at: hm(data.digest_at) } : { ...DEFAULTS };
}

export async function saveReminders(userId, patch) {
  const { error } = await supabase.from("reminder_settings").upsert({ user_id: userId, ...patch, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw error;
}
