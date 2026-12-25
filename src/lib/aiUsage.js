// Consumi dell'IA per la console del master (Nave 13/12: "teniamo sotto controllo i consumi").
// Neuroni = unità di Cloudflare Workers AI: 10.000 gratis al giorno (si azzerano alle 01:00 italiane, 00:00 UTC).
// Prezzi di @cf/google/gemma-4-26b-a4b-it verificati il 13/12: 9.091 neuroni per milione di token in entrata,
// 27.273 in uscita (0,10 $ e 0,30 $ per milione). Oltre la quota gratuita: 0,011 $ ogni 1.000 neuroni.
export const FREE_NEURONS = 10000;
export const NEURONS_PER_M = { in: 9091, out: 27273 };
export const NEURONS_PER_AUDIO_MIN = 46.63; // whisper-large-v3-turbo, verificato il 21/12
export const USD_PER_1000_NEURONS = 0.011;

export const neurons = (tokensIn, tokensOut, audioSeconds = 0) =>
  ((Number(tokensIn) || 0) * NEURONS_PER_M.in + (Number(tokensOut) || 0) * NEURONS_PER_M.out) / 1e6 + ((Number(audioSeconds) || 0) / 60) * NEURONS_PER_AUDIO_MIN;

export const KIND_LABEL = { text: "Pasti a parole", photo: "Pasti da foto", label: "Etichette", recipe: "Ricette", video: "Ricette da video", program: "Schede", diet: "Diete", query: "Domande", voice: "Vocali", summary: "Riassunti" };

// Righe di ai_usage_summary (giorno, tipo, esito) -> un riepilogo per giorno, dal più recente.
export function usageByDay(rows) {
  const days = new Map();
  for (const r of rows || []) {
    const d = days.get(r.day) || { day: r.day, total: 0, ok: 0, failed: 0, kinds: {}, tokensIn: 0, tokensOut: 0, audio: 0, provider: "" };
    d.provider ||= r.provider || "";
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
    .map(d => ({ ...d, neurons: Math.round(neurons(d.tokensIn, d.tokensOut, d.audio)) }))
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
