// Letture con l'IA (Nave 13/12, estese il 21/12) dalla edge function ai-read.
// Le immagini vengono rimpicciolite e ripulite dai metadati nel telefono (preparePhoto) e non si salvano.
import { supabase } from "./supabase.js";
import { preparePhoto } from "./mealPhoto.js";
import { requestId } from "./offPlan.js";
import { fileToWav } from "./audioWav.js";

const OFF = { label_ok: false, recipe_ok: false, program_ok: false, ask_ok: false, voice_ok: false, summary_ok: false, used: 0, daily_limit: 0 };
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
  no_consent: "L'atleta non ha ancora dato il consenso all'uso dell'IA sui suoi dati.",
  no_speech: "Nell'audio non sento parole: forse c'è solo musica.",
  too_long: "L'audio è troppo lungo.",
  bad_audio: "Non riesco a leggere l'audio di questo file.",
  offline: "Senza connessione l'IA non è disponibile.",
};
export const aiReadReason = r => REASONS[r] || "Non sono riuscito a leggere l'immagine. Riprova o scrivi i dati a mano.";

// Chiamata alla funzione ai-read: { [task]: risultato } oppure { error, reason }.
export async function callAi(body) {
  if (globalThis.navigator?.onLine === false) return { error: true, reason: "offline" };
  const { data, error } = await supabase.functions.invoke("ai-read", { body: { request_id: requestId(), ...body } });
  if (!error) return data;
  let reply = null;
  try { reply = await error.context?.json(); } catch { /* */ }
  return { error: true, reason: reply?.reason || (/fetch|network/i.test(String(error.message)) ? "offline" : "provider") };
}

// task "label" (1 foto), "recipe" o "program" (fino a 4 immagini, oppure solo il testo).
export async function readWithAi(task, files, { text = "" } = {}) {
  let images;
  try { images = await Promise.all([...files].slice(0, task === "label" ? 1 : 4).map(f => preparePhoto(f, { maxSide: 1600 }))); }
  catch (e) { return { error: true, reason: "bad_type", message: e.message }; }
  return callAi({ task, images, text });
}

// Ricetta da un video: dal telefono parte solo l'audio, già estratto. text = didascalia, se c'è.
export async function readVideoWithAi(file, { text = "" } = {}) {
  let audio;
  try { audio = await fileToWav(file, { maxSeconds: 180 }); }
  catch (e) { return { error: true, reason: "bad_audio", message: e.message }; }
  const res = await callAi({ task: "recipe", audio: audio.parts[0], text });
  return res?.error ? res : { ...res, cut: audio.cut };
}

// Vocale della chat → testo. I vocali lunghi partono a pezzi. subject = atleta della conversazione (serve il suo consenso).
export async function transcribeVoice(blob, subject) {
  let audio;
  try { audio = await fileToWav(blob, { maxSeconds: 300, partSeconds: 170 }); }
  catch (e) { return { error: true, reason: "bad_audio", message: e.message }; }
  const texts = [];
  for (const part of audio.parts) {
    const res = await callAi({ task: "voice", audio: part, subject });
    // Un pezzo di silenzio in fondo non butta via il resto.
    if (res?.error && !(res.reason === "no_speech" && audio.parts.length > 1)) return res;
    if (res?.voice?.text) texts.push(res.voice.text);
  }
  return texts.length ? { text: texts.join(" ") } : { error: true, reason: "no_speech" };
}
