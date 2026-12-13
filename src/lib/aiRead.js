// Letture con l'IA di etichette e ricette (Nave 13/12) dalla edge function ai-read.
// Le immagini vengono rimpicciolite e ripulite dai metadati nel telefono (preparePhoto) e non si salvano.
import { supabase } from "./supabase.js";
import { preparePhoto } from "./mealPhoto.js";
import { requestId } from "./offPlan.js";

const OFF = { label_ok: false, recipe_ok: false, used: 0, daily_limit: 0 };
export async function aiToolsStatus() {
  try {
    const { data, error } = await supabase.rpc("ai_tools_status");
    if (error) return OFF;
    return (Array.isArray(data) ? data[0] : data) || OFF;
  } catch { return OFF; }
}

const REASONS = {
  quota: "Hai usato tutte le letture con l'IA di oggi: scrivi i dati a mano.",
  global_quota: "Le letture con l'IA per oggi sono finite: scrivi i dati a mano.",
  provider_quota: "Le letture con l'IA per oggi sono finite: scrivi i dati a mano.",
  disabled: "La lettura con l'IA non è attiva per il tuo account.",
  photo_disabled: "La lettura delle foto con l'IA è spenta per ora.",
  not_configured: "La lettura con l'IA non è ancora attiva.",
  busy: "Sto già leggendo un'immagine: aspetta qualche secondo.",
  duplicate: "Questa lettura è già partita.",
  malformed: "L'IA ha risposto in modo non valido. Riprova o scrivi i dati a mano.",
  implausible: "I numeri letti non tornano (più di 100 g di nutrienti su 100 g). Rifai la foto più da vicino o scrivili a mano.",
  provider: "Il servizio dell'IA non risponde. Riprova tra poco.",
  too_big: "L'immagine è troppo grande.",
  bad_type: "Questo file non è un'immagine valida.",
  offline: "Senza connessione l'IA non è disponibile.",
};
export const aiReadReason = r => REASONS[r] || "Non sono riuscito a leggere l'immagine. Riprova o scrivi i dati a mano.";

// task "label" (1 foto) o "recipe" (fino a 4 screenshot + didascalia facoltativa).
export async function readWithAi(task, files, { text = "" } = {}) {
  if (globalThis.navigator?.onLine === false) return { error: true, reason: "offline" };
  let images;
  try { images = await Promise.all([...files].slice(0, task === "label" ? 1 : 4).map(f => preparePhoto(f, { maxSide: 1600 }))); }
  catch (e) { return { error: true, reason: "bad_type", message: e.message }; }
  const { data, error } = await supabase.functions.invoke("ai-read", { body: { request_id: requestId(), task, images, text } });
  if (error) {
    let body = null;
    try { body = await error.context?.json(); } catch { /* */ }
    return { error: true, reason: body?.reason || (/fetch|network/i.test(String(error.message)) ? "offline" : "provider") };
  }
  return data;
}
