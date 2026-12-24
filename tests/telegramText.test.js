// Testi, pulsanti e riconoscimento degli esercizi del bot Telegram.
import { describe, expect, it } from "vitest";
import {
  exerciseKeyboard, groupLinkedText, groupNotice, guessExercise, isVideo, mirrorText, parseChoice, pendingVideosText, privateNotice, todayText,
} from "../supabase/functions/_shared/telegramText.js";

const BASE = "https://app.test/";
const list = [
  { id: "11111111-0000-0000-0000-000000000000", name: "Panca piana con bilanciere", pending: true },
  { id: "22222222-0000-0000-0000-000000000000", name: "Panca inclinata con manubri", pending: false },
  { id: "33333333-0000-0000-0000-000000000000", name: "Stacco rumeno", pending: true },
];

describe("avvisi in privato", () => {
  it("titolo, firma dello studio e pulsante nel punto giusto; i caratteri HTML non rompono il messaggio", () => {
    const n = privateNotice({ kind: "message", title: "Rossi <b> & C", link: "/messaggi/1?m=2", studio: "Vis Æ Vis" }, BASE);
    expect(n.text).toBe("💬 <b>Rossi &lt;b&gt; &amp; C</b>\nTi ha scritto in chat.\n\n<i>Vis Æ Vis</i>");
    expect(n.reply_markup.inline_keyboard[0][0]).toEqual({ text: "Apri la chat", url: "https://app.test/#/messaggi/1?m=2" });
  });
  it("post e comunicati dicono già cosa sono; un tipo sconosciuto passa lo stesso", () => {
    expect(privateNotice({ kind: "message", title: "Rossi · nuovo post" }, BASE).text).not.toMatch(/scritto/);
    expect(privateNotice({ kind: "boh", title: "X" }, BASE).text).toBe("🔔 <b>X</b>");
  });
  it("oggi: solo quello che c'è, singolari e plurali", () => {
    expect(todayText([{ name: "Pino", coach: false, unread: 1, videos: 2, report: 0, appointments: [{ when: "18:00", title: "Call" }] }]))
      .toBe("<b>Pino, la tua giornata</b>\n📅 18:00 Call\n💬 1 messaggio da leggere\n🎥 2 video da mandare");
    expect(todayText([{ name: "Rugge", coach: true, unread: 0, videos: 0, weeklies: 0, appointments: [] }])).toMatch(/Niente in sospeso/);
  });
});

describe("gruppo", () => {
  it("avvisi: scheda, appuntamenti, video mancanti", () => {
    expect(groupNotice({ kind: "reminder", body: "24/12 alle 18:00" }, BASE).text).toBe("📅 Promemoria: appuntamento il <b>24/12 alle 18:00</b>");
    expect(groupNotice({ kind: "cancelled", body: "" }, BASE).text).toBe("📅 Appuntamento annullato");
    expect(groupNotice({ kind: "video", exercises: [{ name: "Squat", film: "di lato" }] }, BASE).text).toMatch(/Manca un video<\/b>\n• <b>Squat<\/b>: di lato/);
    expect(groupNotice({ kind: "video", exercises: null }, BASE)).toBeNull();
    expect(groupNotice({ kind: "altro" }, BASE)).toBeNull();
  });
  it("chat copiata: il taglio non spezza i caratteri protetti", () => {
    const t = mirrorText({ sender: "A", kind: "chat", body: "&".repeat(5000) });
    expect(t.endsWith("&amp;")).toBe(true);
  });
  it("saluto del coach dentro il messaggio di collegamento, senza righe vuote doppie", () => {
    expect(groupLinkedText({ studio: "S", welcome: "Ciao!" })).toMatch(/^<b>Gruppo collegato a S<\/b>\nCiao!\n\nMancano/);
    expect(groupLinkedText()).not.toMatch(/\n\n\n/);
  });
  it("elenco dei video", () => {
    expect(pendingVideosText([])).toMatch(/Nessun video/);
    expect(pendingVideosText([{ name: "Squat", film: "", day: "2026-12-23" }])).toBe("🎥 <b>Un video da mandare</b>\n• <b>Squat</b> <i>(23/12)</i>");
  });
});

describe("video", () => {
  it("riconosce video, video tondi e file video, non le GIF o le foto", () => {
    expect([{ video: {} }, { video_note: {} }, { document: { mime_type: "video/quicktime" } }].every(isVideo)).toBe(true);
    expect([{ animation: {}, document: { mime_type: "image/gif" } }, { photo: [] }, { text: "x" }].some(isVideo)).toBe(false);
  });
  it("trova l'esercizio dalla didascalia, anche scritta in fretta", () => {
    expect(guessExercise("stacco rumeno ultima serie", list).name).toBe("Stacco rumeno");
    expect(guessExercise("PANCA INCLINATA!", list).name).toBe("Panca inclinata con manubri");
    // «panca» ne indica due: vale quella che il coach ha chiesto di filmare.
    expect(guessExercise("panca", list).name).toBe("Panca piana con bilanciere");
  });
  it("nel dubbio chiede", () => {
    expect(guessExercise("", list)).toBeNull(); // due da mandare
    expect(guessExercise("panca", list.map(x => ({ ...x, pending: false })))).toBeNull();
    expect(guessExercise("", list.slice(0, 2)).name).toBe("Panca piana con bilanciere"); // una sola da mandare
    expect(guessExercise("", [])).toBeNull();
  });
  it("pulsanti entro i 64 byte di Telegram e riletti allo stesso modo", () => {
    const post = "00000000-0000-4000-8000-000000000001";
    const kb = exerciseKeyboard(post, [...list, { ...list[0], id: "44444444-0" }]).inline_keyboard;
    expect(kb).toHaveLength(4); // tre esercizi senza doppioni, più «Nessuno di questi»
    for (const [b] of kb) expect(new TextEncoder().encode(b.callback_data).length).toBeLessThanOrEqual(64);
    expect(parseChoice(kb[0][0].callback_data)).toEqual({ post, pick: "11111111" });
    expect(parseChoice(`v:${post}:list`).pick).toBe("list");
    expect(parseChoice("v:no")).toEqual({ none: true });
    expect(parseChoice("v:x:y")).toBeNull();
  });
});
