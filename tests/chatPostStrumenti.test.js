import { describe, expect, it } from "vitest";
import { canDeleteMessage, canEditMessage, captionOf, commentThreads, linkParts, onlyEmoji, photoBody, telegramLink } from "../src/lib/chatTools.js";

const now = Date.parse("2026-12-24T10:00:00Z");
const msg = (minutesAgo, extra = {}) => ({ sender_id: "io", kind: "chat", body: "ciao", created_at: new Date(now - minutesAgo * 60_000).toISOString(), ...extra });

describe("modifica ed elimina un messaggio", () => {
  it("si modifica per 15 minuti e si elimina per 24 ore, solo se è mio", () => {
    expect(canEditMessage(msg(14), "io", now)).toBe(true);
    expect(canEditMessage(msg(15), "io", now)).toBe(false);
    expect(canDeleteMessage(msg(23 * 60 + 59), "io", now)).toBe(true);
    expect(canDeleteMessage(msg(24 * 60), "io", now)).toBe(false);
    expect(canEditMessage(msg(1), "altro", now)).toBe(false);
    expect(canDeleteMessage(msg(1), "altro", now)).toBe(false);
  });

  it("non tocca messaggi eliminati, in attesa di partire, comunicati e commenti del check-in", () => {
    for (const extra of [{ deleted_at: "2026-12-24T09:59:00Z" }, { pending: true }, { kind: "announcement" }, { checkin_comment_id: "c1" }]) {
      expect(canEditMessage(msg(1, extra), "io", now)).toBe(false);
      expect(canDeleteMessage(msg(1, extra), "io", now)).toBe(false);
    }
  });

  it("un vocale si elimina ma non si modifica", () => {
    expect(canEditMessage(msg(1, { audio_path: "a" }), "io", now)).toBe(false);
    expect(canDeleteMessage(msg(1, { audio_path: "a" }), "io", now)).toBe(true);
  });
});

describe("foto con didascalia", () => {
  it("il testo dice quante foto sono, la didascalia mostra solo ciò che è stato scritto", () => {
    const back = (n, caption) => captionOf({ body: photoBody(n, caption), photo_paths: Array(n).fill("x") });
    expect(photoBody(1)).toBe("📷 Foto");
    expect(photoBody(3)).toBe("📷 3 foto");
    expect(back(1)).toBe("");
    expect(back(3, "  ")).toBe("");
    expect(back(2, "Va bene così?")).toBe("Va bene così?");
  });

  it("senza foto il testo resta com'è", () => expect(captionOf({ body: "📷 Foto" })).toBe("📷 Foto"));
});

describe("emoji grandi", () => {
  it("solo da una a tre emoji, senza testo", () => {
    expect(["💪", "💪🏽 ❤️", "👨‍👩‍👧‍👦", "🇮🇹🔥👍"].every(onlyEmoji)).toBe(true);
    expect(["", "ok 👍", "1", "👍👍👍👍", "...", "#"].some(onlyEmoji)).toBe(false);
  });
});

describe("collegamenti", () => {
  it("riconosce gli indirizzi e lascia fuori la punteggiatura", () => {
    expect(linkParts("Guarda https://www.esempio.it/a, poi dimmi")).toEqual([
      { text: "Guarda " }, { url: "https://www.esempio.it/a", text: "esempio.it/a" }, { text: ", poi dimmi" },
    ]);
  });

  it("non tocca altri schemi", () => {
    expect(linkParts("javascript:alert(1)")).toEqual([{ text: "javascript:alert(1)" }]);
    expect(telegramLink({ telegram: "https://t.me/c/1/2" })).toBe("https://t.me/c/1/2");
    expect(telegramLink({ telegram: "https://t.me.finto.it/x" })).toBe(null);
    expect(telegramLink({ telegram: "javascript:alert(1)" })).toBe(null);
    expect(telegramLink(null)).toBe(null);
  });
});

describe("risposte ai commenti", () => {
  it("una risposta a una risposta sta sotto il commento di partenza", () => {
    const list = [{ id: 1 }, { id: 2, reply_to: 1 }, { id: 3 }, { id: 4, reply_to: 2 }, { id: 5, reply_to: 99 }];
    expect(commentThreads(list).map(t => [t.comment.id, t.replies.map(r => r.id)])).toEqual([[1, [2, 4]], [3, []], [5, []]]);
  });
});
