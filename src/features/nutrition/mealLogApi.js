import { supabase } from "../../lib/supabase.js";
import { saveRow } from "../../lib/saveRow.js";

const COLUMNS = "id, athlete_id, day, kind, item_key, item_name, plan_id, status, choices, choice_names, note, created_at, updated_at";

export const loadMealLogs = async (athleteId, fromDay, toDay = fromDay) => {
  const { data, error } = await supabase.from("meal_logs").select(COLUMNS)
    .eq("athlete_id", athleteId).gte("day", fromDay).lte("day", toDay).order("day");
  if (error) throw error;
  return data || [];
};

// Registra (o aggiorna) un pasto o un integratore del giorno.
export const saveMealLog = ({ athleteId, day, kind = "meal", key, name, planId = null, status = "done", choices = {}, choiceNames = [], note = "" }) =>
  saveRow(supabase, "meal_logs", { athlete_id: athleteId, day, kind, item_key: key }, {
    item_name: name, plan_id: planId, status, choices, choice_names: choiceNames, note: note.trim(), updated_at: new Date().toISOString(),
  }, { insertOnly: { created_by: athleteId }, columns: COLUMNS });

export const deleteMealLog = async id => {
  const { error } = await supabase.from("meal_logs").delete().eq("id", id);
  if (error) throw error;
};

// Spunta o toglie un integratore del giorno (item da buildDay). Con gli integratori segnati in automatico,
// togliere la spunta dopo l'orario vuol dire "non l'ho preso": resta una riga "skipped", altrimenti tornerebbe spuntato.
export async function setSupplementTaken({ athleteId, day, item, taken, logs = [], planId = null }) {
  const base = { athleteId, day, kind: "supplement", key: item.supplementKey, name: item.title, planId };
  if (taken) return saveMealLog(base);
  const log = logs.find(l => l.kind === "supplement" && l.item_key === (item.logKey || item.supplementKey) && (!l.day || l.day === day));
  if (log && (log.item_key !== item.supplementKey || !(item.autoMode && item.reached))) await deleteMealLog(log.id);
  if (item.autoMode && item.reached) return saveMealLog({ ...base, status: "skipped" });
  return null;
}

export const loadDayTimes = async athleteId => {
  // Un errore di lettura non è "nessun orario": chi chiama decide (gli avvisi integratori non si riscrivono).
  const { data, error } = await supabase.from("profiles").select("day_times").eq("id", athleteId).maybeSingle();
  if (error) throw error;
  return data?.day_times || {};
};

export const saveDayTimes = async (athleteId, times) => {
  const { error } = await supabase.from("profiles").update({ day_times: times }).eq("id", athleteId);
  if (error) throw error;
};
