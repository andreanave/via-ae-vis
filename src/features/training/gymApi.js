import { supabase } from "../../lib/supabase.js";
import { marksFrom } from "../../lib/gyms.js";

// Palestre del coach e cosa c'è in ciascuna (migrazione 20261210007000_palestre.sql).
export async function loadGyms(ownerId) {
  const { data, error } = await supabase.from("gyms").select("id, name, city").eq("owner_id", ownerId).order("name");
  if (error) throw error;
  return data || [];
}

export async function loadGymMarks(gymId) {
  if (!gymId) return null;
  const { data, error } = await supabase.from("gym_exercises").select("exercise_id, available").eq("gym_id", gymId);
  if (error) throw error;
  return marksFrom(data);
}

// value: "si" | "no" | "" (toglie il segno).
export async function setGymMark(gymId, exerciseId, value) {
  const q = supabase.from("gym_exercises");
  const { error } = value
    ? await q.upsert({ gym_id: gymId, exercise_id: exerciseId, available: value === "si", updated_at: new Date().toISOString() })
    : await q.delete().eq("gym_id", gymId).eq("exercise_id", exerciseId);
  if (error) throw error;
}

export async function saveGym(ownerId, gym) {
  const row = { name: gym.name.trim(), city: gym.city?.trim() || null };
  const { data, error } = gym.id
    ? await supabase.from("gyms").update(row).eq("id", gym.id).select("id, name, city").single()
    : await supabase.from("gyms").insert({ ...row, owner_id: ownerId }).select("id, name, city").single();
  if (error) throw error;
  return data;
}

export async function deleteGym(id) {
  const { error } = await supabase.from("gyms").delete().eq("id", id);
  if (error) throw error;
}

// Palestra dell'atleta: sta sul collegamento coach-atleta.
export async function loadAthleteGym(athleteId, professionalId) {
  const { data, error } = await supabase.from("care_links").select("id, gym_id")
    .eq("athlete_id", athleteId).eq("professional_id", professionalId).eq("status", "active").maybeSingle();
  if (error) throw error;
  return data;
}

export async function setAthleteGym(linkId, gymId) {
  const { error } = await supabase.from("care_links").update({ gym_id: gymId }).eq("id", linkId);
  if (error) throw error;
}
