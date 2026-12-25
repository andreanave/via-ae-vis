// Quota gratuita di Cloudflare e scelta fra i due modelli (Nave 25/12: due IA gratuite, lavori diversi).
// Il leggero (Gemma 4) fa tutto; l'avanzato (Qwen 3.8) solo i pasti difficili, perché costa circa dieci volte tanto
// e la quota gratuita è una sola per tutta l'app. Decide l'app, non il modello leggero: non si accorge di sbagliare.
// Niente dipendenze: lo usano la edge function estimate-meal, la console del master e i test.
export const FREE_NEURONS = 10000; // al giorno, si azzerano alle 00:00 UTC
// Oltre questa soglia l'avanzato si ferma: il resto della quota basta per circa 200 letture del leggero.
export const ADVANCED_UNTIL = 6000;

// Neuroni per milione di token, dai prezzi di Workers AI verificati il 25/12.
export const NEURONS_PER_M = { in: 9091, out: 27273 }; // @cf/google/gemma-4-26b-a4b-it
const BY_MODEL = [[/qwen3\.8-27b/i, { in: 40909, out: 290909 }]];

export const neurons = (tokensIn, tokensOut, provider = "") => {
  const rate = BY_MODEL.find(([re]) => re.test(provider))?.[1] || NEURONS_PER_M;
  return ((Number(tokensIn) || 0) * rate.in + (Number(tokensOut) || 0) * rate.out) / 1e6;
};

// rows: righe di ai_usage di oggi (UTC); null = non si sa quanto resta, quindi niente avanzato.
export const roomForAdvanced = rows =>
  Array.isArray(rows) && rows.reduce((s, r) => s + neurons(r.tokens_in, r.tokens_out, r.provider), 0) < ADVANCED_UNTIL;

// Un pasto è difficile se c'è una foto o se ha almeno tre cose e non sono tutte pesate.
const WEIGHED = /\d\s*(?:kg|gr|grammi|g|etti|etto|ml|cl|litri|litro|l)(?![a-zà-ù])/i;
export function isHardMeal({ text = "", photos = 0 } = {}) {
  if (photos > 0) return true;
  const parts = String(text).split(/(?<!\d),(?!\d)|[;\n+]|\s(?:e|con|più|poi)\s/i).map(s => s.trim()).filter(s => s.length > 1);
  return parts.length >= 3 && parts.some(p => !WEIGHED.test(p));
}
