// IA estesa del 21/12: fornitori, ricetta da video, scheda da foto o testo, «Chiedi ai dati», riassunto. Solo dati finti, niente rete.
import { describe, expect, it } from "vitest";
import { aiFromEnv } from "../supabase/functions/_shared/aiProviders.js";
import { buildReadMessages, checkWav, mockRead, validateProgram, validateSummary } from "../supabase/functions/_shared/readAi.js";
import { MUSCLES, buildQueryMessages, validateQuery } from "../supabase/functions/_shared/askQuery.js";
import { aliasNames, answer, explain, formatValue } from "../src/lib/askData.js";
import { encodeWav, resample, toBase64 } from "../src/lib/audioWav.js";
import { matchExercise, redactProgramText, toSessions } from "../src/lib/programImport.js";
import { MUSCLE_GROUPS, exerciseRows } from "../src/lib/programEdit.js";
import { weekText } from "../src/lib/weekSummary.js";
import { normalizeConfig } from "../src/lib/checkinFields.js";
import { neurons, usageByDay } from "../src/lib/aiUsage.js";

const env = o => k => o[k];
const reply = body => { const calls = []; return { calls, fetch: async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify(body)); } }; };
const CF = { AI_MEAL_ENABLED: "true", CLOUDFLARE_ACCOUNT_ID: "acc", CLOUDFLARE_AI_TOKEN: "t" };

describe("fornitore dell'IA", () => {
  it("spenta, simulata o Cloudflare come prima", async () => {
    expect(aiFromEnv(env({}))).toBeNull();
    expect(aiFromEnv(env({ AI_MEAL_ENABLED: "true" }))).toBeNull();
    expect(aiFromEnv(env({ AI_MEAL_ENABLED: "mock" }), () => ({})).name).toBe("mock");
    const net = reply({ result: { choices: [{ message: { content: "<think>x</think>{}" }, finish_reason: "stop" }], usage: { prompt_tokens: 5, completion_tokens: 2 } } });
    const ai = aiFromEnv(env(CF), null, net.fetch);
    expect(await ai.complete({ messages: [] })).toEqual({ text: "{}", finish: "stop", tokensIn: 5, tokensOut: 2 });
    expect(net.calls[0].url).toBe("https://api.cloudflare.com/client/v4/accounts/acc/ai/run/@cf/google/gemma-4-26b-a4b-it");
  });

  it("si cambia dai segreti: indirizzo, chiave e modello; l'audio resta a Cloudflare se il nuovo non trascrive", async () => {
    const net = reply({ choices: [{ message: { content: "{}" } }], usage: { prompt_tokens: 1, completion_tokens: 1 }, result: { text: "ciao" } });
    const ai = aiFromEnv(env({ ...CF, AI_PROVIDER: "openai", AI_API_URL: "https://ia.example.com/v1/", AI_API_KEY: "k", AI_MODEL: "grande" }), null, net.fetch);
    expect((await ai.complete({ messages: [], maxTokens: 9 })).text).toBe("{}");
    expect(net.calls[0].url).toBe("https://ia.example.com/v1/chat/completions");
    expect(JSON.parse(net.calls[0].init.body)).toMatchObject({ model: "grande", max_tokens: 9 });
    expect((await ai.transcribe({ wavBase64: "AAAA" })).text).toBe("ciao");
    expect(net.calls[1].url).toContain("api.cloudflare.com");
  });

  it("configurazione incompleta: spenta, senza tornare di nascosto al fornitore di prima", () => {
    expect(aiFromEnv(env({ ...CF, AI_PROVIDER: "openai", AI_API_URL: "https://x.it" }))).toBeNull();
    expect(aiFromEnv(env({ ...CF, AI_PROVIDER: "openai", AI_API_URL: "http://x.it", AI_API_KEY: "k", AI_MODEL: "m" }))).toBeNull();
    expect(aiFromEnv(env({ ...CF, AI_PROVIDER: "altro" }))).toBeNull();
  });
});

describe("audio", () => {
  it("il WAV del telefono passa i controlli del server, con la durata giusta", () => {
    const wav = toBase64(encodeWav(new Float32Array(16000 * 3)));
    expect(checkWav(wav)).toEqual({ ok: true, seconds: 3 });
    expect(resample(new Float32Array(48000), 48000)).toHaveLength(16000);
  });
  it("rifiuta altro e gli audio troppo lunghi", () => {
    expect(checkWav("ciao").ok).toBe(false);
    expect(checkWav(toBase64(encodeWav(new Float32Array(16000), 44100))).ok).toBe(false);
    expect(checkWav(toBase64(encodeWav(new Float32Array(16000 * 185)))).reason).toBe("too_big");
  });
  it("la trascrizione entra nella domanda come contenuto", () => {
    const [, user] = buildReadMessages("recipe", { transcript: "quaranta grammi di avena" });
    expect(user.content).toContain("Trascrizione dell'audio");
  });
});

describe("scheda da foto o testo", () => {
  const catalog = [{ id: "e1", name: "Panca piana con manubri" }, { id: "e2", name: "Lat machine" }, { id: "e3", name: "Leg press 45" }, { id: "e4", name: "Leg press orizzontale" }];
  const blank = () => ({ id: Math.random().toString(), exercise_id: null, name: "", group_label: "", sets: 3, reps: "", set_details: [], rest_seconds: 90 });

  it("pulisce la risposta del modello", () => {
    const p = validateProgram({ name: "<b>Full</b>", sessions: [{ name: "A", exercises: [
      { name: "Squat", rows: [{ sets: "4", reps: "8 – 10", rir: "RIR 2" }, { sets: 99, reps: "vedi {nota}; ###" }], rest: 99999 }, { name: "x" }] }, { name: "vuota", exercises: [] }] });
    expect(p.sessions).toHaveLength(1);
    expect(p.sessions[0].exercises).toHaveLength(1);
    expect(p.sessions[0].exercises[0]).toMatchObject({ name: "Squat", rest_seconds: null });
    expect(p.sessions[0].exercises[0].rows).toEqual([{ sets: 4, reps: "8-10", rir: "2", tempo: "", load: "" }, { sets: null, reps: "", rir: "", tempo: "", load: "" }]);
    expect(validateProgram('{"readable":false}').readable).toBe(false);
    expect(validateProgram("boh").error).toBe("malformed");
  });

  it("abbina la libreria, tiene righe diverse, superset e recuperi", () => {
    const out = toSessions(validateProgram(mockRead("program")), catalog, blank);
    const [upper, lower] = out.sessions;
    expect(upper.exercises[0]).toMatchObject({ exercise_id: "e1", name: "Panca piana con manubri", sets: 3, load: "Back-off carico", rest_seconds: 150 });
    expect(exerciseRows(upper.exercises[0]).map(r => [r.sets, r.reps, r.rir])).toEqual([[1, "6-8", "1"], [2, "10-12", "2"]]);
    expect(lower.exercises.map(e => e.group_label)).toEqual(["A1", "A2"]);
    expect(lower.exercises[1].rest_seconds).toBeNull(); // non scritto: non si inventa
    expect(out).toMatchObject({ matched: 2, total: 4 });
    expect(matchExercise("Leg press", catalog)).toBeNull(); // due candidati: sceglie il coach
  });

  it("nome, contatti e dati personali non escono", () => {
    const t = redactProgramText("Scheda di Mario Rossi\nPeso: 80 kg\nInfortuni: spalla\nmario@x.it 333 123 4567\nPanca 3x8", "Mario Rossi");
    expect(t).not.toMatch(/Mario|Rossi|80 kg|spalla|@|333/);
    expect(t).toContain("Panca 3x8");
  });
});

describe("chiedi ai dati: la domanda", () => {
  const today = "2026-12-21";
  const people = [{ id: "a", full_name: "Mario Rossi", nickname: "Supér" }, { id: "b", full_name: "Mario Bianchi" }, { id: "c", full_name: "Anna Verdi" }];

  it("i nomi diventano sigle prima di uscire", () => {
    expect(aliasNames("Peso di Mario Rossi e anna, super e Bianchi", people).text).toBe("Peso di [A1] e [A3], [A1] e [A2]");
    expect(aliasNames("il gruppo Definizione", people, [{ id: "g", name: "Definizione" }]).text).toBe("il gruppo [G1]");
    expect(aliasNames("Peso di Annalisa", people).text).toBe("Peso di Annalisa");
  });
  it("un nome che vale per due atleti si segnala", () => {
    expect(aliasNames("Come va Mario?", people).ambiguous).toEqual([{ name: "mario", codes: ["A1", "A2"] }]);
    expect(aliasNames("Come va Mario Bianchi?", people).ambiguous).toEqual([]);
  });
  it("tiene solo campi conosciuti e periodi sensati", () => {
    const q = validateQuery({ action: "data", athletes: ["[A2]", "tutti", "A2"], metrics: ["weight", "password", "sets"], exercise: "Panca<b>", muscle: "Petto", agg: "boh",
      from: "2026-12-31", to: "2026-12-01", by: "ora", filter: { op: "=", value: 3 }, limit: 0, sql: "drop" }, today);
    expect(q).toEqual({ action: "data", athletes: ["A2"], group: null, metrics: ["weight", "sets"], exercise: "Panca b", muscle: null, agg: null,
      from: "2026-12-01", to: today, compare: null, by: "athlete", filter: null, sort: null, limit: null });
    expect(validateQuery({ action: "data", metrics: ["weight"] }, today)).toMatchObject({ from: "2026-11-24", to: today, athletes: "all" });
    expect(validateQuery({ action: "data", metrics: [] }, today)).toEqual({ action: "none" });
    expect(validateQuery({ action: "open", athletes: ["A1"], section: "chat" }, today)).toEqual({ action: "open", athletes: ["A1"], section: "chat" });
    expect(validateQuery("no", today).error).toBe("malformed");
  });
  it("oggi con il giorno della settimana, e i gruppi muscolari sono quelli dell'app", () => {
    expect(buildQueryMessages({ question: "x", today })[1].content).toContain("lunedì 2026-12-21");
    expect([...MUSCLES].sort()).toEqual([...MUSCLE_GROUPS].sort());
  });
});

describe("chiedi ai dati: i numeri", () => {
  const today = "2026-12-21";
  const who = [{ id: "a", name: "Anna" }, { id: "b", name: "Bruno" }, { id: "c", name: "Carla" }];
  const e = (athlete_id, day, values, moment = "morning") => ({ athlete_id, day, moment, status: "done", values: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { v }])) });
  const data = {
    entries: [e("a", "2026-12-08", { weight: 61 }), e("a", "2026-12-15", { weight: 60 }), e("a", "2026-12-16", { weight: 59 }), e("b", "2026-12-15", { weight: 80 })],
    workouts: [{ id: "w1", athlete_id: "a", performed_on: "2026-12-15", status: "done" }, { id: "w2", athlete_id: "a", performed_on: "2026-12-17", status: "skipped" }, { id: "w3", athlete_id: "b", performed_on: "2026-12-09", status: "done" }],
    meals: [],
    sets: [{ workout_id: "w1", exercise_name: "Panca piana manubri", load: 20, reps: 10, kind: "work", done_at: "x" }, { workout_id: "w1", exercise_name: "Panca piana manubri", load: 24, reps: 6, kind: "work", done_at: "x" },
      { workout_id: "w1", exercise_name: "Panca piana manubri", load: 10, reps: 10, kind: "warmup", done_at: "x" }, { workout_id: "w1", exercise_name: "Squat", load: 60, reps: 5, kind: "work", done_at: "x" }],
  };
  const q = o => validateQuery({ action: "data", from: "2026-12-14", to: "2026-12-20", ...o }, today);
  const run = o => answer(q(o), who, data, { today, catalog: [{ name: "Panca piana manubri", muscle_group: "Pettorali" }] });

  it("media, confronto con la settimana prima e dato mancante che non diventa zero", () => {
    const r = run({ metrics: ["weight"], compare: { from: "2026-12-07", to: "2026-12-13" } });
    expect(r.rows.map(x => x.values)).toEqual([[61, 59.5, -1.5], [null, 80, null], [null, null, null]]);
    expect(formatValue(-1.5, r.columns[2], q({ metrics: ["weight"] }))).toBe("-1,5 kg");
    expect(formatValue(null, r.columns[1], q({ metrics: ["weight"] }))).toBe("—");
  });
  it("sedute contate, zero vero, ordine e filtro", () => {
    expect(run({ metrics: ["workouts"], sort: "desc" }).rows.map(x => [x.label, x.values[0]])).toEqual([["Anna", 1], ["Bruno", 0], ["Carla", 0]]);
    expect(run({ metrics: ["workouts"], filter: { op: "<", value: 1 } }).rows.map(x => x.label)).toEqual(["Bruno", "Carla"]);
  });
  it("serie, volume e carico massimo senza riscaldamento, per esercizio o gruppo", () => {
    expect(run({ metrics: ["sets", "volume", "max_load"], exercise: "panca" }).rows[0].values).toEqual([2, 344, 24]);
    expect(run({ metrics: ["sets"], muscle: "Pettorali" }).rows[0].values).toEqual([2]);
    expect(run({ metrics: ["sets"] }).rows[0].values).toEqual([3]);
  });
  it("chi manca da giorni: chi non ha mai fatto il check-in c'è", () => {
    const r = run({ metrics: ["last_checkin_days"], filter: { op: ">=", value: 6 }, sort: "desc" });
    expect(r.rows.map(x => [x.label, x.values[0]])).toEqual([["Carla", null], ["Bruno", 6]]);
    expect(formatValue(null, r.columns[0], q({ metrics: ["last_checkin_days"] }))).toBe("Oltre 120");
  });
  it("andamento per settimana, da lunedì a domenica", () => {
    const query = q({ metrics: ["weight"], from: "2026-12-07", by: "week" });
    const r = answer(query, who.slice(0, 1), data, { today });
    expect(r.rows.map(x => x.values[0])).toEqual([61, 59.5]);
    expect(explain(query, who.slice(0, 1), 3)).toContain("Peso al risveglio (media) · Anna");
  });
});

describe("riassunto della settimana", () => {
  it("un numero che non sta nei dati fa cadere la frase", () => {
    const r = validateSummary({ main: ["Peso medio 60,5 kg.", "Ha perso 3 kg."], notes: ["Mal di schiena giovedì"], ask: [] }, "- Peso: 60,5 kg di media · 2 pesate");
    expect(r).toMatchObject({ main: ["Peso medio 60,5 kg."], notes: ["Mal di schiena giovedì"], dropped: 1 });
    expect(validateSummary({ main: ["9200 passi"] }, "9.200 passi").main).toHaveLength(1);
    expect(validateSummary({ main: ["Ha perso 3 kg."] }, "niente").error).toBe("malformed");
  });
  it("il testo ha valori, settimana prima e note, senza il nome", () => {
    const config = normalizeConfig({ morning: ["weight", "sleep_notes"], evening: [], weekly: [], weekday: 0 });
    const row = (day, v) => ({ day, moment: "morning", status: "done", values: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, { v: x }])) });
    const entries = [row("2026-12-10", { weight: 61 }), row("2026-12-17", { weight: 60, sleep_notes: "Mario ha dormito poco" })];
    const t = weekText({ config, entries, weekEnd: "2026-12-20", workouts: [{ performed_on: "2026-12-16", status: "done" }], names: ["Mario Rossi"] });
    expect(t).toContain("60 kg");
    expect(t).toContain("settimana prima: 61 kg");
    expect(t).toContain("giovedì, Note sul sonno: l'atleta ha dormito poco");
    expect(t).toContain("Sedute fatte: 1 (settimana prima: 0)");
    expect(t).not.toContain("Mario");
    expect(weekText({ config, entries: [], weekEnd: "2026-12-20" })).toBe("");
  });
});

describe("consumi", () => {
  it("contano anche i minuti di audio e il fornitore dell'ultima lettura", () => {
    expect(Math.round(neurons(0, 0, 120))).toBe(93);
    const [d] = usageByDay([{ day: "2026-12-21", kind: "voice", status: "ok", provider: "cloudflare:x", analyses: 1, audio_s: 60 }]);
    expect(d).toMatchObject({ neurons: 47, provider: "cloudflare:x" });
  });
});
