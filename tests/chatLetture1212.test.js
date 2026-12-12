// Revisione ChatGPT 12/12: unione per id dei messaggi della chat (pagina, notifica, tempo reale).
import { describe, expect, it } from "vitest";
import { mergeById } from "../src/features/messages/Chat.jsx";

describe("messaggi della chat", () => {
  it("nessun doppione e ordine per orario, poi per id a parità di orario", () => {
    const a = [{ id: "b", created_at: "2026-12-12T10:00:00Z" }, { id: "c", created_at: "2026-12-12T11:00:00Z" }];
    const b = [{ id: "a", created_at: "2026-12-12T10:00:00Z" }, { id: "c", created_at: "2026-12-12T11:00:00Z", read_at: "x" }];
    const out = mergeById(a, b);
    expect(out.map(m => m.id)).toEqual(["a", "b", "c"]);
    expect(out[2].read_at).toBe("x");
  });
});
