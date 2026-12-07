// Avvio di un nuovo atleta: passi, risposte obbligatorie e dati che dal questionario entrano nell'app.
import { describe, expect, it } from "vitest";
import { BASE_FORM, answerText, dietNotesFrom, missingRequired, newQuestionKey, questionsOf, setupSteps, weightFrom } from "../src/lib/intake.js";

describe("questionario di partenza", () => {
  it("ha chiavi uniche e le domande che portano i dati nell'app", () => {
    const keys = questionsOf(BASE_FORM).map(q => q.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(questionsOf(BASE_FORM).filter(q => q.maps_to).map(q => q.maps_to).sort()).toEqual(["allergens", "diet_other", "lactose", "weight"]);
  });

  it("segnala le obbligatorie senza risposta", () => {
    const left = missingRequired(BASE_FORM, { birth_date: "1990-01-01", height: "180" });
    expect(left.map(q => q.key)).toEqual(["weight", "goal", "training_years", "days_week", "injuries"]);
    expect(missingRequired(BASE_FORM, { where: [] }).some(q => q.key === "where")).toBe(false);
  });

  it("chiave nuova leggibile e mai doppia", () => {
    expect(newQuestionKey(BASE_FORM, "Peso di oggi")).toBe("peso_di_oggi");
    expect(newQuestionKey(BASE_FORM, "Lavoro?")).toBe("lavoro");
    expect(newQuestionKey(BASE_FORM, "job")).toBe("job_2");
  });
});

describe("dalle risposte all'app", () => {
  it("intolleranze e allergie nei codici dell'alimentazione", () => {
    expect(dietNotesFrom(BASE_FORM, { lactose: "yes", allergens: ["Frutta a guscio", "Uova", "Boh"], diet_other: "  niente funghi " }))
      .toEqual({ lactose_intolerant: true, allergens: ["frutta_a_guscio", "uova"], other: "niente funghi" });
    expect(dietNotesFrom(BASE_FORM, {})).toEqual({ lactose_intolerant: false, allergens: [], other: null });
    expect(dietNotesFrom({ sections: [{ title: "x", questions: [{ key: "a", label: "a", type: "text" }] }] }, {})).toBeNull();
  });

  it("peso con la virgola, fuori scala scartato", () => {
    expect(weightFrom(BASE_FORM, { weight: "78,45" })).toBe(78.5);
    expect(weightFrom(BASE_FORM, { weight: "7" })).toBeNull();
    expect(weightFrom(BASE_FORM, {})).toBeNull();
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
