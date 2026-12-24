import { supabase } from "../../lib/supabase.js";

// Guide già viste e punto della configurazione: { done: Set, studio: passi rivisti }.
export async function loadGuides(userId) {
  const { data, error } = await supabase.from("app_guides").select("guide, done_at, progress").eq("user_id", userId);
  if (error) throw error;
  const rows = data || [];
  return { done: new Set(rows.filter(r => r.done_at).map(r => r.guide)), studio: rows.find(r => r.guide === "studio")?.progress || [] };
}

// Finita una guida: si segna una volta per persona, vale su ogni dispositivo.
export async function finishGuides(userId, guides) {
  for (const guide of guides) {
    const { error } = await supabase.from("app_guides").insert({ user_id: userId, guide });
    if (error && error.code !== "23505") throw error; // 23505 = già segnata da un altro dispositivo
  }
}

export async function saveStudioProgress(userId, progress, finished = false) {
  const patch = { progress, ...(finished ? { done_at: new Date().toISOString() } : {}) };
  const { data, error } = await supabase.from("app_guides").update(patch).eq("user_id", userId).eq("guide", "studio").select("guide");
  if (error) throw error;
  if (data.length) return;
  const { error: err } = await supabase.from("app_guides").insert({ user_id: userId, guide: "studio", done_at: null, ...patch });
  if (err) throw err;
}
