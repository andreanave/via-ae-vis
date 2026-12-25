// «Chiedi» dell'atleta, correzioni a «Chiedi ai dati» e riassunto senza frasi tagliate (Nave 22/12).
import { describe, expect, it } from "vitest";
import { ASK_PROMPT, buildAskMessages, validateAsk } from "../supabase/functions/_shared/askMe.js";
import { validateQuery } from "../supabase/functions/_shared/askQuery.js";
import { validateSummary } from "../supabase/functions/_shared/readAi.js";
import { onlyNames, readable } from "../src/lib/askData.js";
import { answerExercise, answerMeal, answerTodo, answerTotals, answerTraining, findInPlan, foodRows, inPlanRows, nameMatches, ownRows, planAlternatives } from "../src/lib/askMe.js";

const today = "2026-12-22"; // martedì

describe("chiedi ai dati (coach)", () => {
  const q = o => validateQuery({ action: "data", athletes: "all", metrics: ["sleep_hours"], from: "2026-12-14", to: today, ...o }, today);
  it("un confronto è sempre una riga per atleta", () => {
    expect(q({ by: "week", from: "2026-12-21", compare: { from: "2026-12-14", to: "2026-12-20" } })).toMatchObject({ by: "athlete", compare: { from: "2026-12-14" } });
  });
  it("oltre 6 atleti due settimane diventano un confronto, un andamento lungo il valore del periodo", () => {
    expect(readable(q({ by: "week" }), 12)).toMatchObject({ by: "athlete", compare: { from: "2026-12-14", to: "2026-12-20" }, from: "2026-12-21", to: today });
    expect(readable(q({ by: "week", from: "2026-11-23" }), 12)).toMatchObject({ by: "athlete", compare: null, from: "2026-11-23" });
    const few = q({ by: "week" });
    expect(readable(few, 6)).toBe(few);
  });
  it("solo i nomi: si riparte dalla ricerca di prima", () => {
    expect(onlyNames("[A1] e [A4]")).toEqual({ athletes: ["A1", "A4"], group: null, filter: null, limit: null });
    expect(onlyNames("solo [G2]?")).toMatchObject({ athletes: "all", group: "G2" });
    expect(onlyNames("e il peso di [A1]")).toBeNull();
    expect(onlyNames("e poi")).toBeNull();
  });
});

describe("riassunto", () => {
  it("un paragrafo si divide in frasi e nessuna si taglia a metà parola", () => {
    const long = "Il peso medio è sceso leggermente. Le ore di sonno sono rimaste stabili, circa 7.5 a notte. Il piacere di allenarsi è leggermente calato.";
    expect(validateSummary({ main: [long] }, "sonno 7,5").main).toEqual(["Il peso medio è sceso leggermente.", "Le ore di sonno sono rimaste stabili, circa 7.5 a notte.", "Il piacere di allenarsi è leggermente calato."]);
    const [cut] = validateSummary({ main: ["parola ".repeat(80)] }, "").main;
    expect(cut).toMatch(/parola…$/);
    expect(validateSummary({ main: "Una frase sola." }, "").main).toEqual(["Una frase sola."]);
  });
});

describe("chiedi (atleta): cosa si capisce", () => {
  it("passano solo i campi di quell'azione", () => {
    expect(validateAsk('```json\n{"action":"meal","day":"2026-12-23","meal":"cena <b>","food":"x"}\n```', today)).toEqual({ action: "meal", day: "2026-12-23", meal: "cena b" });
    expect(validateAsk({ action: "totals" }, today)).toEqual({ action: "totals", day: today });
    expect(validateAsk({ action: "swap", food: "pasta", wanted: "riso" }, today)).toEqual({ action: "swap", food: "pasta", wanted: "riso", meal: null });
    expect(validateAsk({ action: "food", food: "banana", grams: 150 }, today)).toEqual({ action: "food", food: "banana", grams: 150 });
    expect(validateAsk({ action: "training", day: null, muscle: "Dorsali" }, today)).toEqual({ action: "training", day: null, muscle: "Dorsali" });
    expect(validateAsk({ action: "data", metrics: ["weight"], by: "total", athletes: ["A3"] }, today)).toMatchObject({ action: "data", athletes: "all", by: "athlete" });
  });
  it("quello che non è chiaro va al coach, mai indovinato", () => {
    for (const x of [{ action: "delete" }, { action: "swap" }, { action: "exercise" }, { action: "open", page: "constructor" }, { action: "data", metrics: ["password"] }, { action: "meal", day: "2020-01-01" }]) {
      expect(validateAsk(x, today)).toEqual({ action: "coach" });
    }
    expect(validateAsk("boh", today).error).toBe("malformed");
  });
  it("una richiesta già controllata ripassa uguale, per le domande che continuano", () => {
    for (const x of [{ action: "meal", day: today, meal: "next" }, { action: "swap", food: "pasta", wanted: null, meal: null }, { action: "data", metrics: ["weight"], from: "2026-12-01", to: today, by: "week" }]) {
      const once = validateAsk(x, today);
      expect(validateAsk(once, today)).toEqual(once);
    }
  });
  it("al fornitore vanno solo istruzioni, data e domanda", () => {
    const [sys, user] = buildAskMessages({ question: "e domani?", today, previous: { action: "meal", day: today } });
    expect(sys.content).toBe(ASK_PROMPT);
    expect(user.content).toContain("Oggi è martedì 2026-12-22. Domani è 2026-12-23");
    expect(user.content).toContain('"action":"meal"');
  });
});

const c = (name, qty, unit = "g") => ({ name, qty, unit });
const meal = (key, name, printed, ...groups) => ({ key, name, printed, groups: groups.map((opts, i) => ({ key: `${key}${i}`, options: opts.map((comps, k) => ({ key: `${key}${i}${k}`, components: comps })) })) });
const content = { dayTypes: [{ key: "A", label: "Giorno A", meals: [
  meal("m1", "Colazione", { kcal: 400, carbs: 60, protein: 20, fat: 8 }, [[c("Fiocchi di avena", 60)]]),
  meal("m2", "Pranzo", { kcal: 700, carbs: 90, protein: 40, fat: 18 }, [[c("Pasta di semola", 90)], [c("Riso basmati", 90)]], [[c("Petto di pollo", 150)]]),
  meal("m3", "Cena", { kcal: 600, carbs: 60, protein: 45, fat: 16 }, [[c("Merluzzo", 200)], [c("Uova", 2, "pezzo")]], [[c("Pane integrale", 80)]]),
] }], supplements: [] };
const session = (id, name, position, ...names) => ({ id, name, position, exercises: names.map((n, i) => ({ id: `${id}${i}`, exercise_id: `x-${n}`, name: n, sets: 3, reps: "8-10", rest_seconds: 90, position: i })) });
const program = { id: "p", training_weekdays: [2, 4], sessions: [session("s1", "Upper", 0, "Panca piana manubri", "Lat machine"), session("s2", "Lower", 1, "Leg press")] };
const training = { program, overrides: [], workouts: [
  { id: "w0", program_id: "p", session_id: "s1", session_name: "Upper", status: "done", performed_on: "2026-12-15" },
  { id: "w1", program_id: "p", session_id: "s2", session_name: "Lower", status: "done", performed_on: "2026-12-17" }],
  sets: [[24, 8], [22, 10]].map(([load, reps], i) => ({ id: i, workout_id: "w0", exercise_name: "Panca piana manubri", set_index: i, load, reps, kind: "work", done_at: "x" })) };
const ctx = { plan: { content }, times: {}, training, today, now: new Date("2026-12-22T15:30:00") };

describe("chiedi (atleta): risposte", () => {
  it("trova i nomi al singolare e al plurale, senza parole a metà", () => {
    expect(nameMatches("Uova di gallina", "uovo")).toBe(true);
    expect(nameMatches("Mele fresche", "mela")).toBe(true);
    expect(nameMatches("Melanzane", "mela")).toBe(false);
    expect(nameMatches("Cotonno", "tonno")).toBe(false);
    expect(nameMatches("Riso basmati", "")).toBe(false);
  });
  it("pasto per nome, prossimo e tutto il giorno", () => {
    const dinner = answerMeal({ day: today, meal: "cena" }, ctx, []);
    expect(dinner.rows[0]).toEqual({ label: "Merluzzo", value: "200 g", sub: "oppure Uova 2 pezzi" });
    expect(dinner.rows.at(-1).value).toContain("600 kcal");
    expect(answerMeal({ day: today, meal: "next" }, ctx, []).how).toMatch(/^Cena di oggi/);
    expect(answerMeal({ day: today, meal: "next" }, { ...ctx, now: new Date("2026-12-22T23:30:00") }, []).how).toMatch(/^Colazione di domani/);
    expect(answerMeal({ day: today, meal: null }, ctx, []).rows).toHaveLength(3);
    expect(answerMeal({ day: today, meal: "brunch" }, ctx, []).text).toContain("Colazione, Pranzo, Cena");
    expect(answerMeal({ day: today, meal: null }, { ...ctx, plan: null }, []).text).toMatch(/piano/);
  });
  it("totali: il pranzo saltato non conta e il resto è quello che manca al piano", () => {
    const logs = [{ kind: "meal", item_key: "m2", status: "skipped", choices: {} }];
    const r = answerTotals({ day: today }, ctx, logs);
    expect(r.rows[2]).toMatchObject({ label: "Proteine", value: "20 su 105 g", sub: "ne restano 85", share: 20 / 105 });
    expect(answerTotals({ day: "2026-12-23" }, ctx, []).rows[0].value).toBe("1700 kcal");
  });
  it("allenamento: oggi, domani, prossimo e per muscolo", () => {
    expect(answerTraining({ day: today }, ctx).how).toBe("Upper · oggi");
    expect(answerTraining({ day: "2026-12-23" }, ctx).text).toMatch(/^Riposo\. La prossima è Lower/);
    expect(answerTraining({ day: "2026-12-17" }, ctx)).toMatchObject({ text: "Hai fatto Lower.", links: [{ to: "/allenamento/registro/w1" }] });
    expect(answerTraining({ day: null, muscle: "Quadricipiti" }, ctx, new Map([["x-Leg press", "Quadricipiti"]])).rows[0].sub).toBe("Leg press");
    expect(answerTraining({ day: null }, { ...ctx, training: {} }).text).toMatch(/scheda/);
  });
  it("esercizio: ultima volta, record e scheda", () => {
    const r = answerExercise({ exercise: "panca manubri" }, ctx);
    expect(r.how).toBe("Panca piana manubri");
    expect(r.rows[0]).toMatchObject({ label: "Ultima volta", sub: "24 kg × 8, 22 kg × 10" });
    expect(r.rows.find(x => x.label === "Carico più alto").value).toBe("24 kg × 8");
    expect(answerExercise({ exercise: "stacco" }, ctx).text).toMatch(/Non trovo/);
  });
  it("alimento nel piano e alternative già scritte", () => {
    const hit = findInPlan(content, content.dayTypes[0], { food: "pasta" });
    expect(hit).toMatchObject({ grams: 90, meal: { key: "m2" } });
    expect(planAlternatives(hit)).toEqual([{ label: "Riso basmati", value: "90 g" }]);
    expect(inPlanRows(content, "uovo")).toEqual([{ label: "Cena: Uova", value: "2 pezzi", sub: "alternativa" }]);
    expect(findInPlan(content, null, { food: "pizza" })).toBeNull();
    expect(foodRows({ kcal: 89, carbs_g: 22.8, protein_g: 1.1, fat_g: null }, 150).map(r => r.value)).toEqual(["134 kcal", "34,2 g", "1,7 g", "—"]);
  });
  it("cosa manca e dati propri", () => {
    expect(answerTodo({ items: [{ done: true }, { title: "Cena", kind: "meal", time: "20:00", detail: "x", to: "/a" }] }, null).rows).toHaveLength(1);
    expect(answerTodo({ items: [] }, null).text).toMatch(/tutto/);
    const query = { metrics: ["weight"], by: "athlete", agg: null, from: "2026-12-21", to: today, compare: { from: "2026-12-14", to: "2026-12-20" } };
    expect(ownRows(query, { rows: [{ values: [73, 72.4, -0.6] }] })[0]).toEqual({ label: "Peso al risveglio", value: "72,4 kg", sub: "14–20 dic: 73 kg · differenza -0,6 kg" });
  });
});
