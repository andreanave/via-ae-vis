// Nave 11/12: età del piano alimentare e della scheda (esercizi) mostrata al coach.
import { describe, expect, it } from "vitest";
import { ageLine, ageOf, dietSince, programSince } from "../src/lib/planAge.js";

describe("età di dieta e scheda", () => {
  it("il piano vale dalla data 'dal' se è già arrivata, altrimenti dall'attivazione", () => {
    expect(dietSince({ valid_from: "2026-10-30", activated_at: "2026-11-02T10:00:00Z" }, "2026-12-11")).toBe("2026-10-30");
    expect(dietSince({ valid_from: "2026-12-20", activated_at: "2026-12-01T10:00:00Z" }, "2026-12-11")).toBe("2026-12-01");
    expect(dietSince({ valid_from: null, activated_at: null, created_at: "2026-11-27T10:00:00Z" }, "2026-12-11")).toBe("2026-11-27");
    expect(dietSince(null)).toBeNull();
  });

  it("la scheda conta dall'ultimo cambio di esercizi", () => {
    expect(programSince({ exercises_changed_at: "2026-11-20T09:00:00Z", starts_on: "2026-11-01" })).toBe("2026-11-20");
    expect(programSince({ exercises_changed_at: null, starts_on: "2026-11-01" })).toBe("2026-11-01");
  });

  it("settimane intere, giorni sotto la settimana", () => {
    expect(ageOf("2026-10-30", "2026-12-11")).toMatchObject({ days: 42, weeks: 6, short: "6 sett.", long: "da 6 settimane" });
    expect(ageOf("2026-12-03", "2026-12-11")).toMatchObject({ weeks: 1, long: "da 1 settimana" });
    expect(ageOf("2026-12-08", "2026-12-11")).toMatchObject({ days: 3, short: "3 giorni", long: "da 3 giorni" });
    expect(ageOf("2026-12-11", "2026-12-11").long).toBe("da oggi");
    expect(ageOf(null)).toBeNull();
  });

  it("riga breve dell'elenco solo con quello che c'è", () => {
    const diet = ageOf("2026-10-30", "2026-12-11");
    const program = ageOf("2026-11-20", "2026-12-11");
    expect(ageLine({ diet, program })).toBe("Dieta 6 sett. · Esercizi 3 sett.");
    expect(ageLine({ diet: null, program })).toBe("Esercizi 3 sett.");
    expect(ageLine(undefined)).toBe("");
  });
});

// Nave 20/12: cambiare solo gli integratori non fa ripartire l'età della dieta.
import { carryDietAge, dietAgeOf, minorText, sameDiet } from "../src/lib/planAge.js";

describe("piccoli cambi di integrazione", () => {
  const content = { dayTypes: [{ code: "A", meals: [{ name: "Pranzo", groups: [{ items: [{ name: "Riso", qty: 80 }] }] }] }], supplements: [{ name: "Creatina" }] };
  const plan = { valid_from: "2026-11-01", activated_at: "2026-11-01T08:00:00Z", content };

  it("solo integratori: stessa dieta, la data resta e il cambio è annotato", () => {
    const next = carryDietAge(plan, { ...content, supplements: [{ name: "Creatina" }, { name: "Omega 3" }] }, { on: "2026-12-20", note: "Integrazione cambiata" });
    expect(next.dietSince).toBe("2026-11-01");
    expect(next.minorChanges).toEqual([{ on: "2026-12-20", note: "Integrazione cambiata" }]);
    const nuovo = { valid_from: "2026-12-20", activated_at: "2026-12-20T08:00:00Z", content: next };
    const age = dietAgeOf(nuovo, "2026-12-20");
    expect(age).toMatchObject({ since: "2026-11-01", weeks: 7 });
    expect(minorText(age.minor)).toMatch(/^integrazione cambiata il /);
    // un secondo piccolo cambio tiene ancora la data di partenza e accoda l'appunto
    const again = carryDietAge(nuovo, { ...next, supplements: [] }, { on: "2026-12-27", note: "Integrazione cambiata" });
    expect(again.dietSince).toBe("2026-11-01");
    expect(again.minorChanges).toHaveLength(2);
  });

  it("cambia un alimento: la dieta riparte da capo", () => {
    const changed = { ...content, dayTypes: [{ code: "A", meals: [{ name: "Pranzo", groups: [{ items: [{ name: "Riso", qty: 90 }] }] }] }] };
    expect(sameDiet(content, changed)).toBe(false);
    const next = carryDietAge({ ...plan, content: { ...content, dietSince: "2026-10-01", minorChanges: [{ on: "2026-11-10" }] } }, changed, { on: "2026-12-20" });
    expect(next.dietSince).toBeUndefined();
    expect(next.minorChanges).toBeUndefined();
    expect(dietAgeOf({ valid_from: "2026-12-20", content: next }, "2026-12-20")).toMatchObject({ days: 0 });
  });

  it("l'ordine delle chiavi non conta", () => {
    expect(sameDiet({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1, editNote: "x" })).toBe(true);
  });

  it("colonne dell'elenco atleti senza il contenuto intero", () => {
    expect(dietAgeOf({ valid_from: "2026-12-20", diet_since: "2026-11-01", minor_changes: [{ on: "2026-12-20", note: "Integrazione cambiata" }] }, "2026-12-20").since).toBe("2026-11-01");
  });
});

describe("bozza copiata da una versione con piccolo cambio", () => {
  it("se la dieta cambia, la data ereditata e gli appunti spariscono", () => {
    const old = { dayTypes: [{ code: "A" }], dietSince: "2026-10-01", minorChanges: [{ on: "2026-12-20", note: "Integrazione cambiata" }] };
    const active = { valid_from: "2026-12-20", content: old };
    const draft = { ...old, dayTypes: [{ code: "B" }] };
    const next = carryDietAge(active, draft, { on: "2026-12-21" });
    expect(next.dietSince).toBeUndefined();
    expect(next.minorChanges).toBeUndefined();
    expect(carryDietAge(null, old).dietSince).toBeUndefined();
  });
});
