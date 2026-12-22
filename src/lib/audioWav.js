// Audio di un video o di un vocale → WAV mono 16 bit a 16 kHz in base64 (Nave 21/12), pronto per la trascrizione.
// Si fa tutto nel telefono: il video non parte mai, solo la voce, e non si salva da nessuna parte.
export const RATE = 16000;
const MAX_FILE = 150_000_000;

// Ricampionamento semplice con media dei campioni vicini: basta per la voce.
export function resample(input, from, to = RATE) {
  if (from === to) return input;
  const ratio = from / to, out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const a = Math.floor(i * ratio), b = Math.max(a + 1, Math.min(input.length, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let k = a; k < b; k++) sum += input[k];
    out[i] = sum / (b - a);
  }
  return out;
}

export function encodeWav(samples, rate = RATE) {
  const bytes = new Uint8Array(44 + samples.length * 2), v = new DataView(bytes.buffer);
  const tag = (at, t) => { for (let i = 0; i < t.length; i++) bytes[at + i] = t.charCodeAt(i); };
  tag(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); tag(8, "WAVEfmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  tag(36, "data"); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return bytes;
}

export function toBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function decode(buffer) {
  const Ctx = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  if (!Ctx) throw new Error("Questo telefono non riesce a leggere l'audio del file.");
  // decodeAudioData svuota il buffer: una copia per il secondo tentativo, con la frequenza che accettano tutti.
  const copy = buffer.slice(0);
  try { return await new Ctx(1, 1, RATE).decodeAudioData(buffer); } catch { return new Ctx(1, 1, 44100).decodeAudioData(copy); }
}

/** File → { parts: [base64], seconds, cut }. cut = il file era più lungo di maxSeconds ed è stato tagliato. */
export async function fileToWav(file, { maxSeconds = 180, partSeconds = maxSeconds } = {}) {
  if (!file) throw new Error("Nessun file.");
  if (file.size > MAX_FILE) throw new Error("Il video è troppo grande: scegline uno più corto o usa gli screenshot.");
  let audio;
  try { audio = await decode(await file.arrayBuffer()); } catch { throw new Error("Non riesco a leggere l'audio di questo file. Prova con gli screenshot."); }
  const cut = audio.duration > maxSeconds + 1;
  const n = Math.min(audio.length, Math.ceil(maxSeconds * audio.sampleRate));
  const mono = new Float32Array(n);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const data = audio.getChannelData(c);
    for (let i = 0; i < n; i++) mono[i] += data[i] / audio.numberOfChannels;
  }
  const samples = resample(mono, audio.sampleRate);
  const parts = [];
  for (let i = 0; i < samples.length; i += partSeconds * RATE) parts.push(toBase64(encodeWav(samples.subarray(i, i + partSeconds * RATE))));
  if (!parts.length) throw new Error("Il file non ha audio.");
  return { parts, seconds: samples.length / RATE, cut };
}
