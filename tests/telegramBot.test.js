// Le edge functions "telegram" e "avvisi" dall'inizio alla fine, con Telegram e database finti: cosa chiedono e cosa scrivono.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const handlers = {};
let db = {}, calls = [], sent = [], tgReply = {};
const COACH = 111, ATHLETE = 333, GROUP = -1001234567890;
const list = [{ id: "11111111-0000-0000-0000-000000000000", name: "Panca piana", film: "di lato", workout: "w1", day: "2026-12-23", pending: true },
  { id: "22222222-0000-0000-0000-000000000000", name: "Squat", film: "", workout: "w1", day: "2026-12-23", pending: true }];
const POST = "00000000-0000-4000-8000-000000000001";

beforeAll(async () => {
  const env = { SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "k", TELEGRAM_BOT_TOKEN: "T", TELEGRAM_WEBHOOK_SECRET: "s", APP_URL: "https://app.test/" };
  let current;
  vi.stubGlobal("Deno", { env: { get: k => env[k] }, serve: fn => { handlers[current] = fn; } });
  vi.stubGlobal("fetch", async (url, init) => {
    const body = JSON.parse(init?.body || "{}");
    const rpc = String(url).match(/rpc\/(\w+)$/)?.[1];
    if (rpc) { calls.push([rpc, body]); const v = db[rpc]; return new Response(JSON.stringify(typeof v === "function" ? v(body) : v ?? null)); }
    const method = String(url).split("/").at(-1);
    if (method === "getMe") return new Response(JSON.stringify({ ok: true, result: { username: "Prova_Bot" } }));
    sent.push([method, body]);
    return new Response(JSON.stringify(tgReply[method] || { ok: true, result: { message_id: 900 } }));
  });
  current = "telegram"; await import("../supabase/functions/telegram/index.ts");
  current = "avvisi"; await import("../supabase/functions/avvisi/index.ts");
});
beforeEach(() => { db = {}; calls = []; sent = []; tgReply = {}; vi.spyOn(console, "error").mockImplementation(() => {}); });

const hook = (update, secret = "s") => handlers.telegram(new Request("https://f.test/telegram", { method: "POST", headers: { "x-telegram-bot-api-secret-token": secret }, body: JSON.stringify(update) }));
const inGroup = (from, extra) => hook({ message: { message_id: 7, chat: { id: GROUP, type: "supergroup", title: "Pino e coach" }, from: { id: from }, ...extra } });
const inPrivate = text => hook({ message: { message_id: 7, chat: { id: ATHLETE, type: "private" }, from: { id: ATHLETE, username: "pino" }, text } });
const rpcOf = name => calls.filter(c => c[0] === name).map(c => c[1]);
const texts = () => sent.filter(s => s[0] === "sendMessage").map(s => s[1].text);

describe("webhook", () => {
  it("senza il segreto giusto non fa niente", async () => {
    expect((await hook({ message: {} }, "x")).status).toBe(401);
    expect(calls).toHaveLength(0);
  });
  it("il pulsante dell'app: Telegram manda /start@bot CODICE nel gruppo e il gruppo si collega", async () => {
    db = { telegram_group_link: "ok", telegram_group_entry: { studio: "Studio Prova", welcome: "" } };
    await inGroup(COACH, { text: "/start@Prova_Bot ABCD1234" });
    expect(rpcOf("telegram_group_link")[0]).toMatchObject({ code: "ABCD1234", chat: GROUP, from_user: COACH });
    expect(texts()[0]).toMatch(/Gruppo collegato a Studio Prova/);
  });
  it("comando per un altro bot: silenzio", async () => {
    await inGroup(COACH, { text: "/aiuto@Altro_Bot" });
    expect(sent).toHaveLength(0);
  });
  it("messaggio normale: entra nella chat dell'app senza risposte del bot", async () => {
    db = { telegram_group_message: "ok" };
    await inGroup(ATHLETE, { text: "Fatto!", reply_to_message: { message_id: 3 } });
    expect(rpcOf("telegram_group_message")[0]).toMatchObject({ txt: "Fatto!", reply_tg: 3 });
    expect(sent).toHaveLength(0);
  });
  it("una foto senza testo non esce dal gruppo", async () => {
    await inGroup(ATHLETE, { photo: [{}] });
    expect([calls, sent]).toEqual([[], []]);
  });
});

describe("video", () => {
  it("con l'esercizio nella didascalia lo segnala subito", async () => {
    db = { telegram_video_options: { state: "ok", list }, telegram_video_save: POST };
    await inGroup(ATHLETE, { video: {}, caption: "squat" });
    expect(rpcOf("telegram_video_save")[0]).toMatchObject({ ex: list[1].id, workout: "w1", tg: 7 });
    expect(sent.map(s => s[0])).toEqual(["setMessageReaction", "sendMessage"]);
    expect(texts()[0]).toMatch(/Squat<\/b>: segnalato/);
  });
  it("senza indizi lo segnala lo stesso e chiede con i pulsanti; la scelta aggiorna il messaggio", async () => {
    db = { telegram_video_options: { state: "ok", list }, telegram_video_save: POST, telegram_video_set: "Panca piana" };
    await inGroup(ATHLETE, { video_note: {} });
    expect(rpcOf("telegram_video_save")[0]).toMatchObject({ ex: null });
    const keyboard = sent.at(-1)[1].reply_markup.inline_keyboard;
    sent = [];
    await hook({ callback_query: { id: "q", from: { id: ATHLETE }, data: keyboard[0][0].callback_data, message: { message_id: 8, chat: { id: GROUP } } } });
    expect(rpcOf("telegram_video_set")[0]).toEqual({ post: POST, chat: GROUP, from_user: ATHLETE, ex8: "11111111" });
    expect(sent.map(s => s[0])).toEqual(["editMessageText", "answerCallbackQuery"]);
  });
  it("un estraneo che tocca i pulsanti non cambia niente", async () => {
    db = { telegram_video_options: { state: "sconosciuto" } };
    await hook({ callback_query: { id: "q", from: { id: 999 }, data: `v:${POST}:11111111`, message: { message_id: 8, chat: { id: GROUP } } } });
    expect(rpcOf("telegram_video_set")).toHaveLength(0);
    expect(sent).toEqual([["answerCallbackQuery", { callback_query_id: "q", text: "Collega prima il tuo Telegram nell'app." }]]);
  });
  it("chi non è collegato riceve la spiegazione una volta sola", async () => {
    db = { telegram_video_options: { state: "sconosciuto" } };
    await inGroup(777, { video: {} }); await inGroup(777, { video: {} });
    expect(texts()).toHaveLength(1);
  });
  it("il video del coach lascia una riga nell'app, senza domande", async () => {
    db = { telegram_video_options: { state: "coach" } };
    await inGroup(COACH, { video: {}, reply_to_message: { message_id: 3 } });
    expect(rpcOf("telegram_coach_video")[0]).toMatchObject({ reply_tg: 3 });
    expect(sent).toHaveLength(0);
  });
});

describe("in privato", () => {
  it("/start CODICE collega e firma con lo studio; /oggi risponde solo a chi è collegato", async () => {
    db = { telegram_link: "Pino", telegram_chat_studio: "Studio Prova", telegram_today: [] };
    await inPrivate("/start ABCD1234");
    expect(texts()[0]).toMatch(/Fatto, Pino<\/b>\nDa ora Studio Prova ti avvisa qui/);
    await inPrivate("/oggi");
    expect(texts()[1]).toMatch(/Collega Telegram/);
    db.telegram_today = [{ name: "Pino", unread: 2, appointments: [] }];
    await inPrivate("/oggi");
    expect(texts()[2]).toMatch(/2 messaggi da leggere/);
  });
  it("bot bloccato: il collegamento si chiude", async () => {
    await hook({ my_chat_member: { chat: { id: ATHLETE, type: "private" }, new_chat_member: { status: "kicked" } } });
    expect(rpcOf("telegram_unlink")).toEqual([{ chat: ATHLETE }]);
  });
});

describe("invio degli avvisi", () => {
  const run = () => handlers.avvisi(new Request("https://f.test/avvisi?azione=invia", { method: "POST", headers: { "x-avvisi": "a".repeat(64) } }));
  const base = { avvisi_token_ok: true, rest_push_due: [], supplement_push_due: [], telegram_outbox_due: [], telegram_group_due: [], notify_due: [] };
  it("personale in privato, avvisi del gruppo nel gruppo, chat copiata con la risposta agganciata", async () => {
    db = { ...base, telegram_outbox_due: [{ message_id: "m1", chat_id: GROUP, sender: "Rugge", body: "Bravo", kind: "chat", reply_msg: 5 }],
      telegram_group_due: [{ kind: "program", chat_id: GROUP, body: "", link: "/allenamento", exercises: null }],
      notify_due: [{ id: "n1", title: "Rugge", link: "/messaggi/1", chat_id: ATHLETE, kind: "message", studio: "S", subs: [] }, { id: "n2", title: "X", link: "/", chat_id: null, kind: "message", studio: null, subs: [] }] };
    expect((await run()).status).toBe(200);
    expect(sent.map(s => s[1].chat_id)).toEqual([GROUP, GROUP, ATHLETE]);
    expect(sent[0][1].reply_parameters.message_id).toBe(5);
    expect(rpcOf("telegram_outbox_done")).toEqual([{ msg: "m1", tg: 900 }]);
    expect(rpcOf("telegram_mark_sent")).toEqual([{ ids: ["n1", "n2"] }]);
  });
  it("chi ha bloccato il bot viene scollegato", async () => {
    db = { ...base, notify_due: [{ id: "n1", title: "Rugge", link: "/", chat_id: ATHLETE, kind: "message", studio: null, subs: [] }] };
    tgReply = { sendMessage: { ok: false, error_code: 403 } };
    await run();
    expect(rpcOf("telegram_unlink")).toEqual([{ chat: ATHLETE }]);
  });
});
