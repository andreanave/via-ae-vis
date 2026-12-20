import { describe, expect, it } from "vitest";
import { addBonusItem, bonusExercises, bonusItems, DEFAULT_BONUS_REST } from "../src/lib/bonusSession.js";

const program = { sessions: [{ exercises: [{ id: "e1", name: "Panca piana", sets: 4, reps: "6-8", rir: "1", rest_seconds: 150, exercise_id: "x1" }] }] };

describe("allenamento bonus come seduta", () => {
  it("prende recupero e indicazioni dalla scheda se l'esercizio c'è, altrimenti 90 s", () => {
    const w = { exercise_notes: { _bonus: [{ name: "Panca piana", sets: 4 }, { name: "Curl ai cavi", sets: 3 }] } };
    const [a, b] = bonusExercises(w, {}, program);
    expect(a).toMatchObject({ bonus: true, name: "Panca piana", sets: 4, rest_seconds: 150, reps: "6-8", exercise_id: "x1" });
    expect(b).toMatchObject({ name: "Curl ai cavi", sets: 3, rest_seconds: DEFAULT_BONUS_REST, reps: "" });
    expect(a.id).not.toBe(b.id);
  });
  it("legge i bonus iniziati prima (ordine e serie già scritte)", () => {
    const w = { exercise_notes: { order: ["Dip"] } };
    const sets = { s1: { exercise_name: "Dip", set_index: 0 }, s2: { exercise_name: "Dip", set_index: 1 } };
    expect(bonusItems(w, sets)).toEqual([{ name: "Dip", sets: 2 }]);
  });
  it("aggiunge un esercizio una volta sola, con le serie della scheda", () => {
    const w = { exercise_notes: { _bonus: [] } };
    const list = addBonusItem(w, {}, { name: "Panca piana", exercise_id: "x1" }, program);
    expect(list).toEqual([{ name: "Panca piana", exercise_id: "x1", bodyweight: false, sets: 4 }]);
    expect(addBonusItem({ exercise_notes: { _bonus: list } }, {}, { name: "panca piana " }, program)).toHaveLength(1);
  });
});
