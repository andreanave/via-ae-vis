// Bot Telegram dell'app.
//  - POST dal webhook di Telegram (intestazione segreta): /start CODICE abbina la chat, /stop la scollega.
//  - ?azione=invia (pg_cron ogni minuto): inoltra gli avvisi arrivati. Solo titolo e link, mai il testo.
//  - ?azione=info: nome del bot, per il pulsante "Apri Telegram" nell'app.
// Segreti (li imposta la GitHub Action functions.yml): TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET.
import { json, rpc } from "../_shared/rpc.ts";

const TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
const SECRET = Deno.env.get("TELEGRAM_WEBHOOK_SECRET") || "";
const APP_URL = Deno.env.get("APP_URL") || "https://andreanave.github.io/via-ae-vis/";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type" };

async function tg(method: string, body: Record<string, unknown>) {
  const res = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  return await res.json();
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const appLink = (link: string) => `${APP_URL}#${link.startsWith("/") ? link : "/" + link}`;

async function onUpdate(update: any) {
  const msg = update.message;
  if (!msg?.chat?.id || msg.chat.type !== "private") return;
  const chat = msg.chat.id;
  const text = String(msg.text || "").trim();
  const start = text.match(/^\/start(?:\s+([A-Za-z0-9]{6,12}))?$/);
  if (start?.[1]) {
    const name = await rpc<string | null>("telegram_link", { code: start[1], chat, uname: msg.from?.username || "" });
    await tg("sendMessage", {
      chat_id: chat,
      text: name
        ? `Fatto, ${name}: da ora qui ricevi gli avvisi dell'app (messaggi, appuntamenti, check-in).\nPer smettere scrivi /stop.`
        : "Codice non valido o scaduto. Apri l'app, vai in Collegamenti e tocca di nuovo «Collega Telegram».",
    });
    return;
  }
  if (text === "/stop") {
    const n = await rpc<number>("telegram_unlink", { chat });
    await tg("sendMessage", { chat_id: chat, text: n ? "Scollegato: non riceverai più avvisi qui." : "Questa chat non era collegata." });
    return;
  }
  await tg("sendMessage", {
    chat_id: chat,
    text: text.startsWith("/start")
      ? "Ciao! Per ricevere qui gli avvisi apri l'app, vai in Collegamenti e tocca «Collega Telegram»."
      : "Questo bot manda solo gli avvisi. Per scrivere al coach usa la chat dell'app.",
    reply_markup: { inline_keyboard: [[{ text: "Apri l'app", url: APP_URL }]] },
  });
}

async function sendDue() {
  const due = await rpc<{ id: string; chat_id: number; title: string; link: string }[]>("telegram_due", { lim: 50 });
  const sent: string[] = [];
  for (const n of due) {
    const r = await tg("sendMessage", {
      chat_id: n.chat_id,
      text: `<b>${escapeHtml(n.title)}</b>`,
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: [[{ text: "Apri nell'app", url: appLink(n.link) }]] },
    });
    // Chat bloccata o cancellata: si segna comunque, per non riprovare all'infinito.
    if (r.ok || r.error_code === 403 || r.error_code === 400) sent.push(n.id);
  }
  if (sent.length) await rpc("telegram_mark_sent", { ids: sent });
  return sent.length;
}

let botName: string | null = null;

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const action = new URL(req.url).searchParams.get("azione");
  if (!TOKEN) return new Response(JSON.stringify({ configured: false }), { status: 200, headers: { ...cors, "Content-Type": "application/json" } });
  try {
    if (action === "info") {
      if (!botName) botName = (await tg("getMe", {})).result?.username || null;
      return new Response(JSON.stringify({ configured: true, bot: botName }), { headers: { ...cors, "Content-Type": "application/json" } });
    }
    if (action === "invia") return json({ sent: await sendDue() });
    if (req.method === "POST") {
      if (!SECRET || req.headers.get("x-telegram-bot-api-secret-token") !== SECRET) return json({ error: "Non autorizzato" }, 401);
      await onUpdate(await req.json());
      return json({ ok: true });
    }
    return json({ error: "Azione sconosciuta" }, 400);
  } catch (e) {
    console.error("telegram", (e as Error).message.slice(0, 200));
    // Al webhook si risponde 200 lo stesso, così Telegram non ripete l'aggiornamento all'infinito.
    return json({ ok: false }, action ? 500 : 200);
  }
});
