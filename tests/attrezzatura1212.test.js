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
    expect(needsOf(ex("g", "Calf-raise alla leg-press orizzontale", "Macchina"))).toEqual(["pressa_orizzontale"]);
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

describe("attrezzatura vera della RS Fitness (Nave 14/12)", () => {
  const rsVera = { equipment: new Set(["tapis_roulant", "ellittica", "cyclette", "leg_press", "calf_machine", "pressa_orizzontale",
    "leg_extension", "leg_curl", "adductor", "abductor", "panca_romana", "seal_row", "hip_thrust_bench", "glute_machine", "multipower",
    "lat_machine", "cavo_alto", "pulley", "cavi", "chest_press", "shoulder_press", "panca_piana", "incline_press", "rack", "panca",
    "bilanciere", "row_machine", "kettlebell", "high_row", "sit_up_board", "crunch_board", "manubri", "sbarra"]), marks: new Map() };
  it("macchine nuove riconosciute dal nome", () => {
    expect(needsOf(ex("a", "Seal-row con bilanciere sagomato", "Bilanciere")).sort()).toEqual(["bilanciere", "seal_row"]);
    expect(needsOf(ex("b", "High row convergente", "Macchina"))).toEqual(["high_row"]);
    expect(needsOf(ex("c", "Curl unilaterale con maniglia al cavo alto", "Cavi"))).toEqual(["cavo_alto"]);
    expect(needsOf(ex("d", "Hammer-curl con corda al cavo basso", "Cavi"))).toEqual(["pulley"]);
    expect(needsOf(ex("e", "Tapis roulant in salita", "Altro"))).toEqual(["tapis_roulant"]);
    expect(needsOf(ex("f", "Panca piana con bilanciere", "Bilanciere")).sort()).toEqual(["bilanciere", "panca_piana", "rack"]);
    expect(needsOf(ex("g", "Sit-up su panca", "Corpo libero"))).toEqual(["sit_up_board"]);
    expect(needsOf(ex("h", "Calf in piedi", "Macchina"))).toEqual(["calf_machine"]);
  });
  it("sit-up a terra e calf con i manubri non chiedono macchine", () => {
    expect(needsOf(ex("a", "Sit-up a terra", "Corpo libero"))).toEqual([]);
    expect(needsOf(ex("b", "Calf raise in piedi con manubri", "Manubri"))).toEqual(["manubri"]);
  });
  it("niente hack squat né pectoral alla RS", () => {
    expect(availability(rsVera, ex("h", "Hack squat", "Macchina")).status).toBe("no");
    expect(availability(rsVera, ex("p", "Pectoral machine", "Macchina")).status).toBe("no");
    expect(availability(rsVera, ex("s", "Squat bulgaro al multipower", "Multipower")).status).toBe("si");
  });
  it("la croce cavi basta per cavo alto e cavo basso", () => {
    const croce = { equipment: new Set(["cavi"]), marks: new Map() };
    expect(availability(croce, ex("c", "Curl al cavo alto", "Cavi")).status).toBe("si");
    expect(availability(croce, ex("d", "Curl al cavo basso", "Cavi")).status).toBe("si");
  });
});

describe("zone del corpo", () => {
  it("Petto e Spalle sono divise", () => {
    expect(AREAS.find(a => a.name === "Petto").groups).toEqual(["Pettorali"]);
    expect(AREAS.find(a => a.name === "Spalle").groups).toEqual(["Deltoide frontale", "Deltoide laterale", "Deltoide posteriore"]);
    expect(AREAS.find(a => a.name === "Core").groups).toEqual(["Addominali"]);
  });
});
