// Comunicati (chi l'ha letto, a chi va), fissati dal coach, segni dei cambi sui grafici, confronto tra settimane.
import { describe, expect, it } from "vitest";
import { pinnedByCoach, readCounts, readLabel, recipients } from "../src/lib/announcements.js";
import { changeLabel, placeChanges } from "../src/lib/planChanges.js";
import { cleanOptions, pollTally, votesLabel } from "../src/lib/poll.js";
import { sinceVisit, visitLabel } from "../src/lib/sinceVisit.js";
import { queueLabel, reviewQueue } from "../src/lib/checkinReview.js";
import { newsItem, pendingNews, programDiff } from "../src/lib/whatsNew.js";
import { compareWeeks, diffLabel } from "../src/lib/weekCompare.js";
import { FIELD_BY_KEY } from "../src/lib/checkinFields.js";

describe("comunicati", () => {
  it("conta chi l'ha letto e chi no", () => {
    const [a] = readCounts([{ id: "x" }], [
      { announcement_id: "x", care_link_id: "l1", read_at: "2026-12-11T10:00:00Z" },
      { announcement_id: "x", care_link_id: "l2", read_at: null },
      { announcement_id: "y", care_link_id: "l3", read_at: null },
    ]);
    expect(a.total).toBe(2);
    expect(a.read.map(r => r.linkId)).toEqual(["l1"]);
    expect(readLabel(a)).toBe("Letto da 1 su 2");
    expect(readLabel({ total: 2, read: [] })).toBe("Non ancora letto");
    expect(readLabel({ total: 3, read: [1, 2, 3] })).toBe("Letto da tutti e 3");
  });

  it("a chi va: tutti, un gruppo (solo atleti ancora seguiti) o scelti a mano", () => {
    const links = [{ linkId: "l1" }, { linkId: "l2" }];
    const groups = [{ id: "g", links: ["l2", "vecchio"] }];
    expect(recipients({ kind: "all" }, links, groups)).toBeNull();
    expect(recipients({ kind: "group", id: "g" }, links, groups)).toEqual(["l2"]);
    expect(recipients({ kind: "pick", ids: ["l1", "l1"] }, links, groups)).toEqual(["l1"]);
  });

  it("in Home solo i messaggi fissati dal coach, non quelli che l'atleta ha fissato per sé", () => {
    const links = [{ id: "l1", professional_id: "c" }];
    const out = pinnedByCoach([
      { id: 1, care_link_id: "l1", pinned_at: "2026-12-10", pinned_by: "c" },
      { id: 2, care_link_id: "l1", pinned_at: "2026-12-11", pinned_by: "atleta" },
      { id: 3, care_link_id: "l1", pinned_at: "2026-12-11", pinned_by: "c" },
    ], links);
    expect(out.map(m => m.id)).toEqual([3, 1]);
  });
});

describe("segni dei cambi sui grafici", () => {
  const rows = ["2026-11-22", "2026-11-29", "2026-12-06"].map(weekEnd => ({ weekEnd }));
  it("mette ogni cambio fra i punti settimanali giusti e unisce quelli dello stesso giorno", () => {
    const marks = placeChanges([
      { area: "training", kind: "new", title: "Upper/Lower", changed_on: "2026-11-29" },
      { area: "nutrition", kind: "new", title: "Dieta v2", changed_on: "2026-12-02" },
      { area: "training", kind: "exercises", title: "Upper/Lower", changed_on: "2026-12-02" },
      { area: "training", kind: "exercises", title: "Altra", changed_on: "2026-12-02" },
      { area: "nutrition", kind: "new", changed_on: "2026-10-01" },
    ], rows);
    expect(marks).toHaveLength(3);
    expect(marks[0]).toMatchObject({ area: "training", day: "2026-11-29", pos: 1 });
    expect(marks[1].area).toBe("nutrition");
    expect(marks[1].pos).toBeCloseTo(1 + 3 / 7);
    expect(marks[2].items).toHaveLength(2);
  });
  it("etichette leggibili", () => {
    expect(changeLabel({ area: "nutrition", kind: "new", title: "Dieta v2" })).toBe("Dieta nuova · Dieta v2");
    expect(changeLabel({ area: "training", kind: "exercises", title: "" })).toBe("Scheda: esercizi cambiati");
  });
});

describe("confronto tra due settimane", () => {
  it("usa i valori confermati, calcola la differenza e affianca i testi", () => {
    const byDay = {
      "2026-12-08": { morning: { values: { weight: { v: 80.4 } } } },
      "2026-12-09": { morning: { values: { weight: { v: 80.0 } } } },
    };
    const weeklies = [
      { week_end: "2026-12-06", status: "confirmed", snapshot: { weight: { value: 81, origin: "computed", count: 5 } }, answers: { nutrition_notes: "Fame la sera" } },
      { week_end: "2026-12-13", status: "draft", answers: {} },
    ];
    const r = compareWeeks({ keys: ["weight", "nutrition_notes"], byDay, weeklies, a: "2026-12-06", b: "2026-12-13" });
    expect(r.numeric[0].a.value).toBe(81);
    expect(r.numeric[0].b.value).toBeCloseTo(80.2);
    expect(r.numeric[0].diff).toBeCloseTo(-0.8);
    expect(diffLabel(r.numeric[0].diff, FIELD_BY_KEY.weight)).toBe("−0,8");
    expect(r.texts[0]).toMatchObject({ a: "Fame la sera", b: null });
    expect(r.status).toEqual({ a: "confirmed", b: "draft" });
    expect(diffLabel(0, FIELD_BY_KEY.weight)).toBe("=");
    expect(diffLabel(2, FIELD_BY_KEY.steps)).toBe("+2");
  });
});

import { asideWeight, dataQuote } from "../src/lib/announcements.js";
import { buildWeekGrid, mondayOf, nudgeText, DEFAULT_NUDGE } from "../src/lib/weekGrid.js";
import { fromDay, groupNotesByMonth } from "../src/lib/datedNotes.js";

describe("quinto giro", () => {
  it("settimana degli atleti: sedute mancate, check-in e report, con il sollecito già scritto", () => {
    expect(mondayOf("2026-12-11")).toBe("2026-12-07"); // venerdì → lunedì
    expect(mondayOf("2026-12-13")).toBe("2026-12-07"); // domenica
    const athletes = [
      { id: "a", linkId: "la", full_name: "Anna", modules: ["training", "checkin"] },
      { id: "b", linkId: "lb", full_name: "Bruno", modules: ["nutrition", "checkin"] },
    ];
    const rows = buildWeekGrid({
      athletes, monday: "2026-12-07", today: "2026-12-11",
      programs: [{ athlete_id: "a", status: "active", training_weekdays: [1, 3, 5] }],
      workouts: [{ athlete_id: "a", performed_on: "2026-12-07", status: "done" }],
      entries: ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"].map(day => ({ athlete_id: "b", day, moment: "morning", status: "done" }))
        .concat([{ athlete_id: "a", day: "2026-12-07", moment: "evening", status: "done" }]),
      weeklies: [],
    });
    const [a, b] = rows;
    expect(a.planned).toBe(3);
    expect(a.done).toBe(1);
    // Mercoledì saltato; venerdì è oggi e non conta ancora.
    expect(a.missing).toEqual(["1 seduta", "i check-in di 3 giorni"]);
    expect(a.cells[4]).toMatchObject({ today: true, planned: true, workout: null });
    expect(b.missing).toEqual([]);
    expect(b.weekly).toBe("pending");
    expect(nudgeText(DEFAULT_NUDGE, "Anna", a.missing)).toBe("Ciao Anna, questa settimana mi mancano 1 seduta e i check-in di 3 giorni. Riesci a recuperare? Se c'è qualcosa che non va scrivimi pure.");
    // Settimana passata: il report non inviato manca.
    const past = buildWeekGrid({ athletes: [athletes[1]], monday: "2026-11-30", today: "2026-12-11", weeklies: [{ athlete_id: "b", week_end: "2026-12-06", status: "draft" }] });
    expect(past[0].weekly).toBe("draft");
    expect(past[0].missing).toContain("il report settimanale");
  });

  it("peso accanto alla chat e citazione di un dato", () => {
    const entries = [
      { day: "2026-12-01", values: { weight: { v: 72 } } }, { day: "2026-12-03", values: { weight: { v: 71.8 } } },
      { day: "2026-12-08", values: { weight: { v: 71.4 } } }, { day: "2026-12-10", values: { weight: { v: 71.2 } } },
      { day: "2026-12-10", values: { steps: { v: 9000 } } },
    ];
    const w = asideWeight(entries, "2026-12-11");
    expect(w.last).toEqual({ day: "2026-12-10", value: 71.2 });
    expect(w.avg7).toBe(71.3);
    expect(w.delta).toBe(-0.6);
    expect(dataQuote({ label: "Peso", value: 70.4, source: "report" })).toEqual({ type: "data", source: "report", label: "Peso", value: "70.4" });
  });

  it("note datate raggruppate per mese, dalla più recente", () => {
    const g = groupNotesByMonth([{ noted_on: "2026-11-20" }, { noted_on: "2026-12-02" }, { noted_on: "2026-12-09" }]);
    expect(g.map(x => [x.month, x.notes.length])).toEqual([["2026-12", 2], ["2026-11", 1]]);
    expect(g[0].label).toBe("Dicembre 2026");
    expect(fromDay("2026-12-11")).toBe("dall'11 dicembre");
    expect(fromDay("2026-12-10")).toBe("dal 10 dicembre");
  });
});

describe("novità dal coach", () => {
  it("mostra solo cambi non visti o con una nota nuova, recenti, dal più nuovo", () => {
    const list = pendingNews([
      { id: 1, changed_on: "2026-12-01", athlete_seen_at: "x", note: "", note_seen_at: null },
      { id: 2, changed_on: "2026-12-05", athlete_seen_at: null, note: "" },
      { id: 3, changed_on: "2026-12-02", athlete_seen_at: "x", note: "Nuova", note_seen_at: null },
      { id: 4, changed_on: "2026-09-01", athlete_seen_at: null, note: "" },
    ], "2026-12-11");
    expect(list.map(c => c.id)).toEqual([2, 3]);
  });
  it("confronta le schede per nome, senza doppioni", () => {
    expect(programDiff(["Panca piana", "Squat", "squat"], ["Squat", "Panca inclinata", "Panca inclinata"]))
      .toEqual({ added: ["Panca inclinata"], removed: ["Panca piana"] });
  });
  it("dà titolo, data e collegamento", () => {
    expect(newsItem({ area: "nutrition", title: "Dieta v2", changed_on: "2026-12-15" }, "2026-12-11"))
      .toMatchObject({ title: "Dieta nuova", when: "Vale dal 15 dicembre", to: "/alimentazione" });
    expect(newsItem({ area: "training", kind: "exercises", title: "Upper", changed_on: "2026-12-11" }, "2026-12-11"))
      .toMatchObject({ title: "Esercizi cambiati nella scheda", when: "Oggi", to: "/allenamento" });
  });
});

describe("rivedi i check-in", () => {
  const athletes = [{ id: "a", full_name: "Anna" }, { id: "b", full_name: "Bruno" }];
  const weeklies = [
    { id: 1, athlete_id: "a", week_end: "2026-12-06", confirmed_at: "2026-12-07T09:00:00Z" },
    { id: 2, athlete_id: "b", week_end: "2026-12-06", confirmed_at: "2026-12-06T20:00:00Z" },
    { id: 3, athlete_id: "x", week_end: "2026-12-06", confirmed_at: "2026-12-06T10:00:00Z" },
  ];
  it("dal più vecchio, senza i già rivisti e senza atleti non miei", () => {
    expect(reviewQueue(weeklies, new Set([1]), athletes).map(w => w.id)).toEqual([2]);
    expect(reviewQueue(weeklies, new Set([1]), athletes, true).map(w => [w.id, w.reviewed])).toEqual([[2, false], [1, true]]);
    expect(queueLabel(0, 5)).toBe("1 di 5");
  });
});

describe("dall'ultima visita", () => {
  const since = "2026-12-08T18:00:00Z";
  const workouts = [
    { id: "w1", performed_on: "2026-12-01", status: "done", session_name: "Upper", finished_at: "2026-12-01T19:00:00Z" },
    { id: "w2", performed_on: "2026-12-09", status: "done", session_name: "Upper", notes: "Spalla ok", finished_at: "2026-12-09T19:00:00Z" },
    { id: "w3", performed_on: "2026-12-10", status: "skipped", session_name: "Lower", notes: "Turno di notte", synced_at: "2026-12-10T08:00:00Z" },
  ];
  const sets = [
    { workout_id: "w1", exercise_name: "Panca", load: 60, reps: 8 },
    { workout_id: "w2", exercise_name: "Panca", load: 62.5, reps: 6 },
    { workout_id: "w2", exercise_name: "Panca", load: 70, reps: 2, kind: "warmup" },
    { workout_id: "w2", exercise_name: "Curl", load: 14, reps: 10, note: "Gomito fastidio" },
  ];
  const entries = [
    { day: "2026-12-07", values: { weight: { v: 70.8 } } },
    { day: "2026-12-10", values: { weight: { v: 70.3 } } },
  ];
  it("trova record, peso, note, sedute fatte e saltate", () => {
    const n = sinceVisit({ since, workouts, sets, entries, weeklies: [{ week_end: "2026-12-06", status: "confirmed", confirmed_at: "2026-12-09T08:00:00Z" }] });
    expect(n.done).toBe(1);
    expect(n.skipped).toEqual([{ day: "2026-12-10", name: "Lower", note: "Turno di notte" }]);
    expect(n.records).toEqual([{ name: "Panca", load: 62.5, reps: 6, day: "2026-12-09", before: 60 }]);
    expect(n.weight).toMatchObject({ from: 70.8, to: 70.3, diff: -0.5 });
    expect(n.notes.map(x => x.body)).toEqual(["Spalla ok", "Gomito fastidio"]);
    expect(n.checkins).toEqual(["2026-12-06"]);
    expect(n.empty).toBe(false);
  });
  it("niente prima visita; vuoto se non è successo niente", () => {
    expect(sinceVisit({ since: null })).toBeNull();
    expect(sinceVisit({ since: "2026-12-11T00:00:00Z", workouts, sets, entries }).empty).toBe(true);
  });
  it("dice quando", () => {
    const now = new Date("2026-12-11T10:00:00");
    expect(visitLabel(new Date("2026-12-10T18:20:00").toISOString(), now)).toBe("ieri alle 18:20");
    expect(visitLabel(new Date("2026-11-20T18:20:00").toISOString(), now)).toBe("20 novembre");
  });
});

describe("sondaggi della community", () => {
  it("conta voti, percentuali e il mio voto", () => {
    const t = pollTally(["9:00", "10:30", "17:00"], [{ option: 1, votes: 3 }, { option: 2, votes: 1 }], [1]);
    expect(t.total).toBe(4);
    expect(t.rows.map(r => [r.votes, r.pct, r.mine, r.lead])).toEqual([[0, 0, false, false], [3, 75, true, true], [1, 25, false, false]]);
    expect(votesLabel(1)).toBe("1 voto");
  });
  it("pulisce le risposte: niente vuote, niente doppioni, al massimo 6", () => {
    expect(cleanOptions([" Sì ", "", "sì", "No", "a", "b", "c", "d", "e"])).toEqual(["Sì", "No", "a", "b", "c", "d"]);
  });
});
