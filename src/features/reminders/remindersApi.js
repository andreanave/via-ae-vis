import { supabase } from "../../lib/supabase.js";

// Impostazioni dei promemoria (Nave 10/12). Senza riga valgono quelle di base: report alle 21:30, riepilogo spento.
export const DEFAULTS = { checkin_on: true, checkin_at: "21:30", digest_weekday: null, digest_at: "08:00" };
const hm = t => (t ? String(t).slice(0, 5) : t);

export async function loadReminders(userId) {
  const { data, error } = await supabase.from("reminder_settings").select("checkin_on, checkin_at, digest_weekday, digest_at").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data ? { ...data, checkin_at: hm(data.checkin_at), digest_at: hm(data.digest_at) } : { ...DEFAULTS };
}

export async function saveReminders(userId, patch) {
  const { error } = await supabase.from("reminder_settings").upsert({ user_id: userId, ...patch, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw error;
}
