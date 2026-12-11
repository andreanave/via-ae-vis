// Avvio di un nuovo atleta: passi, risposte obbligatorie e dati che dal questionario entrano nell'app.
import { describe, expect, it } from "vitest";
import { BASE_FORM, answerText, answeredCount, dietNotesFrom, isShown, missingRequired, newQuestionKey, questionsOf, setupSteps, timesFrom, weightFrom, withIntakeTimes } from "../src/lib/intake.js";
import { variantsOf } from "../src/lib/dayVariants.js";

// Un questionario con le domande sull'alimentazione (il coach le può aggiungere al suo).
const DIET_FORM = { sections: [{ title: "Alimentazione", questions: [
  { key: "lactose", label: "Lattosio", type: "yesno", maps_to: "lactose" },
  { key: "allergens", label: "Allergie", type: "multi", maps_to: "allergens" },
  { key: "diet_other", label: "Altro", type: "long", maps_to: "diet_other" },
  { key: "goal", label: "Obiettivo", type: "text", required: true },
] }] };

describe("questionario di partenza", () => {
  it("ha chiavi uniche e le domande che portano i dati nell'app", () => {
    const keys = questionsOf(BASE_FORM).map(q => q.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(questionsOf(BASE_FORM).filter(q => q.maps_to).map(q => q.maps_to)).toEqual(expect.arrayContaining(["weight", "time_wake", "time_bed", "time_training", "other_days"]));
    // Le domande che dipendono da un'altra puntano a una domanda che c'è, e prima di loro.
    for (const q of questionsOf(BASE_FORM).filter(x => x.show_if)) expect(keys.indexOf(q.show_if.key)).toBeLessThan(keys.indexOf(q.key));
  });

  it("è la scheda di Nave: introduzione, nessuna domanda obbligatoria, la data di oggi già scritta", () => {
    expect(BASE_FORM.sections.map(s => s.title)).toEqual(["Informazioni generali", "Sfera personale", "Lavoro", "Obiettivi", "Allenamento",
      "Salute", "Sonno e stress", "Alimentazione", "Orari", "Per finire"]);
    expect(BASE_FORM.sections[0].intro).toMatch(/^Nel seguente questionario anamnestico/);
    expect(missingRequired(BASE_FORM, {})).toEqual([]);
    expect(questionsOf(BASE_FORM).find(q => q.key === "date").auto).toBe("today");
  });

  it("segnala le obbligatorie senza risposta", () => {
    expect(missingRequired(DIET_FORM, { lactose: "no" }).map(q => q.key)).toEqual(["goal"]);
    expect(missingRequired(DIET_FORM, { goal: "x" })).toEqual([]);
  });

  it("domande che compaiono solo con una risposta: fumo, alcol, occupazione, turni", () => {
    const q = k => questionsOf(BASE_FORM).find(x => x.key === k);
    expect(isShown(q("smoke_what"), {})).toBe(false);
    expect(isShown(q("smoke_what"), { smoke: "yes" })).toBe(true);
    // Astemio: si chiede cosa beve solo a chi NON è astemio.
    expect(isShown(q("alcohol_what"), { teetotal: "yes" })).toBe(false);
    expect(isShown(q("alcohol_what"), { teetotal: "no" })).toBe(true);
    expect(isShown(q("occupation_other"), { occupation: "Lavoro" })).toBe(false);
    expect(isShown(q("occupation_other"), { occupation: "Altro" })).toBe(true);
    expect(isShown(q("other_days_training"), { other_days: [] })).toBe(false);
    expect(isShown(q("other_days_training"), { other_days: ["Sabato"] })).toBe(true);
    expect(isShown(q("shifts_what"), { shifts: "yes" })).toBe(true);
    // Le nascoste non contano nel totale.
    const a = answeredCount(BASE_FORM, {}).total, b = answeredCount(BASE_FORM, { smoke: "yes" }).total;
    expect(b).toBe(a + 1);
  });

  it("chiave nuova leggibile e mai doppia", () => {
    expect(newQuestionKey(BASE_FORM, "Peso di oggi")).toBe("peso_di_oggi");
    expect(newQuestionKey(BASE_FORM, "Lavoro?")).toBe("lavoro");
    expect(newQuestionKey(BASE_FORM, "city")).toBe("city_2");
  });
});

describe("dalle risposte all'app", () => {
  it("intolleranze e allergie nei codici dell'alimentazione", () => {
    expect(dietNotesFrom(DIET_FORM, { lactose: "yes", allergens: ["Frutta a guscio", "Uova", "Boh"], diet_other: "  niente funghi " }))
      .toEqual({ lactose_intolerant: true, allergens: ["frutta_a_guscio", "uova"], other: "niente funghi" });
    expect(dietNotesFrom(DIET_FORM, {})).toEqual({ lactose_intolerant: false, allergens: [], other: null });
    expect(dietNotesFrom(BASE_FORM, { lactose: "yes" })).toMatchObject({ lactose_intolerant: true });
    expect(dietNotesFrom({ sections: [{ title: "x", questions: [{ key: "a", label: "a", type: "text" }] }] }, {})).toBeNull();
  });

  it("peso con la virgola, fuori scala scartato", () => {
    expect(weightFrom(BASE_FORM, { weight: "78,45" })).toBe(78.5);
    expect(weightFrom(BASE_FORM, { weight: "7" })).toBeNull();
    expect(weightFrom(BASE_FORM, {})).toBeNull();
  });

  it("orari della scheda negli orari della giornata, senza toccare quelli già scelti", () => {
    const answers = { wake_time: "06:30", bed_time: "23:00", breakfast_time: "07:00", lunch_time: "13:30", dinner_time: "20:00",
      training_time: "19:00", other_days: ["Sabato"], other_days_training: "09:30", shifts: "no" };
    const found = timesFrom(BASE_FORM, answers);
    expect(found.base).toEqual({ "checkin:morning": "06:30", "checkin:evening": "22:30", "pref:dormire": "23:00", "slot:colazione": "07:00",
      "slot:pranzo": "13:30", "slot:cena": "20:00", training: "19:00" });
    expect(found.variant).toMatchObject({ kind: "days", name: "Sabato", days: [6], times: { training: "09:30" } });
    const out = withIntakeTimes({ training: "18:00", "meal:pranzo": "12:45" }, found);
    expect(out.training).toBe("18:00");
    expect(out["slot:pranzo"]).toBe("13:30");
    expect(variantsOf(out)).toHaveLength(1);
    // Una variante già fatta dall'atleta non si raddoppia.
    expect(variantsOf(withIntakeTimes(out, found))).toHaveLength(1);
    // Giorni diversi senza orario: niente variante (lo racconta nella risposta lunga).
    expect(timesFrom(BASE_FORM, { other_days: ["Sabato", "Domenica"] }).variant).toBeNull();
  });

  it("testo delle risposte per il coach", () => {
    expect(answerText({ type: "yesno" }, "no")).toBe("No");
    expect(answerText({ type: "multi" }, ["Casa", "Palestra"])).toBe("Casa, Palestra");
    expect(answerText({ type: "scale" }, 4)).toBe("4 su 5");
    expect(answerText({ type: "number", unit: "cm" }, "180")).toBe("180 cm");
    expect(answerText({ type: "text" }, "")).toBe("");
  });
});

describe("passi dell'avvio", () => {
  const all = ["training", "nutrition", "checkin"];
  it("atleta nuovo: tocca al coach mandare la scheda, 0 di 4", () => {
    const s = setupSteps({ modules: all });
    expect(s.steps.map(x => x.key)).toEqual(["intake", "checkin", "diet", "training", "appointment"]);
    expect(s.steps[0].state).toBe("coach");
    expect([s.done, s.total]).toEqual([0, 4]);
  });

  it("scheda mandata: tocca all'atleta; compilata e check-in scelto: 2 di 4", () => {
    expect(setupSteps({ modules: all, intake: { status: "sent" } }).steps[0].state).toBe("athlete");
    const s = setupSteps({ modules: all, intake: { status: "done" }, hasCheckin: true });
    expect([s.done, s.total]).toEqual([2, 4]);
  });

  it("solo nutrizione e check-in (come Vals): niente passo allenamento; l'appuntamento non conta", () => {
    const s = setupSteps({ modules: ["nutrition", "checkin"], intake: { status: "done" }, hasCheckin: true, hasPlan: true, hasAppointment: true });
    expect(s.steps.map(x => x.key)).not.toContain("training");
    expect([s.done, s.total]).toEqual([3, 3]);
  });
});
