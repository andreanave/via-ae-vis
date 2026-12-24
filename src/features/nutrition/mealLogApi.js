import { dropQueued, enqueue, isNetworkError, queuedMeals } from "../../lib/outbox.js";
import { supabase } from "../../lib/supabase.js";
import { saveRow } from "../../lib/saveRow.js";
import { DAY_KEY, DAY_NAME, refreshedNote } from "../../lib/dayVariations.js";
import { withAhead } from "../../lib/dayPlan.js";

const COLUMNS = "id, athlete_id, day, kind, item_key, item_name, plan_id, status, choices, choice_names, note, created_at, updated_at";

export const loadMealLogs = async (athleteId, fromDay, toDay = fromDay) => {
  const queued = queuedMeals(athleteId, fromDay, toDay);
  const { data, error } = await supabase.from("meal_logs").select(COLUMNS)
    .eq("athlete_id", athleteId).gte("day", fromDay).lte("day", toDay).order("day");
  if (error && !(queued.length && isNetworkError(error))) throw error;
  return withQueuedMeals(data || [], queued);
};
// Quello che aspetta la rete vale già adesso: senza, riaprendo il pasto la spunta tornava com'era prima (21/12).
export const withQueuedMeals = (rows, queued) => {
  const same = (a, b) => a.day === b.day && a.kind === b.kind && a.item_key === b.item_key;
  const out = rows.filter(r => !queued.some(q => q.removed && same(q, r)));
  for (const { removed, ...q } of queued) {
    if (removed) continue;
    const i = out.findIndex(r => same(q, r));
    if (i >= 0) out[i] = { ...out[i], ...q, id: out[i].id, created_at: out[i].created_at };
    else out.push(q);
  }
  return out;
};

// Registra (o aggiorna) un pasto o un integratore del giorno.
// Senza rete il pasto (o l'integratore) resta sul telefono e parte appena torna: la riga restituita ha queued: true
// e id null, e si toglie con deleteMealLog(riga) usando giorno, tipo e chiave.
export const SAVE_TIMEOUT_MS = 8000;
const withTimeout = (promise, ms = SAVE_TIMEOUT_MS) => {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error("Salvataggio timed out"), { name: "TimeoutError" })), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
};
const mealKey = (athleteId, day, kind, key) => `meal:${athleteId}:${day}:${kind}:${key}`;
export const saveMealLog = async ({ athleteId, day, kind = "meal", key, name, planId = null, status = "done", choices = {}, choiceNames = [], note = "" }) => {
  const updatedAt = new Date().toISOString();
  const args = { athleteId, day, kind, key, name, planId, status, choices, choiceNames, note: note.trim(), updatedAt };
  const queued = () => {
    if (!enqueue({ key: mealKey(athleteId, day, kind, key), kind: "meal", args })) return null;
    return { id: null, queued: true, athlete_id: athleteId, day, kind, item_key: key, item_name: name, plan_id: planId, status, choices,
      choice_names: choiceNames, note: args.note, updated_at: updatedAt, created_at: updatedAt };
  };
  if (globalThis.navigator?.onLine === false) { const q = queued(); if (q) return q; }
  try {
    // Rete lenta o appesa (iPhone che torna dal background): dopo SAVE_TIMEOUT_MS il pasto va in coda e parte dopo,
    // invece di lasciare il pulsante Fatto spento per minuti (Nave 21/12).
    const row = await withTimeout(saveRow(supabase, "meal_logs", { athlete_id: athleteId, day, kind, item_key: key }, {
      item_name: name, plan_id: planId, status, choices, choice_names: choiceNames, note: args.note, updated_at: updatedAt,
    }, { insertOnly: { created_by: athleteId }, columns: COLUMNS }));
    dropQueued(mealKey(athleteId, day, kind, key));
    return row;
  } catch (error) {
    if (isNetworkError(error)) { const q = queued(); if (q) return q; }
    throw error;
  }
};

// Accetta l'id o la riga intera: con la riga funziona anche per un pasto salvato offline (ancora senza id) e,
// senza rete, la cancellazione stessa va in coda.
export const deleteMealLog = async idOrLog => {
  const log = typeof idOrLog === "object" && idOrLog ? idOrLog : null;
  const k = log && log.athlete_id && log.day && log.item_key ? mealKey(log.athlete_id, log.day, log.kind || "meal", log.item_key) : null;
  const queueDelete = () => k && enqueue({ key: k, kind: "mealDelete", args: { athleteId: log.athlete_id, day: log.day, kind: log.kind || "meal", key: log.item_key } });
  if (log?.queued && !log.id) { dropQueued(k); return; }
  if (globalThis.navigator?.onLine === false && queueDelete()) return;
  let error;
  try { ({ error } = await (log?.id || !log ? supabase.from("meal_logs").delete().eq("id", log ? log.id : idOrLog)
    : supabase.from("meal_logs").delete().match({ athlete_id: log.athlete_id, day: log.day, kind: log.kind || "meal", item_key: log.item_key }))); }
  catch (e) { error = e; }
  if (error && isNetworkError(error) && queueDelete()) return;
  if (error) throw error;
  if (k) dropQueued(k);
};

// Tiene d'accordo il riassunto «Variazioni della giornata» quando un pasto si cambia fuori da quella finestra.
// logs: diario del giorno già aggiornato; times: orari dell'atleta, con i pasti decisi il giorno prima. Ritorna i log con la riga nuova.
export async function syncDaySummary({ athleteId, day, plan, meals, logs, times = null }) {
  const note = refreshedNote(plan.content, meals, withAhead(logs, times, day, meals));
  if (note === null) return logs;
  const row = logs.find(l => l.item_key === DAY_KEY), rest = logs.filter(l => l !== row);
  if (!note) { await deleteMealLog(row); return rest; }
  return [...rest, await saveMealLog({ athleteId, day, key: DAY_KEY, name: DAY_NAME, planId: plan.id, note })];
}

// Spunta o toglie un integratore del giorno (item da buildDay). Con gli integratori segnati in automatico,
// togliere la spunta dopo l'orario vuol dire "non l'ho preso": resta una riga "skipped", altrimenti tornerebbe spuntato.
export async function setSupplementTaken({ athleteId, day, item, taken, logs = [], planId = null }) {
  const base = { athleteId, day, kind: "supplement", key: item.supplementKey, name: item.title, planId };
  if (taken) return saveMealLog(base);
  const log = logs.find(l => l.kind === "supplement" && l.item_key === (item.logKey || item.supplementKey) && (!l.day || l.day === day));
  if (log && (log.item_key !== item.supplementKey || !(item.autoMode && item.reached))) await deleteMealLog(log);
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
