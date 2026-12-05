import { supabase } from "../../lib/supabase.js";
import { FUNCTIONS_URL } from "../../lib/connections.js";

export async function loadConnections() {
  const { data, error } = await supabase.from("connections").select("id, kind, label, linked_at, created_at, last_used_at, pair_expires");
  if (error) throw error;
  return Object.fromEntries((data || []).map(c => [c.kind, c]));
}

export async function newToken(kind) {
  const { data, error } = await supabase.rpc("connection_token", { k: kind });
  if (error) throw error;
  return data;
}

export async function telegramCode() {
  const { data, error } = await supabase.rpc("telegram_pair_code");
  if (error) throw error;
  return data;
}

export async function removeConnection(kind) {
  const { error } = await supabase.from("connections").delete().eq("kind", kind);
  if (error) throw error;
}

// Nome del bot (o configured: false se il bot non è ancora attivo).
export async function telegramInfo() {
  try {
    const res = await fetch(`${FUNCTIONS_URL}/telegram?azione=info`);
    if (!res.ok) return { configured: false };
    return await res.json();
  } catch {
    return { configured: false };
  }
}

export async function loadHealthDays(athleteId, days = 14) {
  const from = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const { data, error } = await supabase.from("health_daily").select("day, metric, value, source")
    .eq("athlete_id", athleteId).gte("day", from).order("day", { ascending: false });
  if (error) throw error;
  return data || [];
}
