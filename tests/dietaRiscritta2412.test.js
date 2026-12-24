// Diete lette dal PDF e riscritte per l'app (Nave 24/12), con dati finti.
import { describe, expect, it } from "vitest";
import { joinNotes, mainOptions, oilEquivalents, ownComponents, shortFood, splitNote, tidyPlan, variantsOfOption } from "../src/lib/fiber/tidyPlan.js";
import { splitPairedGroups } from "../src/lib/fiber/parseFiber.js";
import { formatQty } from "../src/lib/fiber/planDay.js";
import { timesChosen } from "../src/lib/dayPlan.js";
import { groupTitle } from "../src/lib/mealChecklist.js";
import { removeOption, setQty } from "../src/lib/planEdit.js";
import { findInPlan, planAlternatives } from "../src/lib/askMe.js";

const c = (name, qty, unit = "g") => ({ name, qty, unit, raw: `${name} ${qty}${unit}` });
const o = (key, components, extra = {}) => ({ key, components, notes: [], maxPerWeek: null, isDefault: key.endsWith(".1"), ...extra });
const oil = "Olio di oliva extra-vergine";
const meal = (key, name, groups, extra = {}) => ({ key, name, notes: [], groups, ...extra });
const raw = () => ({
  notes: ["Idratazione. Almeno 2L di acqua", "al giorno.", "Prima di pesarti ricorda (sempre", "Al mattino) di andare in bagno."],
  dayTypes: [{ key: "A", label: "Tutti i giorni", meals: [
    meal("A.pc", "Pranzo / Cena", [{ key: "A.pc.1", options: [o("A.pc.1.1", [c("Riso basmati", 70)])] }], { swapWith: "A.cp" }),
    meal("A.sp", "Spuntino mattutino o pomeridiano", [{ key: "A.sp.1", options: [o("A.sp.1.1", [c("Mandorle", 20)])] }]),
    meal("A.cp", "Cena / Pranzo", [
      { key: "A.cp.1", options: [o("A.cp.1.1", [c("Salmone", 100)]), o("A.cp.1.2", [c("Orata", 200), c(oil, 10)], { maxPerWeek: 2 })] },
      { key: "A.cp.2", options: [o("A.cp.2.1", [c(oil, 10)])] },
    ], { swapWith: "A.pc", notes: ["Alternative olio aggiuntivo fonte proteica (equivalenza per 5g): 20g avocado, 40g olive verdi."] }),
  ] }],
});
const plan = tidyPlan(raw());
const [lunch, snack, dinner] = plan.dayTypes[0].meals;

describe("dieta riscritta", () => {
  it("i pasti hanno un nome solo, le chiavi restano quelle di prima", () => {
    expect([lunch, snack, dinner].map(m => [m.key, m.name])).toEqual([["A.pc", "Pranzo"], ["A.sp", "Spuntino"], ["A.cp", "Cena"]]);
    expect(snack.notes).toEqual(["A metà mattina o nel pomeriggio, come preferisci."]);
  });

  it("le alternative dell'olio diventano scelte con i grammi in proporzione, solo dove l'olio è aggiunto", () => {
    expect(dinner.notes).toEqual([]);
    const [fish, dressing] = dinner.groups;
    expect(mainOptions(fish).map(x => x.key)).toEqual(["A.cp.1.1", "A.cp.1.2"]);
    const list = variantsOfOption(fish, fish.options[1]);
    expect(list.map(x => ownComponents(x).map(formatQty).join())).toEqual(["200 g,10 g", "40 g", "80 g"]);
    expect(list[1].components.map(x => x.name)).toEqual(["Orata", "Avocado"]);
    expect(variantsOfOption(fish, fish.options[0])).toEqual([]);
    expect(dressing.options).toHaveLength(1);
  });

  it("una nota sull'olio letta solo in parte, o senza olio aggiunto, resta scritta", () => {
    expect(oilEquivalents("Alternative olio (equivalenza per 5g): 20g avocado, olive a piacere.")).toBeNull();
    const p = raw(); p.dayTypes[0].meals[2].groups.shift();
    expect(tidyPlan(p).dayTypes[0].meals[2].notes).toHaveLength(1);
  });

  it("si può ripassare su un piano già riscritto senza cambiare niente", () => {
    expect(tidyPlan(splitPairedGroups(plan))).toEqual(plan);
  });

  it("limite settimanale, grammi e «togli» del coach valgono anche per le scelte dell'olio", () => {
    const logs = [{ status: "done", day: "2026-12-21", choices: { "A.cp.1": "A.cp.1.2~avocado" } }];
    expect(timesChosen("A.cp.1.2", logs)).toEqual(["2026-12-21"]);
    const half = setQty(plan, "A.cp.1", "A.cp.1.2", 1, 5).dayTypes[0].meals[2].groups[0].options;
    expect(half.map(x => x.components[1]?.qty)).toEqual([undefined, 5, 20, 40]);
    const more = setQty(plan, "A.cp.1", "A.cp.1.2", 0, 250).dayTypes[0].meals[2].groups[0].options;
    expect(more.slice(1).map(x => x.components[0].qty)).toEqual([250, 250, 250]);
    expect(removeOption(plan, "A.cp.1", "A.cp.1.2").dayTypes[0].meals[2].groups[0].options).toHaveLength(1);
  });

  it("«Chiedi» elenca le alternative senza ripetere quelle dell'olio", () => {
    const hit = findInPlan(plan, plan.dayTypes[0], { food: "salmone" });
    expect(planAlternatives(hit)).toHaveLength(1);
  });

  it("le note spezzate tornano paragrafi e gli elenchi punti", () => {
    expect(plan.notes).toEqual(["Idratazione. Almeno 2L di acqua al giorno.", "Prima di pesarti ricorda (sempre Al mattino) di andare in bagno."]);
    expect(joinNotes(["Per l'effetto insulino-", "mimetico consiglio di:", "camminare dopo i pasti;", "dormire bene", "ogni notte.", "Riposo. Niente."]))
      .toEqual(["Per l'effetto insulino-mimetico consiglio di:", "• camminare dopo i pasti;", "• dormire bene ogni notte.", "Riposo. Niente."]);
    expect(splitNote("Idratazione. Bevi.")).toEqual({ title: "Idratazione", text: "Bevi." });
    expect(splitNote("Bevi di più, sempre.").title).toBe("");
  });

  it("uova al femminile, elenchi fra parentesi e titoli dei gruppi", () => {
    expect(formatQty({ name: "Uova", qty: 3, unit: "pezzo", size: "piccolo" })).toMatch(/3 piccole$/);
    expect(shortFood("Pesce bianco (merluzzo, nasello)")).toEqual({ name: "Pesce bianco", detail: "Merluzzo, nasello" });
    expect(shortFood("Riso (crudo)").detail).toBe("");
    expect(groupTitle({ options: [o("x.1", [c("Maionese light", 10)])] })).toBe("Grassi");
    expect(groupTitle({ options: [o("x.1", [c("Sale iodato", 2)])] })).toBe("Condimenti");
  });
});
