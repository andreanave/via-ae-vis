import { describe, expect, it } from "vitest";
import { countRows, dateOf, expired, fileId, stampOf } from "../scripts/copia-sicurezza.mjs";

const now = new Date("2026-12-23T19:17:00Z");
const before = (days, hour = "01") => stampOf(new Date(`${new Date(now - days * 86400000).toISOString().slice(0, 10)}T${hour}:17:00Z`));

describe("copie di sicurezza", () => {
  it("il nome della copia torna alla stessa data", () => {
    expect(stampOf(now)).toBe("2026-12-23T19-17-00Z");
    expect(dateOf(stampOf(now))).toEqual(now);
  });

  it("negli ultimi 14 giorni le tiene tutte", () => {
    const all = [0, 1, 5, 13].flatMap(d => [before(d, "01"), before(d, "07"), before(d, "13")]);
    expect(expired(all, now)).toEqual([]);
  });

  it("tra 14 e 90 giorni tiene l'ultima di ogni giorno, oltre 90 nessuna", () => {
    const kept = before(30, "19");
    const old = [before(30, "01"), before(30, "07"), before(91, "19")];
    expect(expired([before(0), kept, ...old], now).sort()).toEqual(old.sort());
  });

  it("l'ultima copia resta anche se è vecchissima", () => {
    expect(expired([before(200), before(300)], now)).toEqual([before(300)]);
  });

  it("un file sostituito ha un nome nuovo, che non rivela niente", () => {
    const file = { bucket: "avatars", path: "mario/rossi.png", updated: "a" };
    expect(fileId(file)).toBe(fileId({ ...file }));
    expect(fileId(file)).not.toBe(fileId({ ...file, updated: "b" }));
    expect(fileId(file)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("conta le righe dei blocchi COPY, anche con testi che imitano la fine", async () => {
    const dump = ['SET x = 1;', 'COPY "public"."profiles" ("id", "nome") FROM stdin;', "1\ta\\n\\\\.", "2\tCOPY public.finta (id) FROM stdin;", "\\.",
      'COPY "auth"."users" ("id") FROM stdin;', "\\.", "select 1;"];
    expect(await countRows(dump)).toEqual({ '"public"."profiles"': 2, '"auth"."users"': 0 });
  });
});
