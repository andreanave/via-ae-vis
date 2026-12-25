import { describe, expect, it } from "vitest";
import { answer, formatValue, loadFor } from "../src/lib/askData.js";
import { titled } from "../src/lib/askMe.js";
import { linkExercises, newExercises, startChoices, toSessions } from "../src/lib/programImport.js";

// Finto client: applica i filtri usati da loadFor alle righe di prova.
const client = tables => ({
  from: table => {
    let rows = [...tables[table]];
    const q = {
      select: () => q,
      in: (c, ids) => { rows = rows.filter(r => ids.includes(r[c])); return q; },
      eq: (c, v) => { rows = rows.filter(r => r[c] === v); return q; },
      gte: (c, v) => { rows = rows.filter(r => r[c] >= v); return q; },
      lte: (c, v) => { rows = rows.filter(r => r[c] <= v); return q; },
      lt: (c, v) => { rows = rows.filter(r => r[c] < v); return q; },
      order: (c, o) => { rows.sort((a, b) => (a[c] < b[c] ? -1 : 1) * (o?.ascending === false ? -1 : 1)); return q; },
      limit: n => Promise.resolve({ data: rows.slice(0, n), error: null }),
      range: (a, b) => Promise.resolve({ data: rows.slice(a, b + 1), error: null }),
    };
    return q;
  },
});

describe("chiedi ai dati: giorni dall'ultima volta", () => {
  const today = "2026-12-24";
  const entry = (id, athlete_id, day, status = "done") => ({ id, athlete_id, day, moment: "morning", status, values: {} });
  const db = client({ daily_entries: [entry("1", "a", "2026-12-15"), entry("2", "b", "2026-06-07"), entry("3", "b", "2026-05-01"), entry("4", "c", "2026-12-20", "draft")] });
  const query = { metrics: ["last_checkin_days"], by: "athlete", from: "2026-12-18", to: today, compare: null, agg: null, filter: { op: ">=", value: 3 }, sort: "desc", limit: null };

  it("chi è fermo da mesi mostra i giorni veri, «Mai» solo chi non ne ha mai fatto uno", async () => {
    const people = [{ id: "a", name: "Anna" }, { id: "b", name: "Bea" }, { id: "c", name: "Carlo" }];
    const data = await loadFor(db, query, people.map(p => p.id), today);
    const r = answer(query, people, data, { today });
    expect(r.rows.map(x => [x.label, formatValue(x.values[0], r.columns[0], query)])).toEqual([["Carlo", "Mai"], ["Bea", "200"], ["Anna", "9"]]);
  });
});

it("i titoletti delle risposte compaiono solo con qualche riga sotto", () => {
  expect(titled("Le tue alternative", [])).toEqual([]);
  expect(titled("Nel tuo piano", [{ label: "Riso", value: "90 g" }])).toEqual([{ label: "Nel tuo piano", head: true }, { label: "Riso", value: "90 g" }]);
});

describe("scheda da foto: esercizi da aggiungere alla libreria", () => {
  const catalog = [{ id: "e1", name: "Panca piana con manubri", muscle_group: "Pettorali" }, { id: "e2", name: "Lat machine presa larga", muscle_group: "Dorsali" }];
  let n = 0;
  const blank = () => ({ id: `r${++n}`, name: "", exercise_id: null, set_details: [], load: "" });
  const ex = name => ({ name, superset: false, rows: [{ sets: 3, reps: "10" }], rest_seconds: null, approach: "", notes: "" });
  const read = () => toSessions({ name: "Prova", sessions: [{ name: "A", exercises: [ex("Panca manubri piana"), ex("Lat machine"), ex("Leg curl seduto"), ex("Trazioni")] }, { name: "B", exercises: [ex("leg curl seduto")] }] }, catalog, blank);

  it("una voce per nome, con i possibili doppioni da confermare", () => {
    const r = read();
    expect(r).toMatchObject({ matched: 1, total: 5 });
    expect(Object.values(r.renamed)).toEqual(["Panca manubri piana"]);
    expect(r.missing.map(m => [m.name, m.ids.length, m.similar.map(s => s.id)])).toEqual([["Lat machine", 1, ["e2"]], ["Leg curl seduto", 2, []], ["Trazioni", 1, []]]);
    expect(startChoices(r.missing)).toEqual({ "lat machine": "", "leg curl seduto": "add", trazioni: "add" });
    expect(r.missing[1].muscle_group).toBe("Ischiocrurali");
  });

  it("aggiunge solo quelli scelti e li collega in tutte le sedute", () => {
    const r = read();
    const choices = { "lat machine": "e2", "leg curl seduto": "add", trazioni: "" };
    const rows = newExercises(r.missing, choices, {}, "coach");
    expect(rows).toEqual([{ owner_id: "coach", name: "Leg curl seduto", muscle_group: "Ischiocrurali", equipment: "Macchina", bodyweight: false }]);
    const [a, b] = linkExercises(r, choices, catalog, [{ ...rows[0], id: "n1" }]);
    expect(a.exercises.map(e => [e.name, e.exercise_id])).toEqual([["Panca piana con manubri", "e1"], ["Lat machine presa larga", "e2"], ["Leg curl seduto", "n1"], ["Trazioni", null]]);
    expect(b.exercises[0]).toMatchObject({ exercise_id: "n1", sets: 3 });
  });
});
