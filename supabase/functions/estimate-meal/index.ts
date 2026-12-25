// Stima di un pasto fuori piano (Nave 13/12). POST con l'accesso dell'atleta:
//   { request_id, text?, images?: [dataURL jpeg/png/webp], answers?: [{ question, answer }], items?: [...], model?: "light" }
// model "light" salta il modello avanzato: serve a confrontare i due sulla stessa foto (consuma meno, mai di più).
// Con answers e items (l'elenco della prima analisi) si ritoccano solo gli alimenti che le risposte cambiano, senza rimandare le foto.
// Risponde { estimate, used, limit, provider } oppure { error, reason } con lo stato HTTP adatto.
//
// Segreti (Supabase › Edge Functions › Secrets, mai nel browser né nella repository):
//   AI_MEAL_ENABLED        false (spenta) | mock (risposte simulate, per il collaudo) | true (Cloudflare)
//   Fornitore, chiavi e modello: vedi aiFromEnv in _shared/aiProviders.js (oggi Cloudflare).
//
// Privacy: al fornitore vanno solo il testo del pasto e le foto, mai nome, e-mail, id, peso o piano.
// Nei log niente testo, foto, risposte del modello o chiavi: solo esiti e codici. Le foto non si salvano.
// Permessi e limiti li decide il database (ai_meal_begin): il modello non tocca mai il database.
import { rows, rpc } from "../_shared/rpc.ts";
import { LIMITS, applyRefine, buildMessages, buildRefineMessages, checkImage, cleanItems, mockEstimate, validateEstimate } from "../_shared/mealAi.js";
import { aiFromEnv } from "../_shared/aiProviders.js";
import { estimateWith } from "../_shared/mealRun.js";
import { roomForAdvanced, useAdvanced } from "../_shared/aiQuota.js";

const URL_BASE = Deno.env.get("SUPABASE_URL")!;
const MAX_IMAGES = 3;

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

// Consumi di oggi (giorno UTC, come la quota di Cloudflare): solo conteggi, per capire se resta spazio per il modello avanzato.
const usedToday = () => rows(`ai_usage?select=provider,tokens_in,tokens_out&created_at=gte.${new Date().toISOString().slice(0, 10)}T00:00:00Z&limit=2000`).catch(() => null);

const provider = () => aiFromEnv((k: string) => Deno.env.get(k), mockEstimate);

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail(405, "method");
  const ai = provider();
  if (!ai) return fail(503, "not_configured");
  const uid = await userId(req);
  if (!uid) return fail(401, "auth");
  if (Number(req.headers.get("content-length") || 0) > 6_000_000) return fail(413, "too_big");

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return fail(400, "bad_request"); }
  const requestId = typeof body.request_id === "string" ? body.request_id.slice(0, 80) : "";
  const text = typeof body.text === "string" ? body.text.trim().slice(0, LIMITS.text) : "";
  const images = Array.isArray(body.images) ? body.images.slice(0, MAX_IMAGES).filter(x => typeof x === "string") as string[] : [];
  const answers = (Array.isArray(body.answers) ? body.answers : []).slice(0, LIMITS.clarifications)
    .map((a: { question?: unknown; answer?: unknown }) => ({ question: String(a?.question ?? "").slice(0, 120), answer: String(a?.answer ?? "").slice(0, 60) }))
    .filter(a => a.question && a.answer);
  const before = answers.length ? cleanItems(body.items) : null;
  if (before) images.length = 0;
  if (requestId.length < 8 || (!text && !images.length && !before)) return fail(400, "bad_request");
  for (const img of images) {
    const c = checkImage(img);
    if (!c.ok) return fail(c.reason === "too_big" ? 413 : 415, c.reason);
  }

  const kind = images.length ? "photo" : "text";
  let slot: { ok: boolean; id?: string; reason?: string; used?: number; limit?: number };
  try { slot = await rpc("ai_meal_begin", { p_athlete: uid, p_kind: kind, p_request: requestId }); }
  catch (e) { console.error("estimate-meal begin", (e as Error).message); return fail(500, "server"); }
  if (!slot?.ok) {
    const status = slot?.reason === "quota" || slot?.reason === "global_quota" ? 429 : slot?.reason === "duplicate" || slot?.reason === "busy" ? 409 : 403;
    return json({ error: true, reason: slot?.reason || "disabled", used: slot?.used ?? null, limit: slot?.limit ?? null }, status);
  }

  const started = Date.now();
  let status = "error", tokensIn = 0, tokensOut = 0, model = ai.model;
  try {
    // Foto e quota ancora ampia: modello avanzato, con il leggero di riserva. Il ritocco dopo le risposte resta al leggero.
    const better = !before && body.model !== "light" && ai.advanced && useAdvanced({ photos: images.length }) && roomForAdvanced(await usedToday()) ? ai.advanced : null;
    const run = await estimateWith({ light: ai, advanced: better,
      messages: before ? buildRefineMessages({ text, items: before, answers }) : buildMessages({ text, images, answers }),
      request: { text, images, answers },
      // Risposte simulate: il collaudo rifà l'elenco intero, quello vero corregge l'elenco di prima.
      read: (raw: string) => (before && ai.name !== "mock" ? applyRefine(before, raw) : validateEstimate(raw, { photos: images.length, text, answers })) });
    if (run.fallback) console.error("estimate-meal advanced", run.fallback);
    const { out, estimate } = run;
    model = run.model; tokensIn = run.tokensIn; tokensOut = run.tokensOut;
    if ("error" in estimate) {
      status = "invalid";
      // Solo codici: perché la risposta non va (troncata o no) e quanto era lunga, mai il testo.
      console.error("estimate-meal invalid", estimate.error, out.finish ?? "-", String(out.text ?? "").length);
      return fail(502, "malformed");
    }
    status = estimate.readable ? "ok" : "unreadable";
    return json({ estimate, used: slot.used, limit: slot.limit, provider: ai.name, simulated: ai.name === "mock" });
  } catch (e) {
    const code = (e as { status?: number }).status;
    console.error("estimate-meal provider", code ?? (e as Error).name);
    status = "error";
    return fail(code === 429 ? 429 : 502, code === 429 ? "provider_quota" : "provider");
  } finally {
    await rpc("ai_meal_finish", { p_id: slot.id, p_status: status, p_provider: `${ai.name}:${model}`.slice(0, 40), p_tokens_in: tokensIn, p_tokens_out: tokensOut, p_ms: Date.now() - started })
      .catch(e => console.error("estimate-meal finish", (e as Error).message));
  }
});
