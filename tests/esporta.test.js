import { describe, expect, it } from "vitest";
import { buildXlsx, colName, crc32, excelSerial, sheetNames } from "../src/lib/xlsx.js";
import { buildSheets, exportFilename, fieldCell, periodRange, readmeSheet, weeklyValue } from "../src/lib/dataExport.js";

// Lettore minimo dello zip "stored" scritto da buildXlsx: nomi e contenuti dei file.
function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder();
  let end = bytes.length - 22;
  while (view.getUint32(end, true) !== 0x06054b50) end -= 1;
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const files = {};
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 20, true);
    const nameLen = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = dec.decode(bytes.subarray(at + 46, at + 46 + nameLen));
    const localNameLen = view.getUint16(local + 26, true);
    const data = bytes.subarray(local + 30 + localNameLen, local + 30 + localNameLen + size);
    expect(crc32(data)).toBe(crc);
    files[name] = dec.decode(data);
    at += 46 + nameLen;
  }
  return files;
}

// Dati finti (regola 5): nessun dato vero di atleti.
const A1 = "00000000-0000-0000-0000-0000000000a1";
const A2 = "00000000-0000-0000-0000-0000000000a2";
const raw = {
  profiles: [{ id: A1, full_name: "Mario Prova", nickname: "Mario", role: "athlete" }, { id: A2, full_name: "Anna Finta", role: "athlete" }],
  workouts: [
    { id: "w2", athlete_id: A1, session_name: "Lower", performed_on: "2026-12-09", status: "done", notes: "", started_at: "2026-12-09T17:00:00Z", finished_at: "2026-12-09T18:05:00Z", program_id: "p1" },
    { id: "w1", athlete_id: A1, session_name: "Upper", performed_on: "2026-12-07", status: "done", notes: "Spalla ok", started_at: "2026-12-07T17:00:00Z", finished_at: "2026-12-07T18:00:00Z", program_id: "p1" },
    { id: "w3", athlete_id: A2, session_name: "Full body", performed_on: "2026-12-08", status: "skipped", notes: "", program_id: null },
  ],
  sets: [
    { workout_id: "w1", session_exercise_id: "e2", exercise_name: "Rematore", set_index: 0, load: 40, reps: 10, kind: "work", done_at: "2026-12-07T17:30:00Z", note: "" },
    { workout_id: "w1", session_exercise_id: "e1", exercise_name: "Panca", set_index: 1, load: 60, reps: 8, kind: "work", done_at: "2026-12-07T17:12:00Z", note: "" },
    { workout_id: "w1", session_exercise_id: "e1", exercise_name: "Panca", set_index: 0, load: 60, reps: 10, kind: "work", done_at: "2026-12-07T17:10:00Z", note: "facile" },
    { workout_id: "w1", session_exercise_id: "e1", exercise_name: "Panca", set_index: 0, load: 30, reps: 12, kind: "warmup", done_at: "2026-12-07T17:05:00Z", note: "" },
  ],
  programs: [{ id: "p1", athlete_id: A1, name: "Upper/Lower", status: "active", starts_on: "2026-12-01", training_weekdays: [0, 1, 4], notes: "",
    program_sessions: [{ id: "s1", position: 0, name: "Upper", session_exercises: [
      { position: 1, name: "Rematore", sets: 3, reps: "8-10", load: "", rest_seconds: 90 },
      { position: 0, name: "Panca", sets: 3, reps: "6-8", load: "", rir: "1", rest_seconds: 120, warmup_sets: 1 },
    ] }] }],
  daily: [
    { athlete_id: A1, day: "2026-12-08", moment: "evening", status: "done", values: { steps: 9000, stress: 4 } },
    { athlete_id: A1, day: "2026-12-08", moment: "morning", status: "done", values: { weight: 78.4, bristol: [4, 5], sleep_hours: 7.5 } },
    { athlete_id: A1, day: "2026-12-09", moment: "morning", status: "draft", values: { weight: 78.1, bristol: "none", cycle: "during" } },
  ],
  weekly: [{ id: "k1", athlete_id: A1, week_end: "2026-12-07", status: "confirmed", confirmed_at: "2026-12-07T20:00:00Z", notes: "Bene",
    answers: { workouts_comment: "Ottime sedute" }, overrides: { weight: 80 }, snapshot: { weight: { value: 78.36 }, steps: { value: 8500 } } }],
  meals: [{ athlete_id: A1, day: "2026-12-08", kind: "meal", item_key: "colazione", item_name: "Colazione", status: "done", choice_names: ["Yogurt"], note: "" }],
  plans: [{ id: "n1", athlete_id: A1, title: "Piano", version: 2, status: "active", valid_from: "2026-12-01", content: {
    dayTypes: [{ key: "A", label: "Tutti i giorni", meals: [{ key: "m1", name: "Colazione", groups: [{ options: [
      { components: [{ name: "Avena", qty: 50, unit: "g" }] }, { components: [{ name: "Pane", qty: 60, unit: "g" }] },
    ] }] }] }],
    supplements: [{ name: "Vitamina D", raw: "Vitamina D: 1 cps" }] } }],
  health: [], links: [], intakes: [], messages: [], comments: [], posts: [], postComments: [], cooking: [], preps: [], shopping: [],
};

describe("file Excel", () => {
  it("nomi di colonna e date in numero di serie di Excel", () => {
    expect([colName(0), colName(25), colName(26), colName(27), colName(701), colName(702)]).toEqual(["A", "Z", "AA", "AB", "ZZ", "AAA"]);
    expect(excelSerial("1900-03-01")).toBe(61);
    expect(excelSerial("2026-12-11")).toBe(46367);
    expect(excelSerial("")).toBeNull();
  });
  it("nomi dei fogli validi e tutti diversi", () => {
    expect(sheetNames(["Serie", "serie", "A/B: [prova]?", "x".repeat(40), ""])).toEqual(["Serie", "serie 2", "A B   prova", "x".repeat(31), "Foglio 5"]);
  });
  it("lo zip è leggibile e contiene un foglio per tabella", () => {
    const bytes = buildXlsx([
      { name: "Uno", columns: [{ header: "Data", type: "date" }, { header: "Testo" }, { header: "Kg", type: "decimal" }], rows: [["2026-12-11", "a < b & \"c\"", 72.5], [null, "", null]] },
      { name: "Due", plain: true, columns: [{ header: "" }, { header: "" }], rows: [["Titolo", ""], ["Voce", "valore"]] },
    ], { title: "Prova" });
    const files = unzip(bytes);
    expect(Object.keys(files)).toEqual(expect.arrayContaining(["[Content_Types].xml", "xl/workbook.xml", "xl/styles.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]));
    const s1 = files["xl/worksheets/sheet1.xml"];
    expect(s1).toContain('<c r="A2" s="2"><v>46367</v></c>');
    expect(s1).toContain("a &lt; b &amp; &quot;c&quot;");
    expect(s1).toContain('<c r="C2" s="5"><v>72.5</v></c>');
    expect(s1).toContain('state="frozen"');
    expect(s1).toContain('<autoFilter ref="A1:C3"/>');
    expect(files["xl/worksheets/sheet2.xml"]).not.toContain("autoFilter");
    expect(files["xl/workbook.xml"]).toContain('<sheet name="Due" sheetId="2" r:id="rId2"/>');
  });
  it("toglie i caratteri che l'XML non accetta", () => {
    const files = unzip(buildXlsx([{ name: "X", columns: [{ header: "T" }], rows: [["ok\u0001\u0008fine"]] }]));
    expect(files["xl/worksheets/sheet1.xml"]).toContain(">okfine<");
  });
});

describe("fogli dei report", () => {
  const sheet = (sheets, name) => sheets.find(s => s.name === name);
  it("sedute in ordine di data, con durata, serie di lavoro e volume", () => {
    const s = sheet(buildSheets(raw, { sections: ["sedute", "serie", "schede"] }), "Sedute");
    expect(s.rows.map(r => r[0])).toEqual(["2026-12-07", "2026-12-08", "2026-12-09"]);
    const upper = s.rows[0];
    expect(upper.slice(1, 5)).toEqual(["Lun", "Upper", "Upper/Lower", "Fatta"]);
    expect(upper[7]).toBe(60);     // durata in minuti
    expect(upper[8]).toBe(2);      // esercizi
    expect(upper[9]).toBe(3);      // serie di lavoro (il riscaldamento no)
    expect(upper[10]).toBe(1480);  // 60×10 + 60×8 + 40×10
    expect(s.rows[1][4]).toBe("Saltata");
  });
  it("serie: esercizi nell'ordine in cui sono stati fatti, riscaldamento prima", () => {
    const s = sheet(buildSheets(raw, { sections: ["serie"] }), "Serie");
    expect(s.rows.map(r => [r[2], r[3], r[4], r[5], r[6], r[8]])).toEqual([
      ["Panca", 1, "Riscaldamento", 30, 12, null],
      ["Panca", 1, "Lavoro", 60, 10, 600],
      ["Panca", 2, "Lavoro", 60, 8, 480],
      ["Rematore", 1, "Lavoro", 40, 10, 400],
    ]);
  });
  it("schede: una riga per esercizio nell'ordine della seduta, giorni da lunedì", () => {
    const s = sheet(buildSheets(raw, { sections: ["schede"] }), "Schede");
    expect(s.rows.map(r => r[7])).toEqual(["Panca", "Rematore"]);
    expect(s.rows[0][3]).toBe("Lun Gio Dom");
    expect(s.rows[0][8]).toBe(1);
  });
  it("check-in giornalieri: una colonna per voce, Bristol e ciclo leggibili", () => {
    const s = sheet(buildSheets(raw, { sections: ["giornalieri"] }), "Check-in giornalieri");
    const headers = s.columns.map(c => c.header);
    expect(headers.slice(0, 3)).toEqual(["Data", "Momento", "Stato"]);
    expect(headers).toContain("Peso al risveglio (kg)");
    expect(headers).toContain("Quanto hai dormito (ore)");
    expect(s.rows.map(r => r[1])).toEqual(["Mattino", "Sera", "Mattino"]);
    const col = h => headers.indexOf(h);
    expect(s.rows[0][col("Evacuazioni (scala di Bristol)")]).toBe("4, 5");
    expect(s.rows[2][col("Evacuazioni (scala di Bristol)")]).toBe("Nessuna");
    expect(s.rows[2][col("Ciclo mestruale")]).toBe("Ciclo in corso");
    expect(s.rows[2][2]).toBe("Bozza");
  });
  it("settimanale: il valore inviato, non la correzione rimasta in bozza", () => {
    const w = raw.weekly[0];
    expect(weeklyValue(w, "weight")).toBe(78.36);
    expect(weeklyValue(w, "workouts_comment")).toBe("Ottime sedute");
    expect(weeklyValue({ ...w, status: "draft" }, "weight")).toBe(80);
    const s = sheet(buildSheets(raw, { sections: ["settimanali"] }), "Check-in settimanali");
    const headers = s.columns.map(c => c.header);
    expect(s.rows[0][headers.indexOf("Peso al risveglio (kg)")]).toBe(78.4);
    expect(s.rows[0].at(-1)).toBe("Bene");
  });
  it("piani: alimento per alimento, con principale e alternative e gli integratori", () => {
    const s = sheet(buildSheets(raw, { sections: ["piani"] }), "Piani alimentari");
    expect(s.rows.map(r => [r[4], r[6], r[7], r[8]])).toEqual([
      ["Colazione", "Principale", "Avena", "50 g"],
      ["Colazione", "Alternativa 1", "Pane", "60 g"],
      ["Integratori", "", "Vitamina D: 1 cps", ""],
    ]);
  });
  it("tutti gli atleti: prima colonna Atleta, righe raggruppate per nome", () => {
    const s = sheet(buildSheets(raw, { sections: ["sedute"], multi: true }), "Sedute");
    expect(s.columns[0].header).toBe("Atleta");
    expect(s.rows.map(r => r[0])).toEqual(["Anna Finta", "Mario Prova", "Mario Prova"]);
  });
  it("solo i fogli scelti", () => {
    expect(buildSheets(raw, { sections: ["pasti"] }).map(s => s.name)).toEqual(["Pasti"]);
  });
  it("valori di check-in come celle", () => {
    expect(fieldCell("weight", "78,0")).toBe("78,0");
    expect(fieldCell("weight", "78.2")).toBe(78.2);
    expect(fieldCell("bristol", 3)).toBe(3);
    expect(fieldCell("sleep_notes", "")).toBeNull();
  });
});

describe("contorno", () => {
  it("periodo: dal giorno di qualche mese fa a oggi, o tutto", () => {
    const today = new Date(2026, 11, 11);
    expect(periodRange("1m", today)).toEqual({ from: "2026-11-11", to: "2026-12-11" });
    expect(periodRange("12m", today)).toEqual({ from: "2025-12-11", to: "2026-12-11" });
    expect(periodRange("all", today)).toEqual({ from: null, to: "2026-12-11" });
  });
  it("nome del file senza accenti né spazi", () => {
    expect(exportFilename("Dott. Ruggero Fattore", "xlsx", new Date(2026, 11, 11))).toBe("vis-ae-vis-dott-ruggero-fattore-2026-12-11.xlsx");
    expect(exportFilename("Niccolò", "json", new Date(2026, 11, 11))).toBe("vis-ae-vis-niccolo-2026-12-11.json");
  });
  it("Leggimi con un rigo per foglio e, per il GDPR, chi vede i dati", () => {
    const sheets = buildSheets(raw, { sections: ["sedute", "pasti"] });
    const r = readmeSheet({ title: "I tuoi dati", period: "Tutto", sheets, gdpr: true });
    expect(r.rows).toEqual(expect.arrayContaining([["Sedute", "3 righe"], ["Pasti", "1 riga"]]));
    expect(r.rows.some(x => x[0] === "Chi li vede")).toBe(true);
  });
});
