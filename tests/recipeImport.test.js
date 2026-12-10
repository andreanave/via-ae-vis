// Ricette da link o testo senza IA (Nave 10/12): regole fisse su didascalie e pagine dei blog. Dati finti.
import { describe, expect, it } from "vitest";
import { cleanLine, draftFromStructured, isoMinutes, metaFromHtml, parseIngredientLine, parseRecipeText, recipeFromHtml, servingsOf }
  from "../supabase/functions/_shared/recipeText.js";

const ing = l => { const r = parseIngredientLine(l); return r && [r.name, r.grams]; };

describe("righe di ingredienti", () => {
  it("dose davanti, dietro, con unità e in lettere", () => {
    expect(ing("200 g di petto di pollo")).toEqual(["petto di pollo", 200]);
    expect(ing("150g yogurt greco 0%")).toEqual(["yogurt greco 0%", 150]);
    expect(ing("Pollo: 200gr")).toEqual(["Pollo", 200]);
    expect(ing("farina 00 100 g")).toEqual(["farina 00", 100]);
    expect(ing("1 kg di patate")).toEqual(["patate", 1000]);
    expect(ing("Latte 1 tazza")).toEqual(["Latte", 200]);
    expect(ing("mezzo cucchiaino di cannella")).toEqual(["cannella", 2]);
  });
  it("cucchiai di olio più leggeri, pezzi con il peso medio, grammi tra parentesi", () => {
    expect(ing("Olio extravergine d'oliva 2 cucchiai")).toEqual(["Olio extravergine d'oliva", 20]);
    expect(ing("1 cucchiaio di miele")).toEqual(["miele", 15]);
    expect(ing("2 uova")).toEqual(["uova", 110]);
    expect(ing("1/2 banana")).toEqual(["banana", 60]);
    expect(ing("1 vasetto di yogurt greco (170 g)")).toEqual(["yogurt greco", 170]);
  });
  it("a piacere senza grammi", () => {
    expect(ing("sale e pepe q.b.")).toEqual(["sale e pepe", null]);
    expect(ing("un pizzico di sale")).toEqual(["sale", null]);
    expect(ing("2 spicchi d'aglio")).toEqual(["aglio", null]);
  });
  it("non scambia le frasi per ingredienti", () => {
    expect(parseIngredientLine("Una cena proteica facilissima")).toBeNull();
    expect(parseIngredientLine("Taglia il pollo a cubetti e rosolalo in padella con l'olio per otto minuti finché è dorato")).toBeNull();
  });
  it("toglie emoji, elenchi, hashtag e menzioni", () => {
    expect(cleanLine("✅ 2. 100 g riso 🍚 #fit @chef.fit")).toBe("100 g riso");
  });
});

const CAPTION = `🍗 POLLO CREMOSO AL LIMONE 🍋 pronto in 20 minuti!
Una cena proteica facilissima 💪

Ingredienti (per 2 persone):
- 300 g di petto di pollo
- 1 cucchiaio di olio evo
- 150g yogurt greco 0%
- succo di 1 limone
- sale e pepe q.b.
- 160 g riso basmati

Procedimento:
1. Taglia il pollo a cubetti e rosolalo in padella con l'olio per 8 minuti.
2. Aggiungi il succo di limone e lascia sfumare.
3. Spegni, unisci lo yogurt e servi con il riso.

Valori nutrizionali: 520 kcal
#ricettefit #mealprep`;

describe("didascalia con sezioni", () => {
  const d = parseRecipeText(CAPTION);
  it("titolo, porzioni, tempo e cottura", () => {
    expect(d.title).toBe("Pollo cremoso al limone");
    expect(d.servings).toBe(2);
    expect(d.minutes).toBe(20);
    expect(d.tool).toBe("Padella");
    expect(d.cat).toBe("secondo");
  });
  it("dosi divise per porzione, righe senza dose a piacere", () => {
    expect(d.ingredients.map(i => [i.name, i.grams])).toEqual([
      ["petto di pollo", 150], ["olio evo", 5], ["yogurt greco 0%", 75], ["succo di 1 limone", null], ["sale e pepe", null], ["riso basmati", 80],
    ]);
  });
  it("passaggi senza numeri, i valori nutrizionali restano fuori", () => {
    expect(d.steps).toHaveLength(3);
    expect(d.steps[0]).toMatch(/^Taglia il pollo/);
    expect(d.steps.join(" ")).not.toMatch(/kcal/);
  });
});

describe("didascalia senza sezioni", () => {
  const d = parseRecipeText(`Pancake proteici in 5 minuti 😍
2 uova
40g farina d'avena
1 misurino di proteine
Frulla tutto, cuoci in padella antiaderente 2 minuti per lato e servi con frutti di bosco!`);
  it("trova ingredienti e passaggi alla rinfusa", () => {
    expect(d.title).toBe("Pancake proteici");
    expect(d.ingredients.map(i => [i.name, i.grams])).toEqual([["uova", 110], ["farina d'avena", 40], ["proteine", 30]]);
    expect(d.steps).toEqual(["Frulla tutto, cuoci in padella antiaderente 2 minuti per lato e servi con frutti di bosco!"]);
    expect(d.cat).toBe("colazione");
  });
  it("un titolo dato dalla fonte vince sulla prima riga", () => {
    expect(parseRecipeText("2 uova\n40 g avena", { title: "Dal video" }).title).toBe("Dal video");
  });
});

const BLOG = `<html><head><title>Blog</title>
<meta property="og:title" content="Torta di mele light &amp; soffice">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage","name":"x"},
{"@type":["Recipe"],"name":"Torta di mele light","recipeYield":"8 porzioni","totalTime":"PT1H5M",
"recipeIngredient":["400 g di mele","120 g di farina d&#39;avena","2 uova","30 g di miele","1 bustina di lievito"],
"recipeInstructions":[{"@type":"HowToSection","name":"Impasto","itemListElement":[{"@type":"HowToStep","text":"Sbatti le uova con il miele."},{"@type":"HowToStep","text":"Unisci farina e lievito."}]},{"@type":"HowToStep","text":"Inforna a 180 gradi per 40 minuti."}],
"image":{"url":"https://example.com/torta.jpg"},"author":{"@type":"Person","name":"Chef Finta"}}]}</script></head></html>`;

describe("pagine dei blog (schema.org)", () => {
  it("legge la ricetta strutturata anche dentro @graph e sezioni", () => {
    const r = recipeFromHtml(BLOG);
    expect(r.title).toBe("Torta di mele light");
    expect(r.ingredients[1]).toBe("120 g di farina d'avena");
    expect(r.steps).toEqual(["Sbatti le uova con il miele.", "Unisci farina e lievito.", "Inforna a 180 gradi per 40 minuti."]);
    expect(r.servings).toBe(8);
    expect(r.minutes).toBe(65);
    expect(r.image).toBe("https://example.com/torta.jpg");
  });
  it("bozza per porzione", () => {
    const d = draftFromStructured(recipeFromHtml(BLOG));
    expect(d.ingredients.map(i => [i.name, i.grams])).toEqual([["mele", 50], ["farina d'avena", 15], ["uova", 14], ["miele", 4], ["lievito", null]]);
    expect(d.cat).toBe("dolce");
    expect(d.tool).toBe("Forno");
  });
  it("senza ricetta strutturata: titolo e descrizione Open Graph", () => {
    expect(recipeFromHtml("<html></html>")).toBeNull();
    expect(metaFromHtml(BLOG).title).toBe("Torta di mele light & soffice");
  });
  it("durate e porzioni", () => {
    expect(isoMinutes("PT25M")).toBe(25);
    expect(isoMinutes("P0DT1H")).toBe(60);
    expect(servingsOf("Per 4 persone")).toBe(4);
    expect(servingsOf("4")).toBe(4);
  });
});

// Didascalia come quelle di Instagram mandate da Nave il 10/12 (testo riscritto, dati finti):
// presentazione prima del titolo, intestazione con un refuso, punti e virgola, "q.b." davanti.
describe("didascalia Instagram reale", () => {
  const d = parseRecipeText(`Colazione della domenica pronta😍🌊

📌GELATINE MORBIDE AI LAMPONI🫐
Ingredienti (per circa 8 pezzi):
-300g lamponi;
-200g bevanda di soia;
-4g agar agar;
-q.b. miele;
-q.b. granella di nocciole (@amica.pasticcera )

Procediemento:
1.Cuoci i lamponi con la bevanda di soia in un pentolino finché si disfano;
2.Frulla, setaccia e rimetti sul fuoco con l'agar agar;
3.Versa in una teglia e fai raffreddare in frigo per 30' circa;

#lamponi #ricettefacili`);
  it("titolo dalla riga col segnaposto, refuso nell'intestazione", () => {
    expect(d.title).toBe("Gelatine morbide ai lamponi");
    expect(d.ingredients.map(i => [i.name, i.grams])).toEqual([
      ["lamponi", 300], ["bevanda di soia", 200], ["agar agar", 4], ["miele", null], ["granella di nocciole", null],
    ]);
    expect(d.steps).toHaveLength(3);
    expect(d.steps[0]).toMatch(/^Cuoci i lamponi/);
  });
  it("ricetta nelle foto: nessun ingrediente nel testo", () => {
    const only = parseRecipeText("Prova una delle mie colazioni preferite!\n\nValori nutrizionali:\n213 cal\n30 carbo\n20 prote\n\nClicca su Salva");
    expect(only.ingredients).toEqual([]);
    expect(only.steps).toEqual([]);
  });
});

describe("ricettario in PDF", () => {
  it("divide più ricette di fila, ognuna col suo titolo e la sua pagina", async () => {
    const { splitRecipes } = await import("../supabase/functions/_shared/recipeText.js");
    const pages = [
      { page: 1, lines: ["Ricettario di prova", "Pancake alla banana", "Ingredienti", "1 banana", "40 g farina d'avena", "Preparazione", "Schiaccia la banana e mescola con la farina.", "Cuoci in padella 2 minuti per lato."] },
      { page: 2, lines: ["Insalata di farro", "Per 2 persone · 20 minuti", "Ingredienti:", "160 g farro", "200 g pomodorini", "Procedimento", "Lessa il farro in acqua salata.", "Unisci i pomodorini tagliati.", "12"] },
    ];
    const list = splitRecipes(pages);
    expect(list.map(r => [r.title, r.page])).toEqual([["Pancake alla banana", 1], ["Insalata di farro", 2]]);
    const second = parseRecipeText(list[1].text, { title: list[1].title });
    expect(second.servings).toBe(2);
    expect(second.ingredients.map(i => [i.name, i.grams])).toEqual([["farro", 80], ["pomodorini", 100]]);
    expect(second.steps).toHaveLength(2);
  });
});
