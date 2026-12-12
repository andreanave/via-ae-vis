// Ricerca alimenti comoda e offline (Nave 10/12): ricerca sul telefono, aggiornamento a pezzi, suggerimento del pasto.
import { describe, expect, it } from "vitest";
import { foodNorm, searchExact, searchSmart } from "../src/lib/catalogSearch.js";
import { createCatalog, memoryStore, SYNC_EVERY_MS, FULL_EVERY_MS } from "../src/lib/localCatalog.js";
import { hintText, placeHint, roleOf } from "../src/lib/foodHints.js";

const row = (id, name, extra = {}) => {
  const r = { id, kind: "generic", name, brand: null, variant: null, source: "crea", status: "verified", merged_into: null,
    barcode: null, kcal: 100, protein_g: 10, carbs_g: 10, fat_g: 1, aliases: [], ...extra };
  r.search_text = foodNorm([r.name, r.brand, r.variant, ...(r.aliases || []), r.barcode].filter(Boolean).join(" "));
  return r;
};
const foods = [
  row("1", "Mela, fresca", { kcal: 53, protein_g: 0.3, carbs_g: 13.7, fat_g: 0.1 }),
  row("2", "Mele cotogne", { source: "ciqual" }),
  row("3", "Uovo di gallina, intero", { kcal: 128, protein_g: 12.4, carbs_g: 0, fat_g: 8.7 }),
  row("4", "Petto di pollo, crudo", { kcal: 100, protein_g: 23, carbs_g: 0, fat_g: 1 }),
  row("5", "Yogurt greco 0%", { kind: "branded", brand: "Fage", source: "label", barcode: "5201054017463", kcal: 54, protein_g: 10, carbs_g: 3, fat_g: 0 }),
  row("6", "Pollo, petto, cotto", { source: "ciqual", status: "to_verify" }),
  row("7", "Caffè, infuso"),
  row("8", "Doppione", { merged_into: "1" }),
];

describe("ricerca sul telefono", () => {
  it("come search_foods: tutte le parole, accenti e apostrofi normalizzati, niente voci accorpate", () => {
    expect(foodNorm("Caffè d’orzo")).toBe("caffe d orzo");
    expect(searchExact(foods, "caffe").map(f => f.id)).toEqual(["7"]);
    expect(searchExact(foods, "pollo petto").map(f => f.id)).toEqual(["4", "6"]);
    expect(searchExact(foods, "doppione")).toEqual([]);
    expect(searchExact(foods, "")).toEqual([]);
  });

  it("tollera singolare e plurale: «mele» trova la mela, «uova» l'uovo", () => {
    expect(searchExact(foods, "uova")).toEqual([]);
    expect(searchSmart(foods, "uova").map(f => f.id)).toEqual(["3"]);
    expect(searchSmart(foods, "mele").map(f => f.id)).toEqual(["2", "1"]);
    expect(searchSmart(foods, "mela")[0].id).toBe("1");
  });

  it("prima chi comincia con la parola cercata, e gli alimenti usati di recente salgono", () => {
    expect(searchSmart(foods, "pollo").map(f => f.id)).toEqual(["6", "4"]);
    expect(searchSmart(foods, "pollo", { prefer: new Map([["4", 30]]) })[0].id).toBe("4");
  });

  it("un codice a barre trova il prodotto esatto, anche per marca", () => {
    expect(searchSmart(foods, "5201054017463").map(f => f.id)).toEqual(["5"]);
    expect(searchSmart(foods, "fage")[0].id).toBe("5");
  });
});

describe("copia del catalogo e aggiornamenti", () => {
  const page = (rows, n) => rows.map((r, i) => ({ ...r, updated_at: `2026-12-10T10:00:0${n}.${String(i).padStart(3, "0")}Z` }));
  const server = (pages) => {
    const calls = [];
    return { calls, fetchPage: async cursor => { calls.push(cursor); return pages.shift() || []; } };
  };

  it("il primo avvio scarica tutto; dopo, solo le voci cambiate da dove si era arrivati", async () => {
    let t = 1_000_000;
    const store = memoryStore();
    const first = server([page(foods.slice(0, 7), 1)]);
    const cat = createCatalog({ store, fetchPage: first.fetchPage, now: () => t });
    expect(await cat.sync()).toBe(true);
    expect(cat.ready()).toBe(true);
    expect(cat.state().count).toBe(7);
    expect(cat.search("pollo").map(f => f.id)).toEqual(["6", "4"]);
    expect(cat.byBarcode("5201054017463").id).toBe("5");

    // Prima delle 6 ore non si scarica nulla.
    t += 60_000;
    expect(await cat.sync()).toBe(false);

    // Un riavvio dell'app legge la copia salvata, senza rete.
    const offline = createCatalog({ store, fetchPage: async () => { throw new Error("offline"); }, now: () => t, online: () => false });
    await offline.load();
    expect(offline.ready()).toBe(true);
    expect(offline.search("mela")[0].id).toBe("1");

    // Dopo 6 ore: arrivano una voce nuova e un accorpamento, si riparte dall'ultimo cursore.
    t += SYNC_EVERY_MS;
    const second = server([page([row("9", "Skyr", { kind: "branded", brand: "Arla", kcal: 63, protein_g: 11, carbs_g: 4, fat_g: 0.2 }), { ...foods[5], merged_into: "4" }], 2)]);
    const cat2 = createCatalog({ store, fetchPage: second.fetchPage, now: () => t });
    expect(await cat2.sync()).toBe(true);
    expect(second.calls[0]).toEqual({ since: "2026-12-10T10:00:01.006Z", after: "7" });
    expect(cat2.search("pollo").map(f => f.id)).toEqual(["4"]);
    expect(cat2.search("skyr")[0].id).toBe("9");
  });

  it("un aggiornamento completo che fallisce lascia la copia di prima (revisione ChatGPT 12/12)", async () => {
    let t = 1_000_000;
    const base = memoryStore();
    const first = server([page(foods.slice(0, 3), 1)]);
    expect(await createCatalog({ store: base, fetchPage: first.fetchPage, now: () => t }).sync()).toBe(true);
    // Una settimana dopo: riscarico completo, ma il telefono è pieno a metà scrittura.
    t += FULL_EVERY_MS + 1;
    const full = { ...base, commit: changes => base.commit(changes, r => { if (r.id === "5") throw new Error("QuotaExceededError"); }) };
    const second = server([page(foods.slice(3, 6), 2)]);
    const cat = createCatalog({ store: full, fetchPage: second.fetchPage, now: () => t });
    expect(await cat.sync()).toBe(false);
    expect(cat.state().error).toMatch(/Quota/);
    expect(cat.state().count).toBe(3);
    // Riaprendo offline c'è ancora la copia vecchia, con il suo cursore.
    const reopen = createCatalog({ store: base, fetchPage: async () => [], online: () => false });
    await reopen.load();
    expect(reopen.state().count).toBe(3);
    expect(reopen.search("mela")[0].id).toBe("1");
    expect((await base.all()).map(r => r.id).sort()).toEqual(["1", "2", "3"]);
  });

  it("offline non chiama il database e la ricerca resta sulla copia", async () => {
    const store = memoryStore();
    await store.put(foods.slice(0, 3));
    let called = false;
    const cat = createCatalog({ store, fetchPage: async () => { called = true; return []; }, online: () => false });
    expect(await cat.sync({ force: true })).toBe(false);
    expect(called).toBe(false);
    expect(cat.search("uovo")[0].id).toBe("3");
  });
});

describe("suggerimento del pasto nei risultati", () => {
  const opt = (name, qty) => ({ key: "a", components: [{ name, qty, unit: "g" }] });
  const content = { dayTypes: [{ key: "A", meals: [
    { key: "col", name: "Colazione", groups: [{ key: "c1", options: [opt("Yogurt greco 0%", 170)] }, { key: "c2", options: [opt("Fiocchi d'avena", 50)] }] },
    { key: "pra", name: "Pranzo", groups: [{ key: "p1", options: [opt("Riso basmati", 80)] }, { key: "p2", options: [opt("Petto di pollo", 150)] }] },
    { key: "cen", name: "Cena", groups: [{ key: "s1", options: [opt("Merluzzo", 200)] }] },
  ] }] };
  const refs = {
    "Yogurt greco 0%": { kcal: 54, carbs_g: 3.8, protein_g: 10, fat_g: 0.2 },
    "Fiocchi d'avena": { kcal: 372, carbs_g: 60, protein_g: 13, fat_g: 7 },
    "Riso basmati": { kcal: 350, carbs_g: 78, protein_g: 8, fat_g: 0.6 },
    "Petto di pollo": { kcal: 100, carbs_g: 0, protein_g: 23, fat_g: 1 },
    "Merluzzo": { kcal: 71, carbs_g: 0, protein_g: 17, fat_g: 0.3 },
  };
  const reference = async n => (refs[n] ? { per100: refs[n] } : null);

  it("una fonte di proteine scansionata: pasto migliore con grammatura, e gli altri pasti dove entra", async () => {
    const tacchino = { id: "t", name: "Fesa di tacchino", kcal: 107, carbs_g: 0, protein_g: 24, fat_g: 1.2 };
    expect(roleOf(tacchino)).toBe("protein");
    const s = await placeHint({ food: tacchino, content, reference });
    expect(s.ok).toEqual(["Pranzo", "Cena"]);
    expect(hintText(s)).toBe("Pranzo: al posto di Petto di pollo 150 g ne usi 145 g · anche Cena");
  });

  it("un carboidrato da colazione non finisce a cena", async () => {
    const cornflakes = { id: "c", name: "Corn flakes", kcal: 367, carbs_g: 87.4, protein_g: 6.6, fat_g: 0.8 };
    expect(roleOf(cornflakes)).toBe("carbs");
    const s = await placeHint({ food: cornflakes, content, reference });
    expect(s.ok).not.toContain("Cena");
    // Al posto dell'avena porta meno proteine: lo propone, ma dicendo che i macro cambiano un po'.
    expect(s.ok).toEqual([]);
    expect(hintText(s)).toMatch(/^Colazione: al posto di Fiocchi d'avena 50 g ne usi \d+ g, con qualche scostamento/);
  });

  it("senza valori non suggerisce nulla; senza posto lo dice", async () => {
    expect(roleOf({ name: "X" })).toBe(null);
    expect(await placeHint({ food: { name: "X" }, content, reference })).toBe(null);
    const olio = { id: "o", name: "Olio extravergine", kcal: 899, carbs_g: 0, protein_g: 0, fat_g: 99.9 };
    expect(hintText(await placeHint({ food: olio, content, reference }))).toMatch(/non sostituisce/);
  });
});

describe("alimento già nel piano", () => {
  it("non propone di sostituire il riso basmati con sé stesso", async () => {
    const content = { dayTypes: [{ key: "A", meals: [{ key: "cen", name: "Cena", groups: [{ key: "s", options: [{ key: "a", components: [{ name: "Riso basmati", qty: 90, unit: "g" }] }] }] }] }] };
    const basmati = { id: "b", name: "Riso basmati", kcal: 350, carbs_g: 78, protein_g: 8, fat_g: 0.6 };
    const s = await placeHint({ food: basmati, content, reference: async () => ({ per100: basmati }) });
    expect(hintText(s)).toBe("Cena: è già nel tuo piano, 90 g");
  });
});
