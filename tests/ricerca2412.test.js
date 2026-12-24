// Ricerca alimenti (Nave 23/12): parole inutili, sinonimi, errori di battitura e prodotti confezionati più letti.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { correctQuery, editDistance, foodNorm, searchSmart } from "../src/lib/catalogSearch.js";
import { itProductByCode, itProducts, mergeHits, searchItProducts, setItProducts } from "../src/lib/itProducts.js";
import { validGtin } from "../src/lib/barcodeScan.js";

const F = (name, x = {}) => ({ id: name, name, status: "verified", source: "crea", kcal: 50, search_text: foodNorm(name), ...x });
const foods = ["Broccolo a testa, crudo", "Cocomero, fresco", "Latte di mandorla", "Latte intero", "Petto di pollo", "Kaki o loti", "Arachidi, tostate", "Melanzane, crude", "Mele, fresche",
  "Yogurt greco", "Pane integrale", "Riso basmati", "Latte senza lattosio"].map(n => F(n));
const names = q => searchSmart(foods, q).map(f => f.name);

describe("ricerca nel catalogo", () => {
  it("«di», «al», «con» non contano, «senza» sì", () => {
    expect(names("latte alla mandorla")).toEqual(["Latte di mandorla"]);
    expect(names("il petto del pollo")).toEqual(["Petto di pollo"]);
    expect(names("latte senza lattosio")).toEqual(["Latte senza lattosio"]);
  });
  it("conosce gli altri nomi", () => {
    expect(names("anguria")).toEqual(["Cocomero, fresco"]);
    expect(names("cachi")).toEqual(["Kaki o loti"]);
    expect(names("noccioline")).toEqual(["Arachidi, tostate"]);
    expect(names("yoghurt greco")).toEqual(["Yogurt greco"]);
  });
  it("corregge gli errori di battitura solo quando non c'è niente", () => {
    expect(correctQuery([foods], "brocoli")).toBe("broccolo");
    expect(correctQuery([foods], "riso bsamati")).toBe("riso basmati");
    expect(correctQuery([foods], "mele")).toBeNull();
    expect(correctQuery([foods], "xyzwq")).toBeNull();
    expect(correctQuery([foods], "8001505005707")).toBeNull();
    expect(editDistance("basmati", "bsamati")).toBe(1);
  });
  it("un codice con o senza lo zero davanti", () => {
    const list = [F("Ketchup", { barcode: "0036000291452" })];
    expect(searchSmart(list, "036000291452")).toHaveLength(1);
  });
});

describe("prodotti confezionati (public/prodotti-it.json)", () => {
  let data;
  beforeAll(() => { data = JSON.parse(readFileSync("public/prodotti-it.json", "utf8")); setItProducts(data); });
  it("ha fonte e licenza, codici validi e unici, valori completi", () => {
    expect(data.licenza).toMatch(/ODbL/);
    expect(data.prodotti.length).toBeGreaterThan(5000);
    expect(new Set(data.prodotti.map(p => p[0])).size).toBe(data.prodotti.length);
    const bad = data.prodotti.filter(([code, name, , , kcal, p, c, f]) => !validGtin(code) || !name || [kcal, p, c, f].some(v => typeof v !== "number" || v < 0) || p + c + f > 102);
    expect(bad).toEqual([]);
  });
  it("marca e prodotto insieme, anche dove il servizio in rete non trovava niente", () => {
    for (const [q, brand] of [["skyr milbona", "milbona"], ["barilla penne", "barilla"], ["tonno rio mare", "rio mare"], ["galletti mulino bianco", "mulino bianco"]]) {
      const hits = searchItProducts(q);
      expect(hits.length, q).toBeGreaterThan(0);
      expect(`${hits[0].brand} ${hits[0].name}`.toLowerCase(), q).toContain(brand);
    }
  });
  it("si trova per codice, con i valori pronti da confermare", () => {
    expect(itProductByCode("8076809523547")).toMatchObject({ name: "Pesto Rosso", brand: "Barilla", prefill: { missing: [], values: { kcal: 329 }, food: { barcode: "8076809523547", basis: "g" } } });
    expect(itProductByCode("8000000000000")).toBeNull();
  });
  it("veloce abbastanza da cercare a ogni tasto", () => {
    const t = performance.now();
    for (const q of ["y", "yo", "yogurt", "yogurt greco"]) searchItProducts(q);
    expect((performance.now() - t) / 4).toBeLessThan(80);
    expect(itProducts().length).toBe(data.prodotti.length);
  });
  it("lo stesso prodotto trovato due volte compare una volta", () => {
    expect(mergeHits([{ code: "0036000291452", listed: true }], [{ code: "036000291452" }, { code: "1" }])).toEqual([{ code: "0036000291452", listed: true }, { code: "1" }]);
  });
});
