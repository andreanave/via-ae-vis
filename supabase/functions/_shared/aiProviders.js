// Fornitori di IA dietro un'unica interfaccia (Nave 13/12, esteso il 22/12): si cambia fornitore SOLO dai segreti
// di Supabase (vedi aiFromEnv in fondo e docs/ia-fornitori.md), senza toccare funzioni, app o database.
// Ogni fornitore ha la stessa forma:
//   complete({ messages, maxTokens, timeoutMs }) -> { text, tokensIn, tokensOut, finish }
//   transcribe({ wavBase64, timeoutMs })         -> { text }      (assente se non sa trascrivere)
// Nessun fornitore registra il contenuto: nei log vanno solo stato HTTP e codici.

async function post(fetchImpl, url, init, timeoutMs) {
  const res = await fetchImpl(url, { method: "POST", ...init, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) {
    await res.body?.cancel();
    // 429 = quota finita: l'app lo dice e propone di scrivere a mano.
    const err = new Error(`provider_${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

export const CLOUDFLARE_MODEL = "@cf/google/gemma-4-26b-a4b-it";
// Modello avanzato, stessa quota gratuita: legge anche le foto. Solo per le foto dei pasti (aiQuota.js).
export const CLOUDFLARE_ADVANCED = "@cf/qwen/qwen3.8-27b";
export const CLOUDFLARE_WHISPER = "@cf/openai/whisper-large-v3-turbo";

export function cloudflareProvider({ accountId, token, model = CLOUDFLARE_MODEL, whisper = CLOUDFLARE_WHISPER, fetchImpl = fetch, timeoutMs: base = 45000 }) {
  const run = m => `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${m}`;
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  return {
    name: "cloudflare",
    model,
    async complete({ messages, maxTokens = 1500, timeoutMs = base }) {
      // Gemma 4 su Workers AI ragiona prima di rispondere e il ragionamento consuma i token della risposta
      // (collaudo 13/12: 900 token finiti prima del JSON). Lo spegniamo: qui serve solo il JSON.
      const body = await post(fetchImpl, run(model), { headers,
        body: JSON.stringify({ messages, max_tokens: maxTokens, max_completion_tokens: maxTokens, temperature: 0.2, chat_template_kwargs: { enable_thinking: false } }) }, timeoutMs);
      const r = body?.result || {};
      return { ...readChoice(r, r.response), tokensIn: r.usage?.prompt_tokens ?? null, tokensOut: r.usage?.completion_tokens ?? null };
    },
    // Whisper: circa 47 neuroni al minuto (verificato il 21/12). Il filtro delle voci salta musica e silenzi.
    async transcribe({ wavBase64, timeoutMs = base }) {
      const body = await post(fetchImpl, run(whisper), { headers, body: JSON.stringify({ audio: wavBase64, task: "transcribe", vad_filter: true }) }, timeoutMs);
      const r = body?.result || {};
      return { text: String(r.text ?? r.transcription_info?.text ?? "").trim() };
    },
  };
}

function readChoice(r, fallback) {
  const choice = r.choices?.[0] || {};
  const text = choice.message?.content ?? fallback ?? "";
  return { text: typeof text === "string" ? stripThinking(text) : JSON.stringify(text), finish: choice.finish_reason || null };
}

// Qualunque servizio con le API in formato OpenAI (OpenAI, Gemini a pagamento, Mistral e altri): cambiano indirizzo, chiave e modello.
export function openaiProvider({ baseUrl, key, model, transcribeModel = "", fetchImpl = fetch, timeoutMs: base = 45000 }) {
  const root = String(baseUrl).replace(/\/+$/, "");
  const auth = { Authorization: `Bearer ${key}` };
  // I modelli recenti di OpenAI vogliono max_completion_tokens e la temperatura predefinita; gli altri il formato classico.
  const isOpenAi = /^https:\/\/([a-z0-9-]+\.)*openai\.com(\/|$)/i.test(root);
  const provider = {
    name: "openai",
    model,
    async complete({ messages, maxTokens = 1500, timeoutMs = base }) {
      const limits = isOpenAi ? { max_completion_tokens: maxTokens } : { max_tokens: maxTokens, temperature: 0.2 };
      const r = await post(fetchImpl, `${root}/chat/completions`, { headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages, ...limits }) }, timeoutMs);
      return { ...readChoice(r || {}), tokensIn: r?.usage?.prompt_tokens ?? null, tokensOut: r?.usage?.completion_tokens ?? null };
    },
  };
  if (transcribeModel) provider.transcribe = async ({ wavBase64, timeoutMs = base }) => {
    const form = new FormData();
    form.append("model", transcribeModel);
    form.append("file", new Blob([Uint8Array.from(atob(wavBase64), c => c.charCodeAt(0))], { type: "audio/wav" }), "audio.wav");
    const r = await post(fetchImpl, `${root}/audio/transcriptions`, { headers: auth, body: form }, timeoutMs);
    return { text: String(r?.text ?? "").trim() };
  };
  return provider;
}

// Toglie l'eventuale ragionamento rimasto nel testo (<|channel>thought ... <channel|>, <think> ... </think>).
export function stripThinking(text) {
  return String(text ?? "")
    .replace(/<\|channel\|?>\s*thought[\s\S]*?<\|?channel\|>/gi, "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<\|?turn\|?>/gi, "")
    .trim();
}

export function mockProvider(estimate) {
  return {
    name: "mock",
    model: "simulato",
    async complete({ request }) {
      return { text: JSON.stringify(estimate(request)), tokensIn: 0, tokensOut: 0 };
    },
    async transcribe() {
      return { text: "Per i pancake proteici servono quaranta grammi di farina d'avena, cento millilitri di albume e mezza banana." };
    },
  };
}

// L'unico punto in cui si sceglie il fornitore. get(nome) legge un segreto; mock = risposte simulate della funzione.
//   AI_MEAL_ENABLED  false | mock | true: interruttore generale di tutta l'IA (il nome è rimasto quello dei pasti)
//   AI_PROVIDER      cloudflare (predefinito) | openai (qualunque servizio in formato OpenAI)
//   cloudflare: CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_AI_TOKEN, facoltativi AI_MEAL_MODEL e AI_TRANSCRIBE_MODEL
//               AI_ADVANCED_MODEL: modello per le foto dei pasti (ai.advanced), «off» per usare solo il leggero
//   openai:     AI_API_URL, AI_API_KEY, AI_MODEL, facoltativo AI_TRANSCRIBE_MODEL
// Se il fornitore scelto non sa trascrivere e i segreti di Cloudflare ci sono ancora, l'audio resta a Cloudflare.
// Configurazione incompleta o nome sbagliato: null, cioè IA spenta. Mai un ripiego silenzioso su un altro fornitore.
export function aiFromEnv(get, mock, fetchImpl = fetch) {
  const v = k => String(get(k) || "").trim();
  const mode = (v("AI_MEAL_ENABLED") || "false").toLowerCase();
  if (mode === "mock") return mockProvider(mock);
  if (mode !== "true") return null;
  const which = (v("AI_PROVIDER") || "cloudflare").toLowerCase();
  const accountId = v("CLOUDFLARE_ACCOUNT_ID"), token = v("CLOUDFLARE_AI_TOKEN");
  const cloudflare = (whisper, model = v("AI_MEAL_MODEL") || CLOUDFLARE_MODEL) => (accountId && token
    ? cloudflareProvider({ accountId, token, model, whisper: whisper || CLOUDFLARE_WHISPER, fetchImpl }) : null);
  if (which === "cloudflare") {
    const ai = cloudflare(v("AI_TRANSCRIBE_MODEL"));
    const better = v("AI_ADVANCED_MODEL") || CLOUDFLARE_ADVANCED;
    if (ai && better.toLowerCase() !== "off" && better !== ai.model) ai.advanced = cloudflare("", better);
    return ai;
  }
  if (which === "openai") {
    const baseUrl = v("AI_API_URL"), key = v("AI_API_KEY"), model = v("AI_MODEL");
    if (!/^https:\/\//i.test(baseUrl) || !key || !model) return null;
    const ai = openaiProvider({ baseUrl, key, model, transcribeModel: v("AI_TRANSCRIBE_MODEL"), fetchImpl });
    if (!ai.transcribe) { const cf = cloudflare(""); if (cf) ai.transcribe = cf.transcribe; }
    return ai;
  }
  return null;
}
