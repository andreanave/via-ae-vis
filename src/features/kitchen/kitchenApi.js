import { supabase } from "../../lib/supabase.js";

const PREP = "id, athlete_id, title, start_day, days, cooked_on, meals, items, status, created_at, updated_at";
const LIST = "id, athlete_id, start_day, days, skip_meals, items, created_at, updated_at";
const YIELD = "food_key, method, factor, samples, last_raw, last_cooked, updated_at";

const check = ({ data, error }) => { if (error) throw error; return data; };

export const loadYields = async athleteId =>
  check(await supabase.from("food_yields").select(YIELD).eq("athlete_id", athleteId)) || [];

// Insert o update a mano: le colonne aggiornabili sono limitate, quindi niente upsert (vedi saveRow.js).
export const saveYield = async (athleteId, { food_key, method, ...values }) => {
  const row = { ...values, updated_at: new Date().toISOString() };
  const updated = check(await supabase.from("food_yields").update(row)
    .eq("athlete_id", athleteId).eq("food_key", food_key).eq("method", method).select(YIELD));
  if (updated?.length) return updated[0];
  return check(await supabase.from("food_yields").insert({ athlete_id: athleteId, food_key, method, ...row }).select(YIELD).single());
};

export const deleteYield = async (athleteId, food_key, method) =>
  check(await supabase.from("food_yields").delete().eq("athlete_id", athleteId).eq("food_key", food_key).eq("method", method));

export const loadPreps = async (athleteId, { active = true } = {}) => {
  let q = supabase.from("meal_preps").select(PREP).eq("athlete_id", athleteId).order("start_day", { ascending: false }).limit(10);
  if (active) q = q.eq("status", "active");
  return check(await q) || [];
};

export const loadPrep = async id => check(await supabase.from("meal_preps").select(PREP).eq("id", id).maybeSingle());

export const createPrep = async (athleteId, prep) =>
  check(await supabase.from("meal_preps").insert({ athlete_id: athleteId, ...prep }).select(PREP).single());

export const updatePrep = async (id, values) =>
  check(await supabase.from("meal_preps").update({ ...values, updated_at: new Date().toISOString() }).eq("id", id).select(PREP).single());

export const deletePrep = async id => check(await supabase.from("meal_preps").delete().eq("id", id));

export const loadLatestList = async athleteId =>
  check(await supabase.from("shopping_lists").select(LIST).eq("athlete_id", athleteId)
    .order("created_at", { ascending: false }).limit(1).maybeSingle());

export const createList = async (athleteId, list) =>
  check(await supabase.from("shopping_lists").insert({ athlete_id: athleteId, ...list }).select(LIST).single());

export const updateList = async (id, values) =>
  check(await supabase.from("shopping_lists").update({ ...values, updated_at: new Date().toISOString() }).eq("id", id).select(LIST).single());

// Diario delle cotture: pesi crudo e cotto registrati dall'atleta.
const COOK = "id, athlete_id, food_name, raw_g, cooked_g, cooked_on, portions, portions_taken, method, notes, created_at, updated_at";
export const loadCookingLogs = async athleteId =>
  check(await supabase.from("cooking_logs").select(COOK).eq("athlete_id", athleteId).order("cooked_on", { ascending: false }).order("created_at", { ascending: false }).limit(200)) || [];
export const saveCookingLog = async (athleteId, { id, ...values }) => {
  const row = { ...values, updated_at: new Date().toISOString() };
  if (id) return check(await supabase.from("cooking_logs").update(row).eq("id", id).select(COOK).single());
  return check(await supabase.from("cooking_logs").insert({ athlete_id: athleteId, ...row }).select(COOK).single());
};
// Un tocco = +1 o -1 applicato dal database (due dispositivi insieme contano entrambi); op = codice del tocco,
// lo stesso se si riprova, così non conta due volte.
export const takePortion = async (id, delta, op = crypto.randomUUID()) =>
  check(await supabase.rpc("cooking_take", { p_log: id, p_delta: delta, p_op: op }));
export const deleteCookingLog = async id => check(await supabase.from("cooking_logs").delete().eq("id", id));
