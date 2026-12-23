// Bot Telegram dell'app: riceve i messaggi (webhook di Telegram, con intestazione segreta).
//  - In privato: /start CODICE collega la persona, poi /oggi, /avvisi, /aiuto, /stop.
//  - Nel gruppo coach-atleta: il coach collega il gruppo dal pulsante dell'app (o con /collega CODICE); i messaggi entrano
//    nella chat dell'app; i video dell'atleta diventano un post per il coach (il file resta su Telegram); /video, /appuntamento.
//  - Gli avvisi li inoltra la function "avvisi" (push e Telegram insieme).
//  - ?azione=info: nome del bot, per i pulsanti dell'app.
// I testi stanno in _shared/telegramText.js. Segreti (li imposta functions.yml): TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET.
import { json, rpc } from "../_shared/rpc.ts";
import { say, tg, TG_TOKEN } from "../_shared/tg.ts";
import {
  appLink, changeKeyboard, exerciseKeyboard, groupHelpText, groupLinkedText, guessExercise, helpText, isVideo, linkedText,
  parseChoice, pendingVideosText, savedVideoText, todayText,
} from "../_shared/telegramText.js";

const SECRET = Deno.env.get("TELEGRAM_WEBHOOK_SECRET") || "";
const APP_URL = Deno.env.get("APP_URL") || "https://andreanave.github.io/via-ae-vis/";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type" };

type Option = { id: string; name: string; film: string; workout: string; day: string; pending: boolean };
type Options = { state: string; list?: Option[] };
const open = (text: string, link: string) => ({ inline_keyboard: [[{ text, url: appLink(APP_URL, link) }]] });
const replyTo = (msg: any) => ({ reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true } });

// Chi non è pronto (Telegram non collegato, consenso non dato) riceve la spiegazione una volta sola, non a ogni messaggio.
const warned = new Set<string>();
async function explain(msg: any, state: string) {
  const key = `${msg.chat.id}:${msg.from?.id}:${state}`;
  if (warned.has(key)) return;
  const text = state === "sconosciuto" ? "Non so ancora chi sei nell'app: collega il tuo Telegram e quello che mandi qui arriverà anche lì."
    : state === "consenso" ? "Il gruppo è pronto, manca il permesso dell'atleta: nell'app, in Collegamenti, tocca «Copia la chat nel gruppo»." : "";
  if (!text) return;
  warned.add(key);
  await say(msg.chat.id, { text, reply_markup: open("Apri Collegamenti", "/collegamenti") }, replyTo(msg));
}

async function groupVideo(msg: any) {
  const chat = msg.chat.id, from = msg.from?.id, caption = String(msg.caption || "").trim();
  const opt = await rpc<Options>("telegram_video_options", { chat, from_user: from });
  if (opt.state === "coach") {
    await rpc("telegram_coach_video", { chat, from_user: from, tg: msg.message_id, caption, reply_tg: msg.reply_to_message?.message_id ?? null });
    return;
  }
  if (opt.state !== "ok") return await explain(msg, opt.state);
  const list = opt.list || [];
  const ex = guessExercise(caption, list) as Option | null;
  const post = await rpc<string | null>("telegram_video_save", {
    chat, from_user: from, tg: msg.message_id, caption, ex: ex?.id ?? null, workout: ex?.workout ?? null,
  });
  if (!post) return;
  await tg("setMessageReaction", { chat_id: chat, message_id: msg.message_id, reaction: [{ type: "emoji", emoji: "👀" }] });
  if (ex) await say(chat, { text: savedVideoText(ex.name), reply_markup: changeKeyboard(post) }, { ...replyTo(msg), disable_notification: true });
  else if (list.length) await say(chat, { text: "🎥 <b>Di quale esercizio è?</b>", reply_markup: exerciseKeyboard(post, list) }, { ...replyTo(msg), disable_notification: true });
  else await say(chat, { text: savedVideoText("") }, { ...replyTo(msg), disable_notification: true });
}

// Messaggio scritto nel gruppo da coach o atleta: entra nella chat dell'app (le risposte restano risposte).
async function groupToApp(msg: any, text: string) {
  if (msg.from?.is_bot || text.startsWith("/")) return;
  if (isVideo(msg)) return await groupVideo(msg);
  const body = text || String(msg.caption || "").trim();
  if (!body) return;
  const r = await rpc<string>("telegram_group_message", {
    chat: msg.chat.id, from_user: msg.from?.id, txt: body, tg: msg.message_id, reply_tg: msg.reply_to_message?.message_id ?? null,
  });
  if (r === "sconosciuto") await explain(msg, r);
}

async function linkGroup(msg: any, code: string) {
  const chat = msg.chat.id;
  const r = await rpc<string>("telegram_group_link", { code, chat, chat_title: msg.chat.title || "", from_user: msg.from?.id });
  if (r === "ok") {
    const entry = await rpc<{ studio?: string; welcome?: string } | null>("telegram_group_entry", { chat, msg: msg.message_id });
    await say(chat, { text: groupLinkedText(entry || {}), reply_markup: open("Apri Collegamenti", "/collegamenti") });
    return;
  }
  await say(chat, {
    text: r === "troppi" ? "Troppi tentativi: riprova tra mezz'ora con un codice nuovo."
      : r === "coach" ? "Il gruppo lo collega solo il coach dell'atleta, dopo aver collegato il proprio Telegram all'app."
      : "Codice non valido o scaduto: creane uno nuovo dall'app, in Collegamenti.",
  });
}

const CLOSED = "Questo gruppo non è ancora collegato e confermato nell'app.";
async function onGroup(msg: any) {
  const chat = msg.chat.id;
  if (msg.migrate_to_chat_id) {
    await rpc("telegram_group_migrate", { old_chat: chat, new_chat: msg.migrate_to_chat_id });
    return;
  }
  const text = String(msg.text || "").trim();
  // "/start CODICE" lo manda Telegram da solo quando il coach aggiunge il bot dal pulsante dell'app.
  const cmd = text.match(/^\/(start|collega|scollega|video|appuntamento|aiuto|help)(?:@(\w+))?(?:\s+([A-Za-z0-9]{6,12}))?$/i);
  if (!cmd) return await groupToApp(msg, text);
  // Comando rivolto a un altro bot dello stesso gruppo.
  if (cmd[2] && cmd[2].toLowerCase() !== (await getBotName() || "").toLowerCase()) return;
  const name = cmd[1].toLowerCase(), from = msg.from?.id;
  if (name === "collega" || (name === "start" && cmd[3])) {
    if (cmd[3]) return await linkGroup(msg, cmd[3]);
    await say(chat, { text: "Il gruppo si collega dall'app: Collegamenti, poi «Collega» accanto all'atleta.", reply_markup: open("Apri Collegamenti", "/collegamenti") });
  } else if (name === "scollega") {
    if (await rpc<boolean>("telegram_group_is_coach", { chat, from_user: from })) {
      await rpc("telegram_group_unlink", { chat });
      await say(chat, { text: "Gruppo scollegato: qui non scrivo più." });
    }
  } else if (name === "video") {
    const r = await rpc<{ state: string; list?: any[] }>("telegram_group_videos", { chat, from_user: from });
    if (r.state === "sconosciuto") return await explain(msg, r.state);
    await say(chat, { text: r.state === "ok" ? pendingVideosText(r.list || []) : CLOSED });
  } else if (name === "appuntamento") {
    const r = await rpc<{ state: string; when?: string | null }>("telegram_group_next", { chat, from_user: from });
    if (r.state === "sconosciuto") return await explain(msg, r.state);
    await say(chat, { text: r.state !== "ok" ? CLOSED : r.when ? `📅 Prossimo appuntamento: <b>${r.when}</b>` : "📅 Nessun appuntamento in programma." });
  } else if (name === "aiuto" || name === "help") {
    await say(chat, { text: groupHelpText() });
  }
}

// Pulsanti sotto un video: scelta o correzione dell'esercizio.
async function onChoice(q: any) {
  const pick = parseChoice(q.data);
  const msg = q.message;
  let toast = "";
  if (pick && msg?.chat?.id) {
    const chat = msg.chat.id, from = q.from?.id;
    const edit = (text: string, reply_markup?: unknown) => tg("editMessageText", { chat_id: chat, message_id: msg.message_id, text, parse_mode: "HTML", reply_markup });
    const opt = await rpc<Options>("telegram_video_options", { chat, from_user: from });
    if (opt.state !== "ok" && opt.state !== "coach") toast = "Collega prima il tuo Telegram nell'app.";
    else if (pick.none) await edit(savedVideoText(""));
    else if (pick.pick === "list") {
      if (opt.state === "coach") toast = "L'esercizio lo sceglie l'atleta.";
      else await edit("🎥 <b>Di quale esercizio è?</b>", exerciseKeyboard(pick.post, opt.list || []));
    } else {
      const name = await rpc<string | null>("telegram_video_set", { post: pick.post, chat, from_user: from, ex8: pick.pick });
      if (name) await edit(savedVideoText(name), changeKeyboard(pick.post!));
      else toast = "Non trovo più questo video nell'app.";
    }
  }
  await tg("answerCallbackQuery", { callback_query_id: q.id, ...(toast ? { text: toast } : {}) });
}

async function onPrivate(msg: any) {
  const chat = msg.chat.id;
  const text = String(msg.text || "").trim();
  const start = text.match(/^\/start(?:\s+([A-Za-z0-9]{6,12}))?$/);
  const studio = () => rpc<string | null>("telegram_chat_studio", { chat });
  if (start?.[1]) {
    const name = await rpc<string | null>("telegram_link", { code: start[1], chat, uname: msg.from?.username || "" });
    if (name) await say(chat, { text: linkedText(name, await studio()), reply_markup: open("Apri l'app", "/") });
    else await say(chat, { text: "Codice non valido o scaduto. Nell'app, in Collegamenti, tocca di nuovo «Collega Telegram».", reply_markup: open("Apri Collegamenti", "/collegamenti") });
    return;
  }
  if (/^\/stop\b/.test(text)) {
    const n = await rpc<number>("telegram_unlink", { chat });
    await say(chat, { text: n ? "Scollegato: qui non ricevi più avvisi. Puoi ricollegarti quando vuoi dall'app." : "Questa chat non era collegata." });
    return;
  }
  const rows = await rpc<any[]>("telegram_today", { chat });
  if (!rows.length) {
    await say(chat, { text: "Ciao! Per ricevere qui gli avvisi apri l'app, vai in Collegamenti e tocca «Collega Telegram».", reply_markup: open("Apri Collegamenti", "/collegamenti") });
  } else if (/^\/oggi\b/.test(text)) {
    await say(chat, { text: todayText(rows), reply_markup: open("Apri l'app", "/") });
  } else if (/^\/avvisi\b/.test(text)) {
    await say(chat, { text: "Quali avvisi ricevere, e in quali ore, si sceglie nell'app: vale per il telefono e per Telegram.", reply_markup: open("Scegli gli avvisi", "/notifiche/impostazioni") });
  } else if (/^\/(start|aiuto|help)\b/.test(text)) {
    await say(chat, { text: helpText(await studio()), reply_markup: open("Apri l'app", "/") });
  } else {
    await say(chat, { text: "Qui mando solo avvisi: quello che scrivi non arriva a nessuno. Per parlare con l'altra persona usa la chat dell'app.\n\n/aiuto per vedere cosa posso fare.", reply_markup: open("Apri la chat", "/messaggi") });
  }
}

async function onUpdate(update: any) {
  if (update.callback_query) return await onChoice(update.callback_query);
  // Bot tolto dal gruppo o bloccato in privato: il collegamento si chiude.
  const member = update.my_chat_member;
  if (member && ["left", "kicked"].includes(member.new_chat_member?.status)) {
    if (member.chat.type === "private") await rpc("telegram_unlink", { chat: member.chat.id });
    else await rpc("telegram_group_unlink", { chat: member.chat.id });
    return;
  }
  const msg = update.message;
  if (!msg?.chat?.id) return;
  if (msg.chat.type === "group" || msg.chat.type === "supergroup") return await onGroup(msg);
  if (msg.chat.type === "private") return await onPrivate(msg);
}

let botName: string | null = null;
async function getBotName() {
  if (!botName) botName = (await tg("getMe", {})).result?.username || null;
  return botName;
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const action = new URL(req.url).searchParams.get("azione");
  const out = (body: unknown) => new Response(JSON.stringify(body), { headers: { ...cors, "Content-Type": "application/json" } });
  if (!TG_TOKEN) return out({ configured: false });
  try {
    if (action === "info") return out({ configured: true, bot: await getBotName() });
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
