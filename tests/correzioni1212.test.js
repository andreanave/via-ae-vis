import { describe, expect, it } from "vitest";
import { decodeCode32, pharmaCheckOk, readableCode } from "../src/lib/barcodeScan.js";
import { isPharmaCode, isProductCode } from "../src/lib/openFoodFacts.js";
import { normalizeConfig, DEFAULT_CONFIG } from "../src/lib/checkinFields.js";
import { dayFields } from "../src/lib/dayReport.js";
import { backIsParent, parentOf } from "../src/lib/backNav.js";
import { enqueue, flushOutbox, isNetworkError, pendingCount, queuedMessages, dropQueued } from "../src/lib/outbox.js";
import { searchSmart } from "../src/lib/catalogSearch.js";

const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

describe("codice farmaceutico degli integratori (Code 32)", () => {
  it("riconosce il codice stampato A + 9 cifre con la cifra di controllo", () => {
    expect(pharmaCheckOk("932205560")).toBe(true);
    expect(decodeCode32("A932205560")).toBe("A932205560");
    expect(decodeCode32("A932205561")).toBe(null);
  });
  it("decodifica i 6 caratteri in base 32 letti come Code 39", () => {
    // 932205560 in base 32 con l'alfabeto Code 32
    const B32 = "0123456789BCDFGHJKLMNPQRSTUVWXYZ";
    let n = 932205560, raw = "";
    while (n) { raw = B32[n % 32] + raw; n = Math.floor(n / 32); }
    raw = raw.padStart(6, "0");
    expect(decodeCode32(raw)).toBe("A932205560");
    expect(readableCode(raw, "code_39")).toBe("A932205560");
  });
  it("gli EAN validi passano come prima, quelli sbagliati no", () => {
    expect(readableCode("8012666049684", "ean_13")).toBe("8012666049684");
    expect(readableCode("8012666049685", "ean_13")).toBe(null);
    expect(readableCode("HELLO", "code_128")).toBe(null);
  });
  it("è un codice prodotto ma non per Open Food Facts", () => {
    expect(isPharmaCode("a932205560")).toBe(true);
    expect(isProductCode("A932205560")).toBe(true);
    expect(isProductCode("8012666049684")).toBe(true);
    expect(isProductCode("mela")).toBe(false);
  });
  it("la ricerca trova il prodotto col codice farmaceutico, anche scritto minuscolo", () => {
    const foods = [{ id: 1, name: "Aminoacidi", search_text: "aminoacidi", barcode: "A932205560" }, { id: 2, name: "Mela", search_text: "mela" }];
    expect(searchSmart(foods, "a932205560")[0]?.id).toBe(1);
  });
});

describe("evacuazioni a fine giornata", () => {
  it("Bristol messo al mattino dal coach passa alla sera", () => {
    const c = normalizeConfig({ morning: ["sleep_hours", "bristol"], evening: ["steps"], weekly: [] });
    expect(c.morning).toEqual(["sleep_hours"]);
    expect(c.evening).toEqual(["bristol", "steps", "day_notes"]);
    expect(dayFields(c).find(f => f.key === "bristol").moment).toBe("evening");
  });
  it("non si duplica se c'è già la sera, e la configurazione di partenza la chiede la sera", () => {
    const c = normalizeConfig({ morning: ["bristol"], evening: ["bristol", "steps"] });
    expect(c.evening).toEqual(["bristol", "steps", "day_notes"]);
    expect(DEFAULT_CONFIG.morning).not.toContain("bristol");
    expect(normalizeConfig(DEFAULT_CONFIG).evening[0]).toBe("bristol");
  });
});

describe("Indietro a livelli", () => {
  it("ogni schermata ha la sua schermata di sopra", () => {
    expect(parentOf("/alimentazione/pasto/A.spuntino")).toBe("/alimentazione");
    expect(parentOf("/cucina/prep")).toBe("/cucina");
    expect(parentOf("/cucina/prep/123")).toBe("/cucina");
    expect(parentOf("/cucina")).toBe("/alimentazione");
    expect(parentOf("/catalogo?scan=1")).toBe("/alimentazione");
    expect(parentOf("/allenamento/riepilogo/w1")).toBe("/allenamento/storico");
    expect(parentOf("/messaggi/l1")).toBe("/messaggi");
    expect(parentOf("/andamento")).toBe("/dashboard");
  });
  it("torna con la cronologia solo se la schermata prima è proprio quella di sopra", () => {
    expect(backIsParent("/alimentazione", "/alimentazione")).toBe(true);
    expect(backIsParent("/cucina?x=1", "/cucina")).toBe(true);
    expect(backIsParent("/", "/alimentazione")).toBe(false);
    expect(backIsParent(null, "/cucina")).toBe(false);
  });
});

describe("coda offline di check-in, pasti e messaggi", () => {
  const fakeClient = (log, fail = () => null) => ({
    from: table => {
      const q = { op: null, args: null, filters: {} };
      const run = () => { const e = fail(table, q); if (e) return { data: null, error: e }; log.push([table, q.op, q.args, q.filters]); return { data: q.op === "update" ? [] : null, error: null }; };
      const chain = {
        upsert: a => { q.op = "upsert"; q.args = a; return chain; }, insert: a => { q.op = "insert"; q.args = a; return chain; },
        update: a => { q.op = "update"; q.args = a; return chain; }, delete: () => { q.op = "delete"; return chain; },
        match: f => { Object.assign(q.filters, f); return chain; }, select: () => chain,
        then: (res, rej) => Promise.resolve(run()).then(res, rej),
      };
      return chain;
    },
  });
  it("riconosce gli errori di rete e non i rifiuti del server", () => {
    expect(isNetworkError({ message: "TypeError: Failed to fetch" }, { onLine: true })).toBe(true);
    expect(isNetworkError({ message: "Load failed" }, { onLine: true })).toBe(true);
    expect(isNetworkError({ message: "permission denied", code: "42501" }, { onLine: true })).toBe(false);
    expect(isNetworkError(null, { onLine: false })).toBe(true);
  });
  it("vale l'ultima versione dello stesso check-in e la coda si svuota all'invio", async () => {
    const s = mem();
    enqueue({ key: "entry:a:d:morning", kind: "entry", args: { athleteId: "a", day: "d", moment: "morning", values: { weight: { v: 80 } }, status: "done" } }, s);
    enqueue({ key: "entry:a:d:morning", kind: "entry", args: { athleteId: "a", day: "d", moment: "morning", values: { weight: { v: 79.5 } }, status: "done" } }, s);
    enqueue({ key: "message:m1", kind: "message", args: { row: { id: "m1", care_link_id: "l1", body: "ciao" } } }, s);
    expect(pendingCount(s)).toBe(2);
    expect(queuedMessages("l1", s).map(m => m.id)).toEqual(["m1"]);
    const log = [];
    expect(await flushOutbox(fakeClient(log), s)).toBe(2);
    expect(pendingCount(s)).toBe(0);
    expect(log[0][2].values.weight.v).toBe(79.5);
    expect(log[1]).toEqual(["messages", "insert", { id: "m1", care_link_id: "l1", body: "ciao" }, {}]);
  });
  it("senza rete si ferma e tiene tutto; un pasto rimesso come da piano esce dalla coda", async () => {
    const s = mem();
    enqueue({ key: "meal:a:d:meal:c", kind: "meal", args: { athleteId: "a", day: "d", kind: "meal", key: "c", status: "done", choices: {}, choiceNames: [], note: "" } }, s);
    enqueue({ key: "meal:a:d:meal:p", kind: "meal", args: { athleteId: "a", day: "d", kind: "meal", key: "p", status: "done", choices: {}, choiceNames: [], note: "" } }, s);
    await flushOutbox(fakeClient([], () => ({ message: "Failed to fetch" })), s);
    expect(pendingCount(s)).toBe(2);
    dropQueued("meal:a:d:meal:p", s);
    const log = [];
    await flushOutbox(fakeClient(log), s);
    expect(pendingCount(s)).toBe(0);
    expect(log.map(l => l[1])).toEqual(["update", "insert"]);
  });
  it("un rifiuto del server non blocca la coda per sempre", async () => {
    const s = mem();
    enqueue({ key: "message:x", kind: "message", args: { row: { id: "x" } } }, s);
    for (let i = 0; i < 6; i++) await flushOutbox(fakeClient([], () => ({ message: "violates row-level security", code: "42501" })), s);
    // Non insiste più a ogni giro, ma il dato resta sul telefono e si riprova il giorno dopo.
    expect(pendingCount(s)).toBe(0);
    expect(JSON.parse(s.getItem("app.outbox.v1"))).toHaveLength(1);
    enqueue({ key: "message:y", kind: "message", args: { row: { id: "y" } } }, s);
    const log = [];
    expect(await flushOutbox(fakeClient(log), s)).toBe(1);
    expect(log[0][2].id).toBe("y");
  });
  it("server fermo o accesso scaduto: riprova quante volte serve, senza perdere niente", async () => {
    for (const error of [{ message: "<html>502 Bad Gateway</html>" }, { message: "JWT expired", code: "PGRST303" }, { message: "mfa_required", code: "42501" }, { message: "canceling statement due to statement timeout", code: "57014" }]) {
      const s = mem();
      enqueue({ key: "message:z", kind: "message", args: { row: { id: "z" } } }, s);
      for (let i = 0; i < 20; i++) await flushOutbox(fakeClient([], () => error), s);
      expect(pendingCount(s)).toBe(1);
      expect(await flushOutbox(fakeClient([]), s)).toBe(1);
    }
  });
  it("due persone sullo stesso telefono: ognuna spedisce solo le sue cose, chi è uscito le ritrova al rientro", async () => {
    const s = mem();
    enqueue({ key: "entry:a:d:morning", kind: "entry", args: { athleteId: "a", day: "d", moment: "morning", values: {}, status: "done" } }, s);
    enqueue({ key: "message:b1", kind: "message", args: { row: { id: "b1", sender_id: "b" } } }, s);
    const user = (id, log) => ({ ...fakeClient(log), auth: { getSession: async () => ({ data: { session: id ? { user: { id } } : null } }) } });
    const log = [];
    expect(await flushOutbox(user(null, log), s)).toBe(0);
    expect(await flushOutbox(user("b", log), s)).toBe(1);
    expect(log.map(l => l[0])).toEqual(["messages"]);
    expect(await flushOutbox(user("a", log), s)).toBe(1);
    expect(log.map(l => l[0])).toEqual(["messages", "daily_entries"]);
  });
});
