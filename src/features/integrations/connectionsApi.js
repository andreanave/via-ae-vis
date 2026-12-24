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

// Atleti del coach con il loro gruppo Telegram (se collegato).
export async function loadAthleteGroups(coachId) {
  const [{ data: links, error }, { data: groups, error: e2 }] = await Promise.all([
    supabase.from("care_links").select("id, athlete:profiles!care_links_athlete_id_fkey(id, full_name)")
      .eq("professional_id", coachId).eq("status", "active"),
    supabase.from("telegram_groups").select("care_link_id, title, linked_at, confirmed_at, pair_expires, mirror_ok_at"),
  ]);
  if (error || e2) throw error || e2;
  const byLink = Object.fromEntries((groups || []).map(g => [g.care_link_id, g]));
  return (links || []).map(l => ({ linkId: l.id, name: l.athlete?.full_name || "Atleta", group: byLink[l.id] || null }))
    .sort((a, b) => a.name.localeCompare(b.name, "it"));
}

export async function groupCode(linkId) {
  const { data, error } = await supabase.rpc("telegram_group_code", { link: linkId });
  if (error) throw error;
  return data;
}

export async function confirmGroup(linkId) {
  const { error } = await supabase.rpc("telegram_group_confirm", { link: linkId });
  if (error) throw error;
}

// Atleta: i gruppi Telegram collegati ai suoi percorsi (li vede e li può scollegare).
export async function loadMyGroups(athleteId) {
  const { data, error } = await supabase.from("care_links")
    .select("id, professional:profiles!care_links_professional_id_fkey(full_name), telegram_groups(title, linked_at, confirmed_at, mirror_ok_at)")
    .eq("athlete_id", athleteId).eq("status", "active");
  if (error) throw error;
  return (data || []).map(l => ({ linkId: l.id, coach: l.professional?.full_name || "Coach", group: [].concat(l.telegram_groups || [])[0] || null }))
    .filter(r => r.group?.linked_at);
}

// Atleta: consenso a copiare la chat con il coach nel gruppo (si può togliere quando vuole).
export async function setGroupMirror(linkId, ok) {
  const { error } = await supabase.rpc("telegram_group_mirror", { link: linkId, ok });
  if (error) throw error;
}

export async function unlinkGroup(linkId) {
  const { error } = await supabase.from("telegram_groups").delete().eq("care_link_id", linkId);
  if (error) throw error;
}

// Cosa scrive il bot nei gruppi del coach (una riga per coach; senza riga vale tutto acceso).
export const GROUP_DEFAULTS = { group_program: true, group_appointments: true, group_videos: true, welcome: "" };
export async function loadGroupSettings(coachId) {
  const { data, error } = await supabase.from("telegram_settings").select("group_program, group_appointments, group_videos, welcome")
    .eq("professional_id", coachId).maybeSingle();
  if (error) throw error;
  return { ...GROUP_DEFAULTS, ...data };
}
export async function saveGroupSettings(coachId, settings) {
  const { error } = await supabase.from("telegram_settings").upsert({ professional_id: coachId, ...settings, updated_at: new Date().toISOString() });
  if (error) throw error;
}

// Google Calendar collegato direttamente (edge function "google").
export async function googleInfo() {
  try {
    const res = await fetch(`${FUNCTIONS_URL}/google?azione=info`);
    return res.ok ? await res.json() : { configured: false };
  } catch { return { configured: false }; }
}
export async function loadGoogle() {
  const { data, error } = await supabase.from("google_accounts").select("linked_at, last_sync_at, last_error").maybeSingle();
  if (error) throw error;
  return data;
}
// Porta a Google per il permesso; al ritorno l'app si riapre su Collegamenti con ?google=esito.
export async function startGoogle() {
  const { data, error } = await supabase.rpc("google_oauth_state");
  if (error) throw error;
  window.location.assign(`${FUNCTIONS_URL}/google?azione=avvia&s=${data}`);
}
export async function removeGoogle() {
  const { error } = await supabase.from("google_accounts").delete().not("user_id", "is", null);
  if (error) throw error;
}
