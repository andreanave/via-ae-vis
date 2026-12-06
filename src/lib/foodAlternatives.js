import { supabase } from "./supabase.js";

// Alternative condivise fra atleta e nutrizionista: alimenti del catalogo legati a un alimento del piano.
const norm = s => (s || "").trim().toLowerCase();

export async function loadAlternatives(athleteId, planFood) {
  const { data, error } = await supabase.from("food_alternatives")
    .select("id, plan_food, created_by, food:foods(id, name, brand, state, current:food_versions!foods_current_version(id, kcal, carbs_g, protein_g, fat_g))")
    .eq("athlete_id", athleteId).ilike("plan_food", norm(planFood));
  if (error) throw error;
  return (data || []).filter(r => r.food?.current).map(r => ({
    linkId: r.id, createdBy: r.created_by,
    food: { id: r.food.id, name: r.food.name, brand: r.food.brand, state: r.food.state, version_id: r.food.current.id,
      kcal: r.food.current.kcal, carbs_g: r.food.current.carbs_g, protein_g: r.food.current.protein_g, fat_g: r.food.current.fat_g },
  }));
}

export async function linkAlternative(athleteId, planFood, foodId) {
  const { error } = await supabase.from("food_alternatives").insert({ athlete_id: athleteId, plan_food: norm(planFood), food_id: foodId });
  // Già legata: va bene così.
  if (error && error.code !== "23505") throw error;
}

export async function unlinkAlternative(linkId) {
  const { error } = await supabase.from("food_alternatives").delete().eq("id", linkId);
  if (error) throw error;
}
