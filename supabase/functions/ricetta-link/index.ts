// Ricetta da un link (Nave 10/12), senza IA: legge la pagina e restituisce una bozza da controllare nell'app.
// POST { url } con l'accesso dell'utente (Authorization: Bearer …). Risponde { source, title, text?, draft?, author, image, hint? }.
//  - Blog e siti di ricette: dati strutturati schema.org/Recipe (quasi tutti li hanno, per Google).
//  - YouTube: descrizione del video con la YouTube Data API (segreto YOUTUBE_API_KEY, gratuito); senza chiave solo il titolo.
//  - TikTok e Instagram: gli strumenti ufficiali gratuiti (oEmbed) danno l'autore ma non la didascalia,
//    quindi l'app chiede di incollarla. Niente scraping delle pagine dei social.
// Solo utenti con l'accesso: la funzione non deve diventare un proxy aperto.
import { draftFromStructured, metaFromHtml, parseRecipeText, recipeFromHtml } from "../_shared/recipeText.js";

const URL_BASE = Deno.env.get("SUPABASE_URL")!;
const YT_KEY = Deno.env.get("YOUTUBE_API_KEY") || "";
const UA = "ViaAeVis-ricette/1.0 (+https://andreanave.github.io/via-ae-vis/)";
const MAX_BYTES = 3_000_000;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });

async function signedIn(req: Request): Promise<boolean> {
  const auth = req.headers.get("authorization") || "";
  const apikey = req.headers.get("apikey") || "";
  if (!auth.startsWith("Bearer ") || !apikey) return false;
  const res = await fetch(`${URL_BASE}/auth/v1/user`, { headers: { Authorization: auth, apikey } });
  return res.ok;
}

// Niente indirizzi interni: solo https, nomi pubblici, porta standard.
const PRIVATE = [/^10\./, /^127\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./, /^192\.168\./, /^0\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, /^::1?$/, /^::ffff:/i, /^f[cd]/i, /^fe80/i];
async function safeUrl(raw: string): Promise<URL | null> {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "https:" || u.port || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (!host.includes(".") || /^[\d.]+$/.test(host) || host.includes(":") || /\.(local|internal|localhost)$/.test(host)) return null;
  try {
    const ips = [...await Deno.resolveDns(host, "A").catch(() => []), ...await Deno.resolveDns(host, "AAAA").catch(() => [])];
    if (!ips.length || ips.some(ip => PRIVATE.some(re => re.test(ip)))) return null;
  } catch { return null; }
  return u;
}

async function getText(start: URL, accept = "text/html"): Promise<{ text: string; url: URL } | null> {
  let url = start;
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(url, { redirect: "manual", headers: { "User-Agent": UA, Accept: accept, "Accept-Language": "it-IT,it;q=0.9" }, signal: AbortSignal.timeout(8000) });
    if (res.status >= 300 && res.status < 400) {
      const next = await safeUrl(new URL(res.headers.get("location") || "", url).toString());
      await res.body?.cancel();
      if (!next) return null;
      url = next;
      continue;
    }
    if (!res.ok || !res.body) { await res.body?.cancel(); return null; }
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BYTES) { await reader.cancel(); break; }
      chunks.push(value);
    }
    const buf = new Uint8Array(size > MAX_BYTES ? MAX_BYTES : size);
    let off = 0;
    for (const c of chunks) { if (off + c.length > buf.length) break; buf.set(c, off); off += c.length; }
    return { text: new TextDecoder().decode(buf.subarray(0, off)), url };
  }
  return null;
}

const youtubeId = (u: URL) => {
  const h = u.hostname.replace(/^www\.|^m\./, "");
  if (h === "youtu.be") return u.pathname.slice(1).split("/")[0];
  if (h === "youtube.com") return u.searchParams.get("v") || u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{6,})/)?.[1] || "";
  return "";
};

async function oembed(endpoint: string, target: string) {
  const u = new URL(endpoint);
  u.searchParams.set("url", target);
  u.searchParams.set("format", "json");
  const res = await fetch(u, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(6000) }).catch(() => null);
  if (!res?.ok) return null;
  return await res.json().catch(() => null);
}

async function fromYouTube(u: URL, id: string) {
  if (YT_KEY && /^[\w-]{6,20}$/.test(id)) {
    const api = new URL("https://www.googleapis.com/youtube/v3/videos");
    api.searchParams.set("part", "snippet");
    api.searchParams.set("id", id);
    api.searchParams.set("key", YT_KEY);
    const res = await fetch(api, { signal: AbortSignal.timeout(6000) }).catch(() => null);
    const s = res?.ok ? (await res.json())?.items?.[0]?.snippet : null;
    if (s) {
      return { source: "youtube", title: s.title || "", author: s.channelTitle || "", image: s.thumbnails?.high?.url || "",
        text: s.description || "", draft: parseRecipeText(s.description || "", { title: s.title || "" }) };
    }
  }
  const o = await oembed("https://www.youtube.com/oembed", u.toString());
  return { source: "youtube", title: o?.title || "", author: o?.author_name || "", image: o?.thumbnail_url || "",
    hint: "Copia la descrizione del video (sotto il titolo, «altro») e incollala qui." };
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "Usa POST" }, 405);
  try {
    if (!(await signedIn(req))) return json({ error: "Serve l'accesso all'app" }, 401);
    const { url: raw } = await req.json().catch(() => ({}));
    const u = await safeUrl(String(raw || "").trim().slice(0, 2000));
    if (!u) return json({ error: "Link non valido: deve iniziare con https://" }, 400);
    const host = u.hostname.replace(/^www\.|^m\.|^vm\./, "");

    const yt = youtubeId(u);
    if (yt) return json(await fromYouTube(u, yt));

    if (host === "tiktok.com" || host.endsWith(".tiktok.com")) {
      const o = await oembed("https://www.tiktok.com/oembed", u.toString());
      return json({ source: "tiktok", title: o?.title || "", author: o?.author_name || "", image: o?.thumbnail_url || "",
        hint: "TikTok non fa leggere la didascalia alle app: aprila, tocca «Copia» e incollala qui." });
    }
    if (host === "instagram.com" || host === "instagr.am") {
      const o = await oembed("https://graph.facebook.com/v23.0/instagram_oembed", u.toString());
      return json({ source: "instagram", title: "", author: o?.author_name || "", image: "",
        hint: "Instagram non fa leggere la didascalia alle app: tocca la didascalia, copiala e incollala qui." });
    }
    if (/(^|\.)facebook\.com$|(^|\.)fb\.watch$/.test(host)) {
      return json({ source: "facebook", title: "", author: "", image: "", hint: "Copia il testo del post e incollalo qui." });
    }

    const page = await getText(u);
    if (!page) return json({ error: "Non riesco ad aprire la pagina" }, 502);
    const r = recipeFromHtml(page.text);
    if (r) return json({ source: "blog", title: r.title, author: r.author, image: r.image, draft: draftFromStructured(r) });
    const meta = metaFromHtml(page.text);
    return json({ source: "pagina", title: meta.title, author: "", image: meta.image, text: meta.description,
      draft: meta.description ? parseRecipeText(meta.description, { title: meta.title }) : null,
      hint: "La pagina non ha la ricetta in formato standard: copia ingredienti e passaggi e incollali qui." });
  } catch (e) {
    console.error("ricetta-link", (e as Error).name);
    return json({ error: "Errore temporaneo, riprova" }, 500);
  }
});
