// Avvisi fuori dall'app: notifiche push (iPhone, Android, computer; su Apple Watch arrivano dall'iPhone) e Telegram.
//  - ?azione=chiave: chiave pubblica VAPID per iscrivere il dispositivo.
//  - ?azione=invia: la chiama solo pg_cron, con il gettone del database nell'intestazione x-avvisi.
// Solo titolo e link: il testo degli avvisi resta nell'app (dati personali).
// Segreti: VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY (li crea la action functions.yml), TELEGRAM_BOT_TOKEN.
import { json, rpc } from "../_shared/rpc.ts";
import { sendPush } from "../_shared/webpush.js";
import { say } from "../_shared/tg.ts";
import { groupNotice, mirrorText, privateNotice } from "../_shared/telegramText.js";
import { hashLink, latestPushes, pushMessage } from "../_shared/pushMessages.js";

const APP_URL = Deno.env.get("APP_URL") || "https://andreanave.github.io/via-ae-vis/";
const VAPID = {
  publicKey: Deno.env.get("VAPID_PUBLIC_KEY") || "",
  privateKey: Deno.env.get("VAPID_PRIVATE_KEY") || "",
  subject: APP_URL,
};
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type" };

type Sub = { endpoint: string; p256dh: string; auth: string };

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

// Avviso personale in chat privata: titolo, firma dello studio e pulsante che apre l'app nel punto giusto.
async function telegram(n: { chat_id: number; title: string; link: string; kind: string; studio: string | null }) {
  const r = await say(n.chat_id, privateNotice(n, APP_URL));
  // La persona ha bloccato il bot: il collegamento si chiude, così l'app lo mostra spento e non si riprova.
  if (r.error_code === 403) await rpc("telegram_unlink", { chat: n.chat_id });
}

async function mirrorToGroup(m: { message_id: string; chat_id: number; sender: string; body: string; kind: string; reply_msg: number | null }) {
  const r = await say(m.chat_id, { text: mirrorText(m) }, m.reply_msg ? { reply_parameters: { message_id: m.reply_msg, allow_sending_without_reply: true } } : {});
  if (r.ok) await rpc("telegram_outbox_done", { msg: m.message_id, tg: r.result.message_id });
}

// Scheda nuova, appuntamenti e video da mandare: nel gruppo, se il coach li ha lasciati accesi.
async function groupNotices() {
  const due = await rpc<{ kind: string; chat_id: number; body: string; link: string; exercises: { name: string; film: string }[] | null }[]>("telegram_group_due", {});
  for (const n of due) {
    const message = groupNotice(n, APP_URL);
    if (message) await say(n.chat_id, message);
  }
  return due.length;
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

  const groups = await groupNotices();

  const due = await rpc<{ id: string; title: string; link: string; chat_id: number | null; group_chat: boolean; subs: Sub[]; recipient: string; kind: string; unread: number; badge: number; studio: string | null }[]>("notify_due", { lim: 50 });
  // Push: una notifica per conversazione, valida un giorno (un telefono spento la riceve quando si riaccende).
  await Promise.all(latestPushes(due).map(n => pushAll(n.subs, pushMessage(n), ok, gone, 86400)));
  await Promise.all(due.map(async n => {
    if (n.chat_id) await telegram(n as typeof n & { chat_id: number });
  }));
  if (due.length) await rpc("telegram_mark_sent", { ids: due.map(n => n.id) });
  if (ok.length || gone.length) await rpc("push_result", { ok, gone });
  return { timers: timers.length, supplements: supps.length, mirrored: mirror.length, groups, notifications: due.length, gone: gone.length };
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
