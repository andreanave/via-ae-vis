// Letture con l'IA oltre ai pasti (Nave 13/12, estese il 22/12). POST con l'accesso di chi usa l'app:
//   { request_id, task, images?: [dataURL jpeg/png/webp], text?, audio?, subject?, today?, previous? }
//   label   = 1 foto della tabella nutrizionale
//   recipe  = fino a 4 screenshot, oppure il testo del post, oppure audio (WAV base64) di un video; text = didascalia
//   program = scheda di allenamento: fino a 4 immagini oppure testo (anche estratto da un PDF nel telefono)
//   diet    = dieta: fino a 4 immagini oppure testo, senza nome né dati di salute (li toglie l'app prima di inviare)
//   query   = domanda del coach con i nomi già sostituiti da sigle: torna una richiesta strutturata, i dati li cerca l'app
//   ask     = domanda dell'atleta sulle sue cose: torna cosa cercare, la risposta la prepara l'app
//   summary = settimana di un atleta senza nome: torna il riassunto. Serve il consenso di subject
// Risponde { [task]: risultato } (più used e limit), oppure { error, reason } con lo stato HTTP adatto.
//
// Interruttore, fornitore e chiavi: aiFromEnv in _shared/aiProviders.js, uguali per tutta l'IA. Chi può usarla e quante
// letture restano lo decide il database (ai_meal_begin). Al fornitore va solo il contenuto da leggere, mai chi lo manda.
// Nei log solo esiti e codici. Immagini, testi e audio non si salvano.
import { rpc } from "../_shared/rpc.ts";
import { checkImage } from "../_shared/mealAi.js";
import { QUERY_LIMITS, buildQueryMessages, validateQuery } from "../_shared/askQuery.js";
import { buildAskMessages, validateAsk } from "../_shared/askMe.js";
import { READ_LIMITS, buildReadMessages, buildSummaryMessages, checkWav, mockRead, validateLabel, validateProgram, validateRecipe, validateSummary } from "../_shared/readAi.js";
import { DIET_LIMITS, buildDietMessages, mockDiet, validateDiet } from "../_shared/dietAi.js";
import { aiFromEnv } from "../_shared/aiProviders.js";

const URL_BASE = Deno.env.get("SUPABASE_URL")!;
const TASKS = {
  label: { images: READ_LIMITS.labelImages, text: 0, maxTokens: 700, timeoutMs: 45000, validate: validateLabel },
  recipe: { images: READ_LIMITS.recipeImages, text: READ_LIMITS.recipeText, maxTokens: 2000, timeoutMs: 60000, validate: validateRecipe },
  // Una scheda di 4-5 sedute è una risposta lunga: più token e più tempo.
  program: { images: READ_LIMITS.programImages, text: READ_LIMITS.programText, maxTokens: 6000, timeoutMs: 125000, validate: validateProgram },
  // Una settimana intera di pasti è la risposta più lunga di tutte.
  diet: { images: DIET_LIMITS.images, text: DIET_LIMITS.text, maxTokens: 8000, timeoutMs: 130000, validate: validateDiet },
  query: { images: 0, text: QUERY_LIMITS.question, maxTokens: 500, timeoutMs: 30000, validate: null },
  ask: { images: 0, text: QUERY_LIMITS.question, maxTokens: 400, timeoutMs: 30000, validate: null },
  summary: { images: 0, text: READ_LIMITS.summary, maxTokens: 900, timeoutMs: 60000, validate: null },
};
type Task = keyof typeof TASKS;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });
const fail = (status: number, reason: string) => json({ error: true, reason }, status);

async function userId(req: Request): Promise<string | null> {
  const auth = req.headers.get("authorization") || "";
  const apikey = req.headers.get("apikey") || "";
  if (!auth.startsWith("Bearer ") || !apikey) return null;
  const res = await fetch(`${URL_BASE}/auth/v1/user`, { headers: { Authorization: auth, apikey } });
  if (!res.ok) { await res.body?.cancel(); return null; }
  const u = await res.json().catch(() => null);
  return typeof u?.id === "string" ? u.id : null;
}

const provider = () => aiFromEnv((k: string) => Deno.env.get(k), ({ task }: { task: string }) => (task === "diet" ? mockDiet() : mockRead(task)));

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail(405, "method");
  const ai = provider();
  if (!ai) return fail(503, "not_configured");
  const uid = await userId(req);
  if (!uid) return fail(401, "auth");
  if (Number(req.headers.get("content-length") || 0) > 9_000_000) return fail(413, "too_big");

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return fail(400, "bad_request"); }
  const task = (typeof body.task === "string" && Object.hasOwn(TASKS, body.task) ? body.task : "") as Task | "";
  const requestId = typeof body.request_id === "string" ? body.request_id.slice(0, 80) : "";
  if (!task || requestId.length < 8) return fail(400, "bad_request");
  const conf = TASKS[task];
  const images = (Array.isArray(body.images) ? body.images : []).filter(x => typeof x === "string").slice(0, conf.images) as string[];
  const text = typeof body.text === "string" ? body.text.trim().slice(0, conf.text) : "";
  const audio = task === "recipe" && typeof body.audio === "string" ? body.audio : "";
  if (!images.length && !audio && text.length < (task === "query" || task === "ask" ? 3 : 20)) return fail(400, "bad_request");
  const subject = typeof body.subject === "string" && /^[0-9a-f-]{36}$/i.test(body.subject) ? body.subject : null;
  const today = typeof body.today === "string" && /^20\d\d-\d\d-\d\d$/.test(body.today) ? body.today : new Date().toISOString().slice(0, 10);
  if (Number.isNaN(Date.parse(today))) return fail(400, "bad_request");
  let seconds = 0;
  if (audio) {
    if (!ai.transcribe) return fail(503, "not_configured");
    const c = checkWav(audio);
    if (!c.ok) return fail(c.reason === "too_big" ? 413 : 415, c.reason === "too_big" ? "too_long" : "bad_audio");
    seconds = c.seconds ?? 0;
  }
  for (const img of images) {
    const c = checkImage(img);
    if (!c.ok) return fail(c.reason === "too_big" ? 413 : 415, c.reason);
  }

  let slot: { ok: boolean; id?: string; reason?: string; used?: number; limit?: number };
  try { slot = await rpc("ai_meal_begin", { p_athlete: uid, p_kind: audio ? "video" : task === "ask" ? "query" : task, p_request: requestId, p_subject: subject }); }
  catch (e) { console.error("ai-read begin", (e as Error).message); return fail(500, "server"); }
  if (!slot?.ok) {
    const status = slot?.reason === "quota" || slot?.reason === "global_quota" ? 429 : slot?.reason === "duplicate" || slot?.reason === "busy" ? 409 : 403;
    return json({ error: true, reason: slot?.reason || "disabled", used: slot?.used ?? null, limit: slot?.limit ?? null }, status);
  }

  const started = Date.now();
  let status = "error", tokensIn = 0, tokensOut = 0, heard = 0;
  try {
    let transcript = "";
    if (audio) {
      transcript = (await ai.transcribe!({ wavBase64: audio, timeoutMs: 60000 })).text;
      heard = seconds;
      // Solo musica o quasi: inutile chiedere al modello di trovarci una ricetta.
      if (transcript.length < 20 && text.length < 20) { status = "unreadable"; return fail(422, "no_speech"); }
    }
    // La richiesta precedente ripassa dai controlli: dentro il prompt entrano solo i campi conosciuti.
    const before = task === "query" && body.previous ? validateQuery(body.previous, today) : null;
    const beforeAsk = task === "ask" && body.previous ? validateAsk(body.previous, today) : null;
    const messages = task === "ask" ? buildAskMessages({ question: text, today, previous: beforeAsk && !("error" in beforeAsk) ? beforeAsk : null })
      : task === "query" ? buildQueryMessages({ question: text, today, previous: before && !("error" in before) && before.action === "data" ? before : null })
      : task === "summary" ? buildSummaryMessages(text)
      : task === "diet" ? buildDietMessages({ images, text }) : buildReadMessages(task, { images, text, transcript });
    const out = await ai.complete({ messages, maxTokens: conf.maxTokens, timeoutMs: conf.timeoutMs, request: { task } });
    tokensIn = out.tokensIn ?? 0; tokensOut = out.tokensOut ?? 0;
    const read = (task === "query" ? validateQuery(out.text, today) : task === "ask" ? validateAsk(out.text, today) : task === "summary" ? validateSummary(out.text, text) : conf.validate!(out.text)) as Record<string, unknown>;
    if ("error" in read) {
      status = "invalid";
      console.error("ai-read invalid", task, read.error, out.finish ?? "-", String(out.text ?? "").length);
      // Risposta interrotta a metà: la dieta è troppo lunga per una lettura sola.
      return fail(502, task === "diet" && out.finish === "length" ? "too_much" : read.error === "implausible" ? "implausible" : "malformed");
    }
    status = read.readable === false ? "unreadable" : "ok";
    return json({ [task]: read, used: slot.used, limit: slot.limit, provider: ai.name, simulated: ai.name === "mock" });
  } catch (e) {
    const code = (e as { status?: number }).status;
    console.error("ai-read provider", task, code ?? (e as Error).name);
    status = "error";
    return fail(code === 429 ? 429 : 502, code === 429 ? "provider_quota" : "provider");
  } finally {
    await rpc("ai_meal_finish", { p_id: slot.id, p_status: status, p_provider: `${ai.name}:${ai.model}`.slice(0, 40), p_tokens_in: tokensIn, p_tokens_out: tokensOut, p_ms: Date.now() - started, p_audio_s: heard })
      .catch(e => console.error("ai-read finish", (e as Error).message));
  }
});
