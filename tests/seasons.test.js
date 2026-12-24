import { describe, expect, it } from "vitest";
import { FRUITS, VEGETABLES } from "../src/lib/produceData.js";
import { allYear, arriving, estimateGrams, findProduce, freshNow, inSeason, offList, portionGrams, produceText, sameProduce, searchProduce, seasonLabel, seasonal,
  splitPortion, withExtraFruits } from "../src/lib/seasons.js";
import { practiceDiff, resolvePractice } from "../src/lib/practice.js";

const g = (name, qty) => ({ name, qty, unit: "g" });
const table = { entries: [g("Mela", 150), g("Kiwi", 200)] };
// La tabella del nutrizionista usata davvero, con i nomi come li scrive lui.
const real = { entries: [["Albicocche", 250], ["Ananas", 150], ["Anguria", 500], ["Arancia", 200], ["Banana", 100], ["Ciliegia", 200], ["Fragola", 300], ["Kiwi", 200],
  ["Lamponi", 250], ["Mandarini", 100], ["Mela", 150], ["Melagrana", 100], ["Melone", 300], ["Mirtilli", 300], ["Mora", 200], ["Papaya", 350], ["Pera", 200],
  ["Pesca", 200], ["Pompelmo", 200], ["Uva", 100]].map(([n, q]) => g(n, q)) };

describe("riconoscere frutta e verdura", () => {
  it("stesso frutto al singolare, al plurale e con altri nomi", () => {
    for (const [a, b] of [["Albicocche", "Albicocca"], ["Fico", "Fichi"], ["Uva bianca", "Uva"], ["Melagrana", "Melograno"], ["Cocomero", "Anguria"], ["Mora", "More"],
      ["Mela golden (con buccia)", "Mele"], ["Papaia", "Papaya"]]) expect(sameProduce(a, b), `${a} = ${b}`).toBe(true);
  });
  it("frutti diversi con nomi simili restano diversi", () => {
    for (const [a, b] of [["Mela", "Melone"], ["Fichi", "Fichi d'India"], ["Mela", "Mele cotogne"], ["Pesca", "Pesca noce"], ["Mandarino", "Mandaranci"], ["Melone", "Melone d'inverno"]])
      expect(sameProduce(a, b), `${a} ≠ ${b}`).toBe(false);
  });
  it("nessun nome porta a due voci diverse", () => {
    for (const [kind, list] of [["fruit", FRUITS], ["veg", VEGETABLES]]) for (const p of list) for (const n of [p.name, ...p.alt]) expect(findProduce(kind, n), n).toBe(p);
  });
  it("ogni frutto della tabella vera si trova, anche scritto come nell'elenco dell'app", () => {
    expect(portionGrams(real, "Albicocca")).toBe(250);
    expect(portionGrams(real, "Melograno")).toBe(100);
    expect(portionGrams(real, "Fragole")).toBe(300);
    for (const e of real.entries) expect(findProduce("fruit", e.name), e.name).not.toBeNull();
  });
  it("la ricerca trova anche gli altri nomi, e non a metà parola", () => {
    expect(searchProduce("fruit", "cocom")).toEqual(["Anguria"]);
    expect(searchProduce("fruit", "albic", ["Albicocche"])).toEqual(["Albicocche"]);
    expect(searchProduce("veg", "friarielli")).toEqual(["Cime di rapa"]);
    expect(searchProduce("fruit", "ela")).toEqual([]);
  });
});

describe("di stagione, mese per mese", () => {
  it("a dicembre agrumi e kiwi sì, anguria no", () => {
    expect(seasonal("fruit", 12)).toEqual(expect.arrayContaining(["Arancia", "Kiwi", "Banana"]));
    expect(inSeason("fruit", "Anguria", 12)).toBe(false);
    expect(inSeason("fruit", "Arance", 12)).toBe(true);
    expect(inSeason("fruit", "Rambutan", 12)).toBeNull();
    expect(allYear("fruit", "Banana")).toBe(true);
  });
  it("limone, avocado e cocco non si propongono come porzione", () => {
    for (let m = 1; m <= 12; m++) for (const n of ["Limone", "Avocado", "Cocco"]) expect(seasonal("fruit", m)).not.toContain(n);
  });
  it("ogni mese c'è della verdura di stagione, e quella in arrivo non è già arrivata", () => {
    for (let m = 1; m <= 12; m++) {
      const now = freshNow("veg", m).map(v => v.name);
      expect(now.length, `mese ${m}`).toBeGreaterThan(5);
      expect(arriving("veg", m).some(v => now.includes(v.name))).toBe(false);
    }
  });
  it("dice fino a quando", () => {
    expect(seasonLabel("veg", "Broccoli", 12)).toBe("fino ad aprile");
    expect(seasonLabel("veg", "Asparagi", 6)).toBe("ultimo mese");
    expect(seasonLabel("veg", "Asparagi", 12)).toBe("da marzo a giugno");
    expect(seasonLabel("veg", "Carote", 12)).toBe("tutto l'anno");
  });
});

describe("porzione di frutta", () => {
  it("due frutti: metà porzione ciascuno, con i grammi della tabella", () => {
    const parts = splitPortion(["Mela", "Kiwi"], table);
    expect(parts).toEqual([{ name: "Mela", grams: 75, fromTable: true }, { name: "Kiwi", grams: 100, fromTable: true }]);
    expect(produceText(parts)).toBe("Mela 75 g, Kiwi 100 g");
  });
  it("frutto fuori elenco: stima con gli stessi carboidrati di una porzione, e si vede che è una stima", () => {
    const [p] = splitPortion(["Nespole"], real);
    expect(p).toMatchObject({ fromTable: false, estimate: true, offList: true });
    expect(p.grams * 0.061).toBeGreaterThan(14);
    expect(p.grams * 0.061).toBeLessThan(20);
    expect(produceText([p])).toBe(`Nespole ${p.grams} g (stima)`);
  });
  it("la stima cade vicino alle porzioni vere del nutrizionista", () => {
    // Tolgo un frutto alla volta e lo stimo dagli altri: mai oltre il doppio o sotto la metà di quello che ha scritto lui.
    for (const e of real.entries) {
      const rest = { entries: real.entries.filter(x => x !== e) };
      const ratio = estimateGrams(rest, e.name) / e.qty;
      expect(ratio, `${e.name}: ${estimateGrams(rest, e.name)} contro ${e.qty}`).toBeGreaterThan(0.5);
      expect(ratio, e.name).toBeLessThan(2);
    }
  });
  it("avocado, cocco e limone non si stimano", () => {
    for (const n of ["Avocado", "Cocco", "Limone"]) { expect(estimateGrams(real, n)).toBeNull(); expect(produceText(splitPortion([n], real))).toBe(n); }
  });
  it("frutto sconosciuto: porzione standard", () => expect(estimateGrams(real, "Rambutan")).toBe(150));
  it("senza tabella valgono i grammi del piano: 200 g in due restano 200 g (revisione 6/12)", () => {
    expect(splitPortion(["Arancia", "Ananas"], null, 1, 200).map(p => p.grams)).toEqual([100, 100]);
    expect(splitPortion(["Arancia", "Ananas", "Pera"], null, 1, 200).reduce((n, p) => n + p.grams, 0)).toBe(200);
    expect(splitPortion(["Arancia"], null)[0]).toMatchObject({ grams: 150, estimate: true });
    expect(offList(null, "Arancia")).toBe(false);
  });
  it("il frutto aggiunto dal coach vale come gli altri; quello già nella tabella non cambia", () => {
    const t = withExtraFruits(real, [{ name: "Nespole", grams: 250 }, { name: "Mele", grams: 999 }, { name: "nespola", grams: 10 }]);
    expect(splitPortion(["Nespole"], t)[0]).toEqual({ name: "Nespole", grams: 250, fromTable: true });
    expect(portionGrams(t, "Mela")).toBe(150);
    expect(t.entries).toHaveLength(21);
    expect(withExtraFruits(undefined, [{ name: "Nespole", grams: 250 }])).toBeUndefined();
  });
});

describe("regole del coach sulla frutta", () => {
  it("di base si stima e si avvisa; i valori sbagliati si scartano", () => {
    expect(resolvePractice().nutrition.offListFruit).toBe("estimate");
    const n = resolvePractice({ nutrition: { offListFruit: "boh", extraFruits: [{ name: " Fico ", grams: 150 }, { name: "fico", grams: 1 }, { name: "x" }, null] } }).nutrition;
    expect(n).toMatchObject({ offListFruit: "estimate", extraFruits: [{ name: "Fico", grams: 150 }] });
    expect(practiceDiff(resolvePractice())).toEqual({});
  });
});
