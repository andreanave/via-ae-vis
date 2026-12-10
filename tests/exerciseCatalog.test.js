import { describe, expect, it } from "vitest";
import { MUSCLE_GROUPS } from "../src/lib/programEdit.js";
import { MUSCLE_AREAS, areaOf, catalogSections, equipmentOf, filterCatalog, guessEquipment } from "../src/lib/exerciseCatalog.js";

const list = [
  { name: "Pull-down sagittale unilaterale con maniglia", muscle_group: "Dorsali" },
  { name: "Crunch al cavo", muscle_group: "Addominali" },
  { name: "Ab-roller", muscle_group: "Addominali", bodyweight: true },
  { name: "Curl con manubri", muscle_group: "Bicipiti" },
  { name: "Squat con bilanciere", muscle_group: "Quadricipiti", equipment: "Bilanciere" },
  { name: "Affondi camminati" },
];

describe("catalogo esercizi (Nave 10/12)", () => {
  it("ogni gruppo muscolare sta in una e una sola zona", () => {
    const all = MUSCLE_AREAS.flatMap(([, gs]) => gs);
    expect(all.sort()).toEqual([...MUSCLE_GROUPS].sort());
    expect(areaOf("Glutei")).toBe("Gambe");
  });

  it("ricava l'attrezzo dal nome se non è scritto", () => {
    expect(guessEquipment("Crunch al cavo")).toBe("Cavi");
    expect(guessEquipment("Curl con manubri")).toBe("Manubri");
    expect(guessEquipment("Leg press orizzontale")).toBe("Macchina");
    expect(equipmentOf(list[2])).toBe("Corpo libero");
    expect(equipmentOf(list[4])).toBe("Bilanciere");
  });

  it("cerca senza accenti né trattini, su nome, gruppo e attrezzo, e filtra per zona e attrezzo", () => {
    expect(filterCatalog(list, { query: "pull down" }).map(e => e.name)).toEqual([list[0].name]);
    expect(filterCatalog(list, { query: "addominali cavo" }).map(e => e.name)).toEqual(["Crunch al cavo"]);
    expect(filterCatalog(list, { area: "Core" })).toHaveLength(2);
    expect(filterCatalog(list, { area: "Core", equipment: "Corpo libero" }).map(e => e.name)).toEqual(["Ab-roller"]);
    expect(filterCatalog(list, { group: "Bicipiti" })).toHaveLength(1);
  });

  it("sezioni nell'ordine dei gruppi, senza gruppo in fondo", () => {
    expect(catalogSections(list).map(([g]) => g)).toEqual(["Addominali", "Bicipiti", "Dorsali", "Quadricipiti", "Senza gruppo"]);
  });
});
