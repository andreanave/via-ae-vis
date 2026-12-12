// Attrezzatura delle palestre (Nave 12/12): gli esercizi si filtrano da ciò che c'è in palestra o nella home gym.
import { describe, expect, it } from "vitest";
import { availability, availabilityMap, needsOf, usedByCatalog } from "../src/lib/gymEquipment.js";
import { AREAS } from "../src/lib/exerciseCatalog.js";

const ex = (id, name, equipment = null, extra = {}) => ({ id, name, equipment, ...extra });
const rs = { equipment: new Set(["cavi", "manubri", "panca", "bilanciere", "rack", "hack_squat"]), marks: new Map() };
const casa = { equipment: new Set(["manubri", "elastici"]), marks: new Map() };

describe("cosa serve a un esercizio", () => {
  it("dal nome e dall'attrezzo", () => {
    expect(needsOf(ex("a", "Alzate laterali su panca ai cavi doppi", "Cavi")).sort()).toEqual(["cavi", "panca"]);
    expect(needsOf(ex("b", "Hack squat", "Macchina"))).toEqual(["hack_squat"]);
    expect(needsOf(ex("c", "Squat con bilanciere", "Bilanciere")).sort()).toEqual(["bilanciere", "rack"]);
    expect(needsOf(ex("d", "Lat-machine con sbarra in presa prona larga", "Macchina"))).toEqual(["lat_machine"]);
    expect(needsOf(ex("e", "Trazioni alla sbarra presa neutra", "Corpo libero"))).toEqual(["sbarra"]);
    expect(needsOf(ex("f", "Plank", "Corpo libero"))).toEqual([]);
    expect(needsOf(ex("g", "Calf-raise alla leg-press orizzontale", "Macchina"))).toEqual(["leg_press"]);
  });
  it("macchine di marca che non si capiscono: da segnare a mano", () => {
    expect(needsOf(ex("h", "Pull-down sagittale unilaterale con maniglia", "Macchina"))).toBeNull();
    expect(needsOf(ex("i", "Stacco rumeno"))).toBeNull();
  });
  it("quello scelto dal coach vince", () => {
    expect(needsOf(ex("j", "Pull-down sagittale", "Macchina", { needs: ["lat_machine"] }))).toEqual(["lat_machine"]);
  });
});

describe("si può fare in palestra?", () => {
  it("con i cavi si fanno tutti gli esercizi ai cavi, l'hack squat solo con la macchina", () => {
    expect(availability(rs, ex("a", "Chest-supported rear-delt-flyes ai cavi doppi", "Cavi")).status).toBe("si");
    expect(availability(rs, ex("b", "Alzate a Y su panca 45° con manubri", "Manubri")).status).toBe("si");
    expect(availability(rs, ex("c", "Hack squat", "Macchina")).status).toBe("si");
    expect(availability(casa, ex("c", "Hack squat", "Macchina"))).toEqual({ status: "no", missing: ["hack_squat"], by: "attrezzi" });
  });
  it("il rematore basso si fa anche ai cavi regolabili", () => {
    expect(availability(rs, ex("p", "Pulley presa stretta", "Cavi")).status).toBe("si");
  });
  it("home gym: manubri sì, panca no", () => {
    expect(availability(casa, ex("m", "Curl con manubri", "Manubri")).status).toBe("si");
    expect(availability(casa, ex("n", "Spinte su panca 30° con manubri", "Manubri")).missing).toEqual(["panca"]);
  });
  it("il segno sull'esercizio vince sull'attrezzatura", () => {
    const g = { ...casa, marks: new Map([["c", true]]) };
    expect(availability(g, ex("c", "Hack squat", "Macchina"))).toEqual({ status: "si", missing: [], by: "segno" });
  });
  it("palestra senza attrezzatura segnata o esercizio illeggibile: non si sa", () => {
    expect(availability({ equipment: new Set(), marks: new Map() }, ex("a", "Curl", "Manubri")).status).toBe("");
    expect(availability(rs, ex("h", "Nautilus Nitro EVO", "Macchina")).status).toBe("");
  });
  it("mappa per la scheda e conteggi per il catalogo", () => {
    const cat = [ex("a", "Curl con manubri", "Manubri"), ex("c", "Hack squat", "Macchina"), ex("h", "Nautilus", "Macchina")];
    expect([...availabilityMap(cat, casa)]).toEqual([["a", true], ["c", false]]);
    expect(usedByCatalog(cat).get("manubri")).toBe(1);
  });
});

describe("zone del corpo", () => {
  it("Petto e Spalle sono divise", () => {
    expect(AREAS.find(a => a.name === "Petto").groups).toEqual(["Pettorali"]);
    expect(AREAS.find(a => a.name === "Spalle").groups).toEqual(["Deltoidi"]);
  });
});
