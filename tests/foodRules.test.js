import { describe, expect, it } from "vitest";
import {
  tolerance, anchorMacro, checkMacros, coversRole, fitsMeal, foodRegister, judgeSwap,
  macroShares, mealContext, plausibleGrams, slotRole, sourceRank,
} from "../src/lib/foodRules.js";

// Valori per 100 g. Tabelle CREA se non scritto altrimenti.
const risoBianco = { kcal: 334, carbs_g: 80.4, protein_g: 6.7, fat_g: 0.4 }; // Riso, brillato
const risoVenere = { kcal: 355, carbs_g: 80.4, protein_g: 7.8, fat_g: 1.3 };
const venereScotti = { kcal: 330, carbs_g: 63, protein_g: 9.5, fat_g: 2.5 }; // etichetta del prodotto
const cornflakes = { kcal: 367, carbs_g: 87.4, protein_g: 6.6, fat_g: 0.8 };
const legumi = { kcal: 102, carbs_g: 15.9, protein_g: 6.7, fat_g: 0.5 }; // borlotti in scatola, scolati
const ceci = { kcal: 120, carbs_g: 18.9, protein_g: 7, fat_g: 2.4 };
const yogurtGreco = { kcal: 57, carbs_g: 4, protein_g: 10, fat_g: 0 };
const tonno = { kcal: 103, carbs_g: 0, protein_g: 25.2, fat_g: 0.3 };
const skyr = { kcal: 63, carbs_g: 4, protein_g: 11, fat_g: 0.2 };
const olio = { kcal: 899, carbs_g: 0, protein_g: 0, fat_g: 99.9 };
const zucchine = { kcal: 11, carbs_g: 1.4, protein_g: 1.3, fat_g: 0.1 };

describe("ruolo dell'alimento nel pasto", () => {
  it("il gruppo del piano decide, non il macro più abbondante", () => {
    // I legumi hanno più carboidrati che proteine, ma nel piano stanno sotto PROTEINE.
    expect(slotRole({ groupTitle: "Proteine", name: "Legumi confezionati", per100: legumi })).toBe("protein");
    expect(anchorMacro("protein")).toBe("protein_g");
    expect(slotRole({ groupTitle: "Carboidrati", name: "Riso bianco", per100: risoBianco })).toBe("carbs");
  });
  it("senza gruppo lo deduce dal nome e poi dai macro", () => {
    expect(slotRole({ name: "Petto di pollo" })).toBe("protein");
    expect(slotRole({ name: "Olio di oliva extra-vergine" })).toBe("fat");
    expect(slotRole({ name: "Zucchine" })).toBe("veg");
    expect(slotRole({ name: "Preparato sconosciuto", per100: olio })).toBe("fat");
  });
  it("le quote di energia dicono a cosa serve un alimento", () => {
    expect(macroShares(tonno).protein).toBeGreaterThan(0.9);
    expect(macroShares(cornflakes).protein).toBeLessThan(0.1);
  });
  it("un alimento copre un ruolo solo se ci porta abbastanza energia", () => {
    expect(coversRole(legumi, "protein")).toBe(true);
    expect(coversRole(yogurtGreco, "protein")).toBe(true);
    expect(coversRole(cornflakes, "protein")).toBe(false); // il caso di Nave: corn flakes al posto dei legumi
    expect(coversRole(cornflakes, "carbs")).toBe(true);
    expect(coversRole(yogurtGreco, "carbs")).toBe(false);
  });
  it("il metro è l'alimento del piano, non una soglia buona per tutte le diete", () => {
    // I ceci sono meno proteici dei borlotti in scatola, ma restano un legume: vanno bene.
    expect(coversRole(ceci, "protein", legumi)).toBe(true);
    expect(coversRole(cornflakes, "protein", legumi)).toBe(false);
    // Al posto dello yogurt greco, che è molto più proteico, serve qualcosa di altrettanto proteico.
    expect(coversRole(skyr, "protein", yogurtGreco)).toBe(true);
    expect(coversRole(legumi, "protein", yogurtGreco)).toBe(false);
  });
});

describe("l'alimento deve avere senso in quel pasto", () => {
  it("riconosce il momento della giornata", () => {
    expect(mealContext("Colazione")).toBe("colazione");
    expect(mealContext("Spuntino di metà mattina")).toBe("spuntino");
    expect(mealContext("Pranzo / Cena")).toBe("principale");
  });
  it("classifica il registro dell'alimento", () => {
    expect(foodRegister("Corn flakes")).toBe("colazione");
    expect(foodRegister("Tonno al naturale")).toBe("salato");
    expect(foodRegister("Yogurt greco 0%")).toBe("sempre");
  });
  it("niente tonno a colazione al posto dello yogurt", () => {
    expect(fitsMeal("Tonno al naturale", "Colazione", "Yogurt greco 0%")).toBe(false);
    expect(fitsMeal("Skyr 0%", "Colazione", "Yogurt greco 0%")).toBe(true);
    expect(fitsMeal("Tonno al naturale", "Pranzo", "Petto di pollo")).toBe(true);
  });
  it("ma se il piano mette il salato a colazione, il salato a colazione va bene", () => {
    expect(fitsMeal("Petto di pollo", "Colazione", "Tonno al naturale")).toBe(true);
  });
  it("niente corn flakes a cena al posto dei legumi", () => {
    expect(fitsMeal("Corn flakes", "Cena", "Legumi confezionati")).toBe(false);
    expect(fitsMeal("Corn flakes", "Colazione", "Fiocchi di avena")).toBe(true);
  });
});

describe("tolleranze sui macronutrienti", () => {
  it("accetta uno scostamento piccolo e segnala quello grande", () => {
    // 80 g di riso bianco → riso venere a pari carboidrati: 80 g, praticamente identico.
    const ok = checkMacros(risoBianco, 80, risoVenere, 80, "carbs_g");
    expect(ok.level).toBe("ok");
    // 120 g di legumi → corn flakes a pari proteine: 122 g, ma i carboidrati esplodono.
    const bad = checkMacros(legumi, 120, cornflakes, 122, "protein_g");
    expect(bad.level).toBe("off");
    expect(bad.off).toContain("carbs_g");
    expect(bad.off).toContain("kcal");
  });
  it("il macro su cui si calcola la grammatura non entra nel conto", () => {
    expect(checkMacros(legumi, 120, ceci, 115, "protein_g").deltas.protein_g).toBeCloseTo(0, 0);
    expect(Object.keys(checkMacros(legumi, 120, ceci, 115, "protein_g").limits)).not.toContain("protein_g");
  });
  it("la tolleranza cresce con la porzione, mai sotto il minimo", () => {
    expect(tolerance().carbs_g).toBe(5);
    const piccolo = checkMacros(yogurtGreco, 150, skyr, 136, "protein_g");
    expect(piccolo.level).toBe("ok");
  });
  it("scarta le grammature fuori scala", () => {
    expect(plausibleGrams(80, 240, "carbs")).toBe(true);
    expect(plausibleGrams(80, 260, "carbs")).toBe(false);
    expect(plausibleGrams(80, 20, "carbs")).toBe(false);
    expect(plausibleGrams(200, 800, "veg")).toBe(true);
  });
});

describe("verdetto completo su una sostituzione (i casi segnalati da Nave il 7/12)", () => {
  const judge = (original, grams, replacement, newGrams, ctx) =>
    judgeSwap({ original, grams, replacement, newGrams, anchor: anchorMacro(ctx.role), ctx });

  it("corn flakes non sostituiscono i legumi del gruppo proteine", () => {
    const v = judge(legumi, 120, cornflakes, 122, { role: "protein", mealName: "Cena", originalName: "Legumi confezionati", candidateName: "Corn flakes" });
    expect(v.ok).toBe(false);
    expect(v.reason).toMatch(/proteine/);
  });
  it("i ceci sì", () => {
    const v = judge(legumi, 120, ceci, 115, { role: "protein", mealName: "Cena", originalName: "Legumi confezionati", candidateName: "Ceci lessati" });
    expect(v.ok).toBe(true);
  });
  it("tonno al naturale non sostituisce lo yogurt a colazione", () => {
    const v = judge(yogurtGreco, 150, tonno, 60, { role: "protein", mealName: "Colazione", originalName: "Yogurt greco 0%", candidateName: "Tonno al naturale" });
    expect(v.ok).toBe(false);
    expect(v.reason).toMatch(/colazione/);
  });
  it("skyr sì, ed è la scelta pulita", () => {
    const v = judge(yogurtGreco, 150, skyr, 136, { role: "protein", mealName: "Colazione", originalName: "Yogurt greco 0%", candidateName: "Skyr 0%" });
    expect(v.ok).toBe(true);
    expect(v.level).toBe("ok");
  });
  it("riso venere al posto del riso bianco: stessa fonte stessa grammatura, etichetta del prodotto diversa", () => {
    // Con i valori CREA i due risi hanno gli stessi carboidrati: 80 g restano 80 g.
    const crea = judge(risoBianco, 80, risoVenere, 80, { role: "carbs", mealName: "Pranzo", originalName: "Riso bianco", candidateName: "Riso Venere" });
    expect(crea.ok).toBe(true);
    // Con l'etichetta del Venere che l'atleta ha in casa (63 g di carboidrati) ne servono 102 g: è la grammatura
    // che si legge sulla confezione, e la differenza con la tabella va vista, non nascosta.
    const label = judge(risoBianco, 80, venereScotti, 102, { role: "carbs", mealName: "Pranzo", originalName: "Riso bianco", candidateName: "Riso Venere Scotti" });
    expect(label.ok).toBe(true);
    expect(label.deltas.carbs_g).toBeCloseTo(0, 0);
  });
});

describe("gerarchia delle fonti", () => {
  it("l'etichetta del prodotto batte le tabelle, il CREA batte le altre tabelle", () => {
    expect(sourceRank("label")).toBeLessThan(sourceRank("crea"));
    expect(sourceRank("crea")).toBeLessThan(sourceRank("ciqual"));
    expect(sourceRank("ciqual")).toBeLessThan(sourceRank("off"));
  });
});

describe("verdura", () => {
  it("si scambia a peso e accetta tutto", () => {
    expect(anchorMacro("veg")).toBe("weight");
    expect(coversRole(zucchine, "veg")).toBe(true);
  });
});
