import { useEffect, useState } from "react";
import { supabase } from "./supabase.js";
import { addDays } from "./checkinMath.js";
import { todayIso } from "./format.js";
import { SHIFT_DAYS, undoShift } from "./dayShift.js";

// Giorni cambiati dall'atleta (riposo/allenamento, tipo di giorno alimentare, settimana spostata).
// Una copia resta sul telefono, così anche offline il piano di oggi è quello giusto.
const EVENT = "app:overrides";
const cacheKey = id => `app.overrides.${id}`;
const readCache = id => { try { return JSON.parse(localStorage.getItem(cacheKey(id)) || "[]"); } catch { return []; } };

export async function loadDayOverrides(athleteId) {
  const { data, error } = await supabase.from("schedule_overrides").select("day, kind, day_type, like_day, source, prev")
    .eq("athlete_id", athleteId).gte("day", addDays(todayIso(), -40));
  if (error) throw error;
  try { localStorage.setItem(cacheKey(athleteId), JSON.stringify(data || [])); } catch { /* niente copia */ }
  return data || [];
}

export function useDayOverrides(athleteId) {
  const [rows, setRows] = useState(() => (athleteId ? readCache(athleteId) : []));
  useEffect(() => {
    if (!athleteId) return undefined;
    let active = true;
    const load = () => loadDayOverrides(athleteId).then(r => active && setRows(r)).catch(() => {});
    load();
    window.addEventListener(EVENT, load);
    return () => { active = false; window.removeEventListener(EVENT, load); };
  }, [athleteId]);
  return rows;
}

const changed = () => window.dispatchEvent(new Event(EVENT));
export const onOverridesChange = fn => { window.addEventListener(EVENT, fn); return () => window.removeEventListener(EVENT, fn); };

export async function saveOverrides(rows) {
  const { error } = await supabase.from("schedule_overrides").upsert(rows, { onConflict: "athlete_id,day" });
  if (error) throw error;
  changed();
}

// Annulla lo spostamento: le righe scritte da "Oggi riposo" tornano alla scelta di prima (o spariscono);
// le scelte a mano fatte dopo restano.
export async function clearShift(athleteId, today) {
  const { data, error } = await supabase.from("schedule_overrides").select("athlete_id, day, prev")
    .eq("athlete_id", athleteId).eq("source", "shift").gte("day", today).lte("day", addDays(today, SHIFT_DAYS));
  if (error) throw error;
  const { restore, remove } = undoShift(data || []);
  if (restore.length) {
    const { error: e1 } = await supabase.from("schedule_overrides").upsert(restore, { onConflict: "athlete_id,day" });
    if (e1) throw e1;
  }
  if (remove.length) {
    const { error: e2 } = await supabase.from("schedule_overrides").delete().eq("athlete_id", athleteId).eq("source", "shift").in("day", remove);
    if (e2) throw e2;
  }
  changed();
}

export async function clearDay(athleteId, day) {
  const { error } = await supabase.from("schedule_overrides").delete().eq("athlete_id", athleteId).eq("day", day);
  if (error) throw error;
  changed();
}

// Ripristina la settimana (Nave 12/12: "se ho saltato o spostato per errore come torno indietro?"):
// tutti i cambi da oggi in poi (spostamenti, settimana slittata, giornata cambiata) tornano come da scheda.
export async function clearFrom(athleteId, from, to) {
  const { error } = await supabase.from("schedule_overrides").delete().eq("athlete_id", athleteId).gte("day", from).lte("day", to);
  if (error) throw error;
  changed();
}
