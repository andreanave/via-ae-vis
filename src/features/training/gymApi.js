import { supabase } from "../../lib/supabase.js";
import { marksFrom } from "../../lib/gyms.js";
import { availabilityMap } from "../../lib/gymEquipment.js";

// Palestre del coach e cosa c'è in ciascuna (migrazione 20261210007000_palestre.sql).
const GYM_COLS = "id, name, city, kind";

export async function loadGyms(ownerId) {
  const { data, error } = await supabase.from("gyms").select(`${GYM_COLS}, gym_equipment(count)`).eq("owner_id", ownerId).order("name");
  if (error) throw error;
  return (data || []).map(({ gym_equipment: eq, ...g }) => ({ ...g, equipmentCount: eq?.[0]?.count || 0 }));
}

// Segni sui singoli esercizi e attrezzatura di una palestra: { marks: Map, equipment: Set }.
export async function loadGymData(gymId) {
  if (!gymId) return null;
  const [m, e] = await Promise.all([
    supabase.from("gym_exercises").select("exercise_id, available").eq("gym_id", gymId),
    supabase.from("gym_equipment").select("item").eq("gym_id", gymId),
  ]);
  if (m.error) throw m.error;
  if (e.error) throw e.error;
  return { marks: marksFrom(m.data), equipment: new Set((e.data || []).map(r => r.item)) };
}

// Cosa si può fare in palestra, esercizio per esercizio: Map exercise_id -> true/false (forma usata dalla scheda).
// Dal 12/12 conta l'attrezzatura della palestra; il segno sul singolo esercizio resta come eccezione.
export async function loadGymMarks(gymId, catalog = null) {
  if (!gymId) return null;
  const gym = await loadGymData(gymId);
  let list = catalog;
  if (!list) {
    const { data: owner } = await supabase.from("gyms").select("owner_id").eq("id", gymId).maybeSingle();
    const { data, error } = owner ? await supabase.from("exercises").select("id, name, equipment, bodyweight, needs").eq("owner_id", owner.owner_id) : { data: [] };
    if (error) throw error;
    list = data || [];
  }
  return availabilityMap(list, gym);
}

// Attrezzatura: aggiunge e toglie le voci che cambiano.
export async function saveGymEquipment(gymId, before, after) {
  const add = [...after].filter(x => !before.has(x));
  const del = [...before].filter(x => !after.has(x));
  if (add.length) { const { error } = await supabase.from("gym_equipment").insert(add.map(item => ({ gym_id: gymId, item }))); if (error) throw error; }
  if (del.length) { const { error } = await supabase.from("gym_equipment").delete().eq("gym_id", gymId).in("item", del); if (error) throw error; }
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
  const row = { name: gym.name.trim(), city: gym.city?.trim() || null, kind: gym.kind === "casa" ? "casa" : "palestra" };
  const { data, error } = gym.id
    ? await supabase.from("gyms").update(row).eq("id", gym.id).select(GYM_COLS).single()
    : await supabase.from("gyms").insert({ ...row, owner_id: ownerId }).select(GYM_COLS).single();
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
