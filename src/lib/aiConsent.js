// Consenso dell'atleta all'uso dell'IA sui suoi vocali e check-in (Nave 21/12). Lo dà e lo toglie solo lui, quando vuole.
import { supabase } from "./supabase.js";

// null = non ha ancora risposto, altrimenti { granted }.
export async function loadConsent(athleteId) {
  const { data, error } = await supabase.from("ai_consents").select("granted, updated_at").eq("athlete_id", athleteId).maybeSingle();
  if (error) throw error;
  return data || null;
}
export async function saveConsent(athleteId, granted) {
  const { error } = await supabase.from("ai_consents").upsert({ athlete_id: athleteId, granted, updated_at: new Date().toISOString() }, { onConflict: "athlete_id" });
  if (error) throw error;
}
