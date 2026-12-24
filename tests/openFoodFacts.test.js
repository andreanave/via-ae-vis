import { describe, expect, it } from "vitest";
import { getOffProduct, isBarcode, offQueries, offToFood, searchOffWithValues } from "../src/lib/openFoodFacts.js";

// Risposta reale ridotta (piadina, 2026-11-28).
const piadina = {
  code: "8017596014269", product_name: "Piadina romagnola IGP alla riminese con olio extra vergine di oliva",
  brands: "DE MICOLI", quantity: "360 g", serving_size: "1 Piadina (120 g)", serving_quantity: 120,
  ingredients_text_it: "farina di grano tenero tipo &quot;00&quot;, acqua, olio extravergine di olive (6%), sale",
  allergens_tags: ["en:gluten"],
  nutriments: { "energy-kcal_100g": 290, "energy-kj_100g": 1222.5, proteins_100g: 8.2, carbohydrates_100g: 48,
    sugars_100g: 1, fat_100g: 6.7, "saturated-fat_100g": 1.1, fiber_100g: 2.4, salt_100g: 1.77 },
};
const fakeFetch = body => async () => ({ ok: true, status: 200, json: async () => body });

describe("Open Food Facts", () => {
  it("riconosce un codice a barre", () => {
    expect(isBarcode("8017596014269")).toBe(true);
    expect(isBarcode("piadina")).toBe(false);
  });

  it("converte un prodotto nei campi del catalogo", () => {
    const r = offToFood(piadina);
    expect(r.food).toMatchObject({ brand: "DE MICOLI", basis: "g", portion_g: 120, barcode: "8017596014269" });
    expect(r.values).toMatchObject({ kcal: 290, protein_g: 8.2, carbs_g: 48, fat_g: 6.7, salt_g: 1.77 });
    expect(r.ingredients).toContain('tipo "00"');
    expect(r.allergens).toEqual(["glutine"]);
    expect(r.missing).toEqual([]);
    expect(r.note).toMatch(/Open Food Facts.*8017596014269/);
  });

  it("segnala i macro mancanti e ricava le kcal dai kJ", () => {
    const r = offToFood({ code: "1", product_name: "Succo", quantity: "1 l", nutriments: { "energy-kj_100g": 184, carbohydrates_100g: 10 } });
    expect(r.food.basis).toBe("ml");
    expect(r.values.kcal).toBe(44);
    expect(r.missing).toEqual(["protein_g", "fat_g"]);
  });

  it("un codice sconosciuto restituisce null", async () => {
    expect(await getOffProduct("0", async () => ({ ok: false, status: 404 }))).toBe(null);
  });

  const hits = list => ({ ok: true, status: 200, json: async () => ({ hits: list }) });
  const full = (code, scans, x = {}) => ({ ...piadina, code, product_name: `Prodotto ${code}`, brands: ["xx:coop"], unique_scans_n: scans, ...x });

  it("una richiesta sola: i valori arrivano con la ricerca, e chi non ha la tabella si conta ma non si mostra", async () => {
    const asked = [];
    const r = await searchOffWithValues("piadina", { fetchFn: async url => { asked.push(url); return hits([full("1", 0), full("2", 0), full("3", 200),
      { code: "4", product_name: "Petto di pollo", no_nutrition_data: "on", nutriments: { proteins_100g: 23 } }, { code: "5" }]); } });
    expect(asked).toHaveLength(1);
    expect(decodeURIComponent(asked[0])).toContain('countries:"en:italy"');
    expect(r.items.map(i => i.code)).toEqual(["3", "1", "2"]); // il più letto sale
    expect(r.items[0]).toMatchObject({ brand: "coop", prefill: { values: { kcal: 290 }, missing: [] } });
    expect(r.withoutValues).toBe(1);
  });
  it("«skyr milbona»: se per nome non trova, riprova con la marca", async () => {
    const r = await searchOffWithValues("skyr milbona", { fetchFn: async url => (decodeURIComponent(url).includes('brands:"xx:milbona"') ? hits([full("1", 1), full("2", 1), full("3", 1)]) : hits([])) });
    expect(r.items).toHaveLength(3);
    expect(offQueries("skyr milbona")).toHaveLength(3);
    expect(offQueries("skyr")).toHaveLength(1);
    expect(offQueries('a" OR (x:y')).toHaveLength(3);
    expect(offQueries('a" OR (x:y')[0]).toBe('a OR xy countries:"en:italy"');
  });
  it("se la seconda richiesta fallisce restano i prodotti già trovati; se fallisce la prima è un errore", async () => {
    let n = 0;
    const r = await searchOffWithValues("skyr milbona", { fetchFn: async () => (n++ ? { ok: false, status: 429 } : hits([full("1", 1)])) });
    expect(r.items).toHaveLength(1);
    await expect(searchOffWithValues("skyr", { fetchFn: async () => ({ ok: false, status: 500 }) })).rejects.toThrow("off_search_500");
  });
});
