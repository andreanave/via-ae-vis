// Messaggi vocali in chat (Nave 11/12): formati, durata e testo che accompagna il file.

export const VOICE_MAX_SECONDS = 300;
export const VOICE_BUCKET = "chat-audio";

// Formati in ordine di preferenza: AAC in mp4 si ascolta ovunque (iPhone compreso), webm/opus come ripiego.
const CANDIDATES = ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];
export const pickMime = (isSupported = t => globalThis.MediaRecorder?.isTypeSupported?.(t)) => CANDIDATES.find(t => isSupported(t)) || "";

// Estensione e tipo senza codec (quello che accetta il bucket).
export const baseMime = mime => String(mime || "").split(";")[0].trim().toLowerCase() || "audio/mp4";
export const voiceExt = mime => ({ "audio/mp4": "mp4", "audio/x-m4a": "m4a", "audio/aac": "aac", "audio/webm": "webm", "audio/ogg": "ogg" })[baseMime(mime)] || "mp4";
export const voicePath = (linkId, messageId, mime) => `${linkId}/${messageId}.${voiceExt(mime)}`;

// 0:07, 1:32
export const clock = seconds => {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
// Durata salvata: almeno 1 secondo, al massimo il limite.
export const voiceSeconds = ms => Math.min(VOICE_MAX_SECONDS, Math.max(1, Math.round((Number(ms) || 0) / 1000)));
// Testo del messaggio: lo leggono notifiche, citazioni, fissati e lo specchio su Telegram.
export const voiceBody = seconds => `Messaggio vocale · ${clock(seconds)}`;

export const canRecord = () => Boolean(globalThis.navigator?.mediaDevices?.getUserMedia && globalThis.MediaRecorder);
