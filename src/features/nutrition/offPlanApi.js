// Chiamate del pasto fuori piano: stato dell'IA per l'atleta e analisi con la edge function estimate-meal.
import { supabase } from "../../lib/supabase.js";

export async function aiStatus() {
  const { data, error } = await supabase.rpc("ai_meal_status");
  if (error) return { enabled: false, text_ok: false, photo_ok: false, used: 0, daily_limit: 0 };
  const row = Array.isArray(data) ? data[0] : data;
  return row || { enabled: false, text_ok: false, photo_ok: false, used: 0, daily_limit: 0 };
}

// Messaggi per l'atleta: dicono sempre cosa resta da fare (cerca negli alimenti o scrivi i valori).
const REASONS = {
  quota: "Hai usato tutte le analisi con l'IA di oggi. Puoi cercare gli alimenti o scrivere i valori a mano.",
  global_quota: "Le analisi con l'IA per oggi sono finite. Puoi cercare gli alimenti o scrivere i valori a mano.",
  provider_quota: "Le analisi con l'IA per oggi sono finite. Puoi cercare gli alimenti o scrivere i valori a mano.",
  disabled: "L'analisi con l'IA non è attiva per il tuo account.",
  photo_disabled: "L'analisi delle foto non è attiva per il tuo account: descrivi il pasto a parole.",
  not_configured: "L'analisi con l'IA non è ancora attiva. Puoi cercare gli alimenti o scrivere i valori a mano.",
  busy: "Sto già analizzando un pasto: aspetta qualche secondo.",
  duplicate: "Questa analisi è già partita.",
  malformed: "L'IA ha risposto in modo non valido. Riprova, oppure cerca gli alimenti.",
  provider: "Il servizio di analisi non risponde. Riprova tra poco, oppure cerca gli alimenti.",
  too_big: "La foto è troppo grande.",
  bad_type: "Questo file non è una foto valida.",
  offline: "Senza connessione l'IA non è disponibile: cerca gli alimenti (funziona anche offline) o scrivi i valori.",
};
export const reasonText = r => REASONS[r] || "Non sono riuscito ad analizzare il pasto. Riprova, oppure cerca gli alimenti.";

export async function estimateMeal({ requestId, text, images = [], answers = [], items = undefined }) {
  if (globalThis.navigator?.onLine === false) return { error: true, reason: "offline" };
  const { data, error } = await supabase.functions.invoke("estimate-meal", { body: { request_id: requestId, text, images, answers, items } });
  if (error) {
    let body = null;
    try { body = await error.context?.json(); } catch { /* */ }
    return { error: true, reason: body?.reason || (/fetch|network/i.test(String(error.message)) ? "offline" : "provider"), used: body?.used ?? null, limit: body?.limit ?? null };
  }
  return data;
}
