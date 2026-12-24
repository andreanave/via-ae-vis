// Avvisi fuori dall'app: notifiche push (iPhone, Android, computer; su Apple Watch arrivano dall'iPhone) e Telegram.
//  - ?azione=chiave: chiave pubblica VAPID per iscrivere il dispositivo.
//  - ?azione=invia: la chiama solo pg_cron, con il gettone del database nell'intestazione x-avvisi.
// Solo titolo e link: il testo degli avvisi resta nell'app (dati personali).
// Segreti: VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY (li crea la action functions.yml), TELEGRAM_BOT_TOKEN.
import { json, rpc } from "../_shared/rpc.ts";
import { sendPush } from "../_shared/webpush.js";
import { hashLink, latestPushes, pushMessage } from "../_shared/pushMessages.js";

const APP_URL = Deno.env.get("APP_URL") || "https://andreanave.github.io/via-ae-vis/";
const VAPID = {
  publicKey: Deno.env.get("VAPID_PUBLIC_KEY") || "",
  privateKey: Deno.env.get("VAPID_PRIVATE_KEY") || "",
  subject: APP_URL,
};
const TG = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type" };

type Sub = { endpoint: string; p256dh: string; auth: string };
const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function pushAll(subs: Sub[], message: Record<string, unknown>, ok: string[], gone: string[], ttl = 3600) {
  if (!VAPID.privateKey) return;
  await Promise.all(subs.map(async s => {
    try {
      const status = await sendPush(s, message, VAPID, { ttl });
      if (status === 404 || status === 410) gone.push(s.endpoint);
      else if (status >= 200 && status < 300) ok.push(s.endpoint);
      else console.error("push", status, new URL(s.endpoint).host);
    } catch (e) {
      console.error("push", (e as Error).message.slice(0, 120));
    }
  }));
}

// Nei gruppi coach-atleta legge anche il coach: testo neutro, i dettagli si aprono nell'app.
async function telegram(chat: number, title: string, link: string, group = false) {
  if (!TG) return;
  await fetch(`https://api.telegram.org/bot${TG}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chat,
      text: group ? "<b>Nuovo avviso nell'app</b>" : `<b>${escapeHtml(title)}</b>`,
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: [[{ text: "Apri nell'app", url: APP_URL + hashLink(link) }]] },
    }),
  }).catch(e => console.error("telegram", (e as Error).message.slice(0, 120)));
}

async function mirrorToGroup(m: { message_id: string; chat_id: number; sender: string; body: string; kind: string; reply_msg: number | null }) {
  if (!TG) return;
  const head = m.kind === "post" ? `<b>${escapeHtml(m.sender)}</b> · nuovo post` : `<b>${escapeHtml(m.sender)}</b>`;
  try {
    const res = await fetch(`https://api.telegram.org/bot${TG}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: m.chat_id,
        text: `${head}\n${escapeHtml(m.body).slice(0, 3900)}`,
        parse_mode: "HTML",
        ...(m.reply_msg ? { reply_parameters: { message_id: m.reply_msg, allow_sending_without_reply: true } } : {}),
      }),
    });
    const out = await res.json();
    if (out?.ok) await rpc("telegram_outbox_done", { msg: m.message_id, tg: out.result.message_id });
    else console.error("specchio", res.status, String(out?.description || "").slice(0, 80));
  } catch (e) {
    console.error("specchio", (e as Error).message.slice(0, 120));
  }
}

async function sendAll() {
  const ok: string[] = [];
  const gone: string[] = [];
  // Fine recupero: subito, scade dopo 5 minuti (non serve più).
  const timers = await rpc<{ title: string; body: string; url: string; tag: string; subs: Sub[] }[]>("rest_push_due", {});
  await Promise.all(timers.map(t => pushAll(t.subs, { title: t.title, body: t.body, url: hashLink(t.url), tag: t.tag }, ok, gone, 300)));

  // Integratori all'ora: valgono per mezz'ora.
  const supps = await rpc<{ title: string; body: string; url: string; tag: string; subs: Sub[] }[]>("supplement_push_due", {});
  await Promise.all(supps.map(t => pushAll(t.subs, { title: t.title, body: t.body, url: hashLink(t.url), tag: t.tag }, ok, gone, 1800)));

  // Chat dell'app copiata nel gruppo coach-atleta (solo il testo scritto, con il nome di chi scrive).
  const mirror = await rpc<{ message_id: string; chat_id: number; sender: string; body: string; kind: string; reply_msg: number | null }[]>("telegram_outbox_due", { lim: 30 });
  for (const m of mirror) await mirrorToGroup(m);

  const due = await rpc<{ id: string; title: string; link: string; chat_id: number | null; group_chat: boolean; subs: Sub[]; recipient: string; kind: string; unread: number; badge: number }[]>("notify_due", { lim: 50 });
  // Push: una notifica per conversazione, valida un giorno (un telefono spento la riceve quando si riaccende).
  await Promise.all(latestPushes(due).map(n => pushAll(n.subs, pushMessage(n), ok, gone, 86400)));
  await Promise.all(due.map(async n => {
    // Nel gruppo il messaggio arriva già per intero (specchio): niente avviso doppio.
    if (n.chat_id && !(n.group_chat && n.link.startsWith("/messaggi/"))) await telegram(n.chat_id, n.title, n.link, n.group_chat);
  }));
  if (due.length) await rpc("telegram_mark_sent", { ids: due.map(n => n.id) });
  if (ok.length || gone.length) await rpc("push_result", { ok, gone });
  return { timers: timers.length, supplements: supps.length, mirrored: mirror.length, notifications: due.length, gone: gone.length };
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const action = new URL(req.url).searchParams.get("azione");
  try {
    if (action === "chiave") {
      return new Response(JSON.stringify({ key: VAPID.publicKey || null }), { headers: { ...cors, "Content-Type": "application/json" } });
    }
    if (action === "invia") {
      const t = req.headers.get("x-avvisi") || "";
      if (!/^[0-9a-f]{64}$/.test(t) || !(await rpc<boolean>("avvisi_token_ok", { t }))) return json({ error: "Non autorizzato" }, 401);
      return json(await sendAll());
    }
    return json({ error: "Azione sconosciuta" }, 400);
  } catch (e) {
    console.error("avvisi", (e as Error).message.slice(0, 200));
    return json({ ok: false }, 500);
  }
});
