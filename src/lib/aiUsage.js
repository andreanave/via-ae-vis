// Consumi dell'IA per la console del master (Nave 13/12: "teniamo sotto controllo i consumi").
// Neuroni = unità di Cloudflare Workers AI: 10.000 gratis al giorno (si azzerano alle 01:00 italiane, 00:00 UTC).
// Prezzi dei due modelli e quota in supabase/functions/_shared/aiQuota.js. Oltre la quota gratuita: 0,011 $ ogni 1.000 neuroni.
import { FREE_NEURONS, NEURONS_PER_M, neurons as tokenNeurons } from "../../supabase/functions/_shared/aiQuota.js";

export { FREE_NEURONS, NEURONS_PER_M };
export const NEURONS_PER_AUDIO_MIN = 46.63; // whisper-large-v3-turbo, verificato il 21/12
export const USD_PER_1000_NEURONS = 0.011;

export const neurons = (tokensIn, tokensOut, audioSeconds = 0, provider = "") =>
  tokenNeurons(tokensIn, tokensOut, provider) + ((Number(audioSeconds) || 0) / 60) * NEURONS_PER_AUDIO_MIN;

export const KIND_LABEL = { text: "Pasti a parole", photo: "Pasti da foto", label: "Etichette", recipe: "Ricette", video: "Ricette da video", program: "Schede", diet: "Diete", query: "Domande", voice: "Vocali", summary: "Riassunti" };

// Righe di ai_usage_summary (giorno, tipo, esito) -> un riepilogo per giorno, dal più recente.
export function usageByDay(rows) {
  const days = new Map();
  for (const r of rows || []) {
    const d = days.get(r.day) || { day: r.day, total: 0, ok: 0, failed: 0, kinds: {}, tokensIn: 0, tokensOut: 0, audio: 0, neurons: 0, provider: "", providers: [] };
    d.provider ||= r.provider || "";
    if (r.provider && !d.providers.includes(r.provider)) d.providers.push(r.provider);
    d.neurons += neurons(r.tokens_in, r.tokens_out, r.audio_s, r.provider);
    const n = Number(r.analyses) || 0;
    d.total += n;
    if (r.status === "ok") d.ok += n;
    if (r.status === "invalid" || r.status === "error") d.failed += n;
    d.kinds[r.kind] = (d.kinds[r.kind] || 0) + n;
    d.tokensIn += Number(r.tokens_in) || 0;
    d.tokensOut += Number(r.tokens_out) || 0;
    d.audio += Number(r.audio_s) || 0;
    days.set(r.day, d);
  }
  return [...days.values()]
    .map(d => ({ ...d, neurons: Math.round(d.neurons) }))
    .map(d => ({ ...d, freeShare: d.neurons / FREE_NEURONS, perAnalysis: d.total ? Math.round(d.neurons / d.total) : 0 }))
    .sort((a, b) => (a.day < b.day ? 1 : -1));
}

// Quante analisi stanno ancora nella quota gratuita di oggi, alla media dei giorni passati (almeno 1 neurone).
export function freeLeft(days, today) {
  const t = days.find(d => d.day === today);
  const used = t?.neurons || 0;
  const withData = days.filter(d => d.total > 0);
  const avg = withData.length ? withData.reduce((s, d) => s + d.neurons, 0) / withData.reduce((s, d) => s + d.total, 0) : 15;
  return { used, left: Math.max(0, Math.floor((FREE_NEURONS - used) / Math.max(avg, 1))), avg: Math.round(avg) };
}
