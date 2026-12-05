// Bot Telegram dell'app.
//  - POST dal webhook di Telegram (intestazione segreta): /start CODICE abbina la chat, /stop la scollega.
//    Nei gruppi coach-atleta: /collega CODICE (solo dal coach), /scollega; gli altri messaggi entrano nella chat dell'app.
//  - Gli avvisi li inoltra la function "avvisi" (push e Telegram insieme).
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


// Messaggio scritto nel gruppo da coach o atleta: entra nella chat dell'app (le risposte restano risposte).
// Solo testo (o didascalia); i video restano su Telegram. Chi non ha collegato il proprio Telegram riceve un avviso una volta.
const warned = new Set<string>();
async function groupToApp(msg: any, text: string) {
  if (msg.from?.is_bot || text.startsWith("/")) return;
  const body = text || String(msg.caption || "").trim();
  if (!body) return;
  const r = await rpc<string>("telegram_group_message", {
    chat: msg.chat.id, from_user: msg.from?.id, txt: body, tg: msg.message_id, reply_tg: msg.reply_to_message?.message_id ?? null,
  });
  const key = `${msg.chat.id}:${msg.from?.id}`;
  if (r === "sconosciuto" && !warned.has(key)) {
    warned.add(key);
    await tg("sendMessage", {
      chat_id: msg.chat.id, reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true },
      text: "Questo messaggio non arriva nell'app: collega prima il tuo Telegram in Collegamenti > Collega Telegram.",
    });
  }
}

// Gruppi coach-atleta: /collega CODICE (dal coach), /scollega, bot tolto, gruppo diventato supergruppo.
async function onGroup(msg: any) {
  const chat = msg.chat.id;
  if (msg.migrate_to_chat_id) {
    await rpc("telegram_group_migrate", { old_chat: chat, new_chat: msg.migrate_to_chat_id });
    return;
  }
  const text = String(msg.text || "").trim();
  const cmd = text.match(/^\/(collega|scollega)(?:@\w+)?(?:\s+([A-Za-z0-9]{6,12}))?$/i);
  if (!cmd) return await groupToApp(msg, text);
  const from = msg.from?.id;
  if (cmd[1].toLowerCase() === "collega") {
    if (!cmd[2]) {
      await tg("sendMessage", { chat_id: chat, text: "Scrivi /collega seguito dal codice che trovi nell'app, in Collegamenti > Gruppi Telegram degli atleti." });
      return;
    }
    const r = await rpc<string>("telegram_group_link", { code: cmd[2], chat, chat_title: msg.chat.title || "", from_user: from });
    const text = r === "ok"
      ? "Gruppo collegato. Il coach deve confermarlo nell'app (Collegamenti): da lì in poi i messaggi della chat dell'app arrivano qui e quelli scritti qui arrivano nell'app. Il bot deve essere amministratore del gruppo per leggerli. Si scollega con /scollega."
      : r === "troppi"
        ? "Troppi tentativi: riprova tra mezz'ora con un codice nuovo."
        : r === "coach"
        ? "Solo il coach dell'atleta può collegare il gruppo, dopo aver collegato il proprio Telegram all'app (Collegamenti > Collega Telegram)."
        : "Codice non valido o scaduto: creane uno nuovo dall'app.";
    await tg("sendMessage", { chat_id: chat, text });
    return;
  }
  if (await rpc<boolean>("telegram_group_is_coach", { chat, from_user: from })) {
    await rpc("telegram_group_unlink", { chat });
    await tg("sendMessage", { chat_id: chat, text: "Gruppo scollegato: il bot non scriverà più qui." });
  }
}

async function onUpdate(update: any) {
  // Bot tolto dal gruppo: il collegamento con l'atleta si chiude.
  const member = update.my_chat_member;
  if (member && ["left", "kicked"].includes(member.new_chat_member?.status)) {
    await rpc("telegram_group_unlink", { chat: member.chat.id });
    return;
  }
  const msg = update.message;
  if (!msg?.chat?.id) return;
  if (msg.chat.type === "group" || msg.chat.type === "supergroup") return await onGroup(msg);
  if (msg.chat.type !== "private") return;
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
