import { describe, expect, it } from "vitest";
import { seasonOf, seasonal, splitPortion, produceText } from "../src/lib/seasons.js";

const table = { entries: [{ name: "Mela", qty: 150, unit: "g" }, { name: "Kiwi", qty: 200, unit: "g" }] };

describe("frutta di stagione e porzione divisa", () => {
  it("dicembre è inverno, con agrumi e kiwi", () => {
    expect(seasonOf(new Date("2026-12-05T12:00:00"))).toBe("inverno");
    expect(seasonal("fruit", "inverno")).toContain("Arancia");
  });
  it("due frutti: metà porzione ciascuno, con i grammi della tabella", () => {
    const parts = splitPortion(["Mela", "Kiwi"], table);
    expect(parts).toEqual([{ name: "Mela", grams: 75, fromTable: true }, { name: "Kiwi", grams: 100, fromTable: true }]);
    expect(produceText(parts)).toBe("Mela 75 g, Kiwi 100 g");
  });
  it("frutto non in tabella: porzione standard", () => {
    expect(splitPortion(["Arancia"], table)[0]).toMatchObject({ grams: 150, fromTable: false });
  });
  it("senza tabella valgono i grammi del piano: 200 g in due restano 200 g (revisione 6/12)", () => {
    expect(splitPortion(["Arancia", "Ananas"], null, 1, 200).map(p => p.grams)).toEqual([100, 100]);
    expect(splitPortion(["Arancia", "Ananas", "Pera"], null, 1, 200).reduce((n, p) => n + p.grams, 0)).toBe(200);
    expect(splitPortion(["Arancia"], null)[0]).toMatchObject({ grams: 150, estimate: true });
  });
});

describe("frutta e verdura per stagione (giro iPhone 6/12 notte)", async () => {
  const { sameProduce, seasonsOf, inSeason, seasonLabel } = await import("../src/lib/seasons.js");
  it("riconosce lo stesso frutto al singolare e al plurale", () => {
    expect(sameProduce("Albicocche", "Albicocca")).toBe(true);
    expect(sameProduce("Fico", "Fichi")).toBe(true);
    expect(sameProduce("Uva bianca", "Uva")).toBe(true);
    expect(sameProduce("Mela", "Melone")).toBe(false);
  });
  it("stagioni di un frutto, e quelli di tutto l'anno", () => {
    expect(seasonsOf("fruit", "Arance")).toContain("inverno");
    expect(inSeason("fruit", "Banana", "estate")).toBe(true);
    expect(inSeason("fruit", "Anguria", "inverno")).toBe(false);
    expect(seasonLabel("fruit", "Banana")).toBe("tutto l'anno");
    expect(inSeason("veg", "Zucca", "autunno")).toBe(true);
  });
});
