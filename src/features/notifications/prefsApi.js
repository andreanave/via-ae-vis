import { supabase } from "../../lib/supabase.js";

export const PREFS_DEFAULTS = { muted: [], quiet_on: false, quiet_from: "22:30", quiet_to: "07:00" };
const hm = t => String(t || "").slice(0, 5);

export async function loadPrefs(userId) {
  const { data, error } = await supabase.from("notification_prefs").select("muted, quiet_on, quiet_from, quiet_to").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data ? { muted: data.muted || [], quiet_on: Boolean(data.quiet_on), quiet_from: hm(data.quiet_from), quiet_to: hm(data.quiet_to) } : { ...PREFS_DEFAULTS };
}

export async function savePrefs(userId, prefs) {
  const { muted, quiet_on, quiet_from, quiet_to } = prefs;
  const { error } = await supabase.from("notification_prefs")
    .upsert({ user_id: userId, muted, quiet_on, quiet_from, quiet_to, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw error;
}
