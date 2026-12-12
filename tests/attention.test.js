import { describe, expect, it } from "vitest";
import { attentionFor, waitingSince, waitLabel } from "../src/lib/attention.js";

describe("motivo dell'attenzione", () => {
  it("i messaggi da leggere vengono prima di tutto, con il testo se è uno solo", () => {
    expect(attentionFor({ unread: 1, lastMessage: "Domanda sul Romanian deadlift", toAnswer: 2 }))
      .toMatchObject({ count: 3, reason: "«Domanda sul Romanian deadlift»", urgent: true });
    expect(attentionFor({ unread: 3 }).reason).toBe("3 messaggi da leggere");
  });
  it("poi le note su pasti e serie, il settimanale appena inviato e i check-in mancanti", () => {
    expect(attentionFor({ toAnswer: 1, firstNote: "Ero fuori a pranzo" }).reason).toBe("Nota: «Ero fuori a pranzo»");
    expect(attentionFor({ weeklyDaysAgo: 1, lastCheckinDaysAgo: 0 }).reason).toBe("Check-in settimanale da guardare");
    expect(attentionFor({ lastCheckinDaysAgo: 5 })).toMatchObject({ reason: "Nessun check-in da 5 giorni", count: 0, urgent: true });
    expect(attentionFor({ lastCheckinDaysAgo: 5, hasCheckin: false, tasks: 2 }).reason).toBe("2 promemoria aperti");
    expect(attentionFor({ lastCheckinDaysAgo: 0 })).toMatchObject({ reason: "", urgent: false });
    expect(attentionFor({ unread: 2, toAnswer: 1, weeklyDaysAgo: 0 }).origins.map(o => o.key)).toEqual(["chat", "note", "report"]);
  });
});

describe("chi aspetta una risposta", () => {
  const A = "atleta", C = "coach";
  it("conta dal primo messaggio dell'atleta dopo l'ultima risposta del coach, saltando i comunicati", () => {
    const msgs = [
      { sender_id: A, created_at: "2026-12-11T10:00:00Z" },
      { sender_id: C, kind: "announcement", created_at: "2026-12-10T12:00:00Z" },
      { sender_id: A, created_at: "2026-12-10T08:00:00Z" },
      { sender_id: C, kind: "chat", created_at: "2026-12-09T08:00:00Z" },
      { sender_id: A, created_at: "2026-12-08T08:00:00Z" },
    ];
    expect(waitingSince(msgs, A)).toBe("2026-12-10T08:00:00Z");
    expect(waitingSince([{ sender_id: C, kind: "chat", created_at: "x" }], A)).toBeNull();
    const att = attentionFor({ waitingSince: "2026-12-10T08:00:00Z", now: new Date("2026-12-11T10:00:00Z").getTime() });
    expect(att.waitingHours).toBe(26);
  });
  it("scrive da quanto", () => {
    expect(waitLabel(26)).toBe("Aspetta risposta da 26 ore");
    expect(waitLabel(73)).toBe("Aspetta risposta da 3 giorni");
    expect(waitLabel(null)).toBe("");
  });
});
