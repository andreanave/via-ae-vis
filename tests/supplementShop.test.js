import { describe, expect, it } from "vitest";
import { cleanUrl, discountFor, linkFor, parseDiscount, supplementShop } from "../src/lib/fiber/supplementLinks.js";
import { linksFromAnnotations } from "../src/lib/fiber/pdfLines.js";
import { parseFiberPlan, splitPairedGroups } from "../src/lib/fiber/parseFiber.js";
import { mealSummary, partKey, partSwaps, withParts } from "../src/lib/dayPlan.js";

// Dati finti, con la stessa forma del PDF di Fiber (nome del prodotto cliccabile, codice nelle note).
const NOTES = [
  "Note",
  "TUTTI I GIORNI",
  "DURANTE LA GIORNATA",
  "Creatina: Creatina Prova – Negozio Finto - 3 capsule, con acqua",
  "DOPO CENA",
  "Magnesio: Magnesio Prova – Negozio Finto - 1 capsula",
  "Omega 3: Olio di pesce – Altra Marca - 2 capsule",
  "Codice \"PROVA10\" per il 10% di sconto al checkout sul sito Negozio Finto.",
];
const LINKS = [
  { text: "Creatina Prova – Negozio Finto", url: "https://www.negoziofinto.it/products/creatina-prova?_pos=1&_sid=abc&_ss=r" },
  { text: "Magnesio Prova – Negozio Finto - 1 capsula", url: "https://www.negoziofinto.it/products/magnesio-prova?_pos=1&_psq=magn&_v=1.0" },
];
const day = [
  "Piano nutrizionale di", "Atleta Finto",
  "A Giorni di allenamento 100 50 20 800",
  "Colazione 50 20 10 400",
  "Pane 80g + Marmellata 40g",
  "+ Yogurt greco 150g",
  "Cena 50 30 10 400",
  "Filetto di salmone 130g",
  "oppure Filetto di tonno rosso 130g + Olive verdi 30g",
];

describe("link e codici sconto degli integratori", () => {
  it("legge il codice sconto dalle note", () => {
    expect(parseDiscount(NOTES[7])).toMatchObject({ code: "PROVA10", percent: 10, shop: "Negozio Finto" });
    expect(parseDiscount("Codice di esempio per lo sconto.")).toBeNull();
    expect(parseDiscount("Codice fiscale ABC123")).toBeNull();
  });

  it("pulisce il link dai parametri di ricerca del negozio", () => {
    expect(cleanUrl(LINKS[0].url)).toBe("https://www.negoziofinto.it/products/creatina-prova");
    expect(cleanUrl("https://x.it/p?id=3&utm_source=a")).toBe("https://x.it/p?id=3");
  });

  it("dal PDF: link sul prodotto giusto, codice solo per gli integratori di quel negozio", () => {
    const plan = parseFiberPlan({ pages: [{ page: 1, lines: [...day, ...NOTES], links: LINKS }] });
    const [creatina, magnesio, omega] = plan.supplements;
    expect(creatina.url).toBe("https://www.negoziofinto.it/products/creatina-prova");
    expect(magnesio.url).toBe("https://www.negoziofinto.it/products/magnesio-prova");
    expect(omega.url).toBeNull();
    expect(plan.discounts).toHaveLength(1);
    expect(supplementShop(plan, creatina).discount.code).toBe("PROVA10");
    expect(supplementShop(plan, omega)).toBeNull();
  });

  it("i piani già salvati (senza discounts) ritrovano il codice nelle note", () => {
    const content = { notes: [NOTES[7]], supplements: [] };
    expect(discountFor(content, { brand: "Negozio Finto" })?.code).toBe("PROVA10");
    expect(discountFor(content, { brand: "Altra", url: "https://www.negoziofinto.it/p" })?.code).toBe("PROVA10");
    expect(discountFor(content, { brand: "Altra Marca" })).toBeNull();
  });

  it("linkFor non inventa: senza prodotto o testo corrispondente niente link", () => {
    expect(linkFor(LINKS, { product: null })).toBeNull();
    expect(linkFor(LINKS, { product: "Zinco" })).toBeNull();
  });

  it("le annotazioni del PDF diventano testo + indirizzo", () => {
    const items = [
      { str: "Creatina Prova – Negozio Finto", transform: [1, 0, 0, 1, 150, 500] },
      { str: "altro testo", transform: [1, 0, 0, 1, 150, 300] },
    ];
    const anns = [
      { rect: [140, 495, 400, 510], url: "https://negoziofinto.it/products/creatina-prova" },
      { rect: [10, 10, 50, 20], url: "https://sito-del-coach.it/" },
      { rect: [140, 495, 400, 510], dest: "pagina" },
    ];
    expect(linksFromAnnotations(anns, items)).toEqual([{ text: "Creatina Prova – Negozio Finto", url: "https://negoziofinto.it/products/creatina-prova" }]);
  });
});

describe("pane + marmellata separati, olive cambiabili da sole", () => {
  const plan = parseFiberPlan({ pages: [{ page: 1, lines: day }] });
  const [colazione, cena] = plan.dayTypes[0].meals;

  it("il gruppo con una sola opzione composta si divide, idempotente sui piani già salvati", () => {
    expect(colazione.groups.map(g => g.options[0].components.map(c => c.name))).toEqual([["Pane"], ["Marmellata"], ["Yogurt greco"]]);
    const old = { dayTypes: [{ key: "A", meals: [{ key: "A.c", groups: [{ key: "A.c.1", options: [{ key: "A.c.1.1", isDefault: true, notes: ["nota"], components: [{ name: "Pane", qty: 80, unit: "g" }, { name: "Marmellata", qty: 40, unit: "g" }] }] }] }] }] };
    const once = splitPairedGroups(old);
    expect(once.dayTypes[0].meals[0].groups.map(g => g.key)).toEqual(["A.c.1", "A.c.1+2"]);
    expect(once.dayTypes[0].meals[0].groups[1].options[0].notes).toEqual(["nota"]);
    expect(splitPairedGroups(once)).toBe(once);
  });

  it("una sostituzione delle sole olive vale finché resta il tonno", () => {
    const fish = cena.groups[0];
    const tonno = fish.options[1];
    const olive = { foodId: "f1", name: "Mandorle", grams: 15, per100: { kcal: 600 }, replaces: { name: "Olive verdi", grams: 30, per100: { kcal: 140 } }, optionKey: tonno.key, part: 1 };
    const choices = { [fish.key]: tonno.key, [partKey(fish.key, 1)]: { custom: olive } };
    const shown = withParts(fish, tonno, choices);
    expect(shown.components.map(c => c.name)).toEqual(["Filetto di tonno rosso", "Mandorle"]);
    expect(partSwaps(fish, tonno, choices)).toHaveLength(1);
    expect(partSwaps(fish, fish.options[0], choices)).toHaveLength(0);
    expect(mealSummary(cena, choices)).toBe("Filetto di tonno rosso 130 g + Mandorle 15 g");
  });
});
