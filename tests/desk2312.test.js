import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { exerciseCells } from "../src/lib/programEdit.js";
import { hourHeight } from "../src/features/coach/AgendaGrid.jsx";

describe("esercizi in colonne sul computer (23/12)", () => {
  it("una riga di serie: ogni valore nella sua colonna", () => {
    expect(exerciseCells({ sets: 4, reps: "6-8", rir: "1-1-0", tempo: "3-1-1-0", rest_seconds: 150, load: "Carico fisso" })).toEqual({
      method: "Carico fisso", rows: [{ sets: "4", reps: "6-8", load: "", rir: "1-1-0", tempo: "3-1-1-0" }], rest: "2' 30\"",
    });
  });
  it("top set e back-off: due righe con carico e approccio propri", () => {
    const c = exerciseCells({ sets: 3, reps: "5", rir: "1", set_details: [
      { row: 0, reps: "5", rir: "1", load: "100 kg" },
      { row: 1, reps: "8", rir: "2", load: "85 kg", approach: "Back-off carico" }, { row: 1, reps: "8", rir: "2", load: "85 kg", approach: "Back-off carico" },
    ] });
    expect(c.rows.map(r => [r.sets, r.reps, r.load, r.rir])).toEqual([["1", "5", "100 kg", "1"], ["2", "8", "85 kg", "2"]]);
    expect(c.method).toBe("Back-off carico");
  });
  it("esercizio appena creato: niente «undefined»", () => {
    expect(exerciseCells({})).toEqual({ method: "", rows: [{ sets: "1", reps: "—", load: "", rir: "", tempo: "" }], rest: "" });
  });
});

describe("agenda a tutta altezza", () => {
  it("le ore si allungano sullo schermo alto e restano leggibili su quello basso", () => {
    expect(hourHeight(633, 14)).toBe(48);
    expect(hourHeight(1300, 14)).toBe(69);
    expect(hourHeight(3000, 14)).toBe(84);
  });
});

describe("stile da computer", () => {
  const css = readFileSync(new URL("../src/styles/desk-2312.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  it("vale solo per coach e master: ogni regola parte da .shell.pro o html.pro-desk", () => {
    const own = [/^\.ios-row\.rir-cells/]; // solo nel riquadro dell'esercizio, che è del coach
    const selectors = [...css.matchAll(/([^{}]+)\{[^{}]*\}/g)].map(m => m[1].trim()).filter(s => !/^(from|to|@)/.test(s));
    expect(selectors.length).toBeGreaterThan(60);
    expect(selectors.filter(s => !/^(\.shell\.pro|html\.pro-desk)/.test(s) && !own.some(r => r.test(s)))).toEqual([]);
  });
  it("nessun colore scritto a mano, a parte le ombre: ogni studio usa i suoi", () => {
    expect(css.match(/#[0-9a-f]{3,8}(?=[\s;,)])/gi) || []).toEqual([]);
  });
});
