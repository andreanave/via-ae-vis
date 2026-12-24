// Catalogo esercizi a due livelli, attrezzo, ricerca e doppioni (Nave 10/12).
import { describe, expect, it } from "vitest";
import { AREAS, duplicatePairs, equipmentOf, filterExercises, searchExercises, sections, similarExercises, sortExercises } from "../src/lib/exerciseCatalog.js";
import { MUSCLE_GROUPS } from "../src/lib/programEdit.js";

const list = [
  { id: "1", name: "Ab-roller", muscle_group: "Addominali", bodyweight: true },
  { id: "2", name: "Affondi camminati", muscle_group: null },
  { id: "3", name: "Affondi in camminata", muscle_group: "Quadricipiti" },
  { id: "4", name: "Calf-raise alla leg-press orizzontale", muscle_group: "Polpacci", video_url: "https://x" },
  { id: "5", name: "Crunch al cavo", muscle_group: "Addominali" },
  { id: "6", name: "Seal-row con bilanciere sagomato", muscle_group: "Upper-back" },
];

describe("catalogo esercizi", () => {
  it("le zone coprono tutti i 18 gruppi una volta sola", () => {
    const all = AREAS.flatMap(a => a.groups);
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual([...MUSCLE_GROUPS].sort());
  });
  it("ricerca senza accenti e trattini, anche per gruppo e attrezzo", () => {
    expect(searchExercises(list, "leg press").map(e => e.id)).toEqual(["4"]);
    expect(searchExercises(list, "addominali cavo").map(e => e.id)).toEqual(["5"]);
    expect(searchExercises(list, "bilanciere").map(e => e.id)).toEqual(["6"]);
  });
  it("attrezzo dedotto dal nome quando non è salvato", () => {
    expect(equipmentOf(list[0])).toBe("Corpo libero");
    expect(equipmentOf(list[3])).toBe("Macchina");
    expect(equipmentOf({ name: "Curl", equipment: "Manubri" })).toBe("Manubri");
  });
  it("filtri per zona, gruppo, attrezzo e video", () => {
    expect(filterExercises(list, { area: "Core" }).map(e => e.id)).toEqual(["1", "5"]);
    expect(filterExercises(list, { area: "Core", equipment: "Cavi" }).map(e => e.id)).toEqual(["5"]);
    expect(filterExercises(list, { video: "si" }).map(e => e.id)).toEqual(["4"]);
    expect(filterExercises(list, { video: "no" }).map(e => e.id)).not.toContain("4");
    expect(filterExercises(list, { group: "Senza gruppo" }).map(e => e.id)).toEqual(["2"]);
  });
  it("ordinati per zona e gruppo, in sezioni", () => {
    const s = sections(sortExercises(list, "gruppo"));
    expect(s.map(([g]) => g)).toEqual(["Quadricipiti", "Polpacci", "Upper-back", "Addominali", "Senza gruppo"]);
  });
  it("trova i doppioni probabili", () => {
    expect(similarExercises(list, "Affondi camminati", "2").map(e => e.id)).toEqual(["3"]);
    expect(duplicatePairs(list).map(([a, b]) => [a.id, b.id])).toEqual([["2", "3"]]);
    expect(similarExercises(list, "Crunch al cavo basso")).toEqual([]);
  });
});
