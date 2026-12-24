import { supabase } from "../../lib/supabase.js";

export async function loadSeenNews(userId) {
  const { data, error } = await supabase.from("app_guides").select("progress").eq("user_id", userId).eq("guide", "novita").maybeSingle();
  if (error) throw error;
  return data?.progress || [];
}

// app_guides permette di aggiornare solo alcune colonne: prima update, poi insert, mai upsert.
export async function saveSeenNews(userId, ids) {
  const patch = { progress: ids, done_at: new Date().toISOString() };
  const update = () => supabase.from("app_guides").update(patch).eq("user_id", userId).eq("guide", "novita").select("guide");
  const { data, error } = await update();
  if (error) throw error;
  if (data.length) return;
  const { error: err } = await supabase.from("app_guides").insert({ user_id: userId, guide: "novita", ...patch });
  if (err?.code === "23505") { await update(); return; } // creata nel frattempo da un altro dispositivo
  if (err) throw err;
}
