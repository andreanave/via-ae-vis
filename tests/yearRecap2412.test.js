import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ rows: [], calls: 0 }));
vi.mock("../src/lib/supabase.js", () => ({ supabase: { from: () => {
  let ids = [];
  const q = { select: () => q, order: () => q, in: (_, list) => { ids = list; return q; },
    // Come il server vero: mai più di 1000 righe per richiesta.
    range: async (a, b) => { db.calls++; return { data: db.rows.filter(r => ids.includes(r.workout_id)).slice(a, Math.min(b + 1, a + 1000)), error: null }; } };
  return q;
} } }));

import { fetchIn } from "../src/lib/fetchPages.js";
import { bannerYear, longestRun, pageText, recapPages, recapYearFor, weightNews, yearRecap } from "../src/lib/yearRecap.js";
import { setTicks, storyBest, storyText, workoutStory, wrapLines, yearTicks } from "../src/lib/storyCard.js";
import { addDays } from "../src/lib/checkinMath.js";

const w = (id, day, extra = {}) => ({ id, performed_on: day, status: "done", started_at: `${day}T18:00:00`, finished_at: `${day}T19:00:00`, ...extra });
const s = (workout_id, exercise_name, load, reps, extra = {}) => ({ id: `${workout_id}${exercise_name}${load}`, workout_id, exercise_name, load, reps, done_at: "x", kind: "work", ...extra });
const entry = (day, values) => ({ day, values: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { v }])) });
const days = (from, n) => Array.from({ length: n }, (_, i) => addDays(from, i));
const ids = r => recapPages(r).map(p => p.id);

describe("Quando si mostra il riepilogo", () => {
  it("a gennaio racconta l'anno appena finito", () => {
    expect(recapYearFor("2027-01-31")).toBe(2026);
    expect(recapYearFor("2027-02-01")).toBe(2027);
  });
  it("l'invito in Oggi esce dal 26 dicembre al 15 gennaio", () => {
    expect(["2026-12-25", "2026-12-26", "2027-01-15", "2027-01-16"].map(bannerYear)).toEqual([null, 2026, 2026, null]);
  });
});

describe("Conti dell'anno", () => {
  it("conta solo sedute finite dell'anno e serie allenanti fatte", () => {
    const r = yearRecap({ year: 2026,
      workouts: [w("a", "2026-01-02"), w("b", "2026-03-04"), w("c", "2025-12-31"), w("d", "2026-05-05", { status: "active" })],
      sets: [s("a", "Panca", 60, 10), s("b", "panca", 70, 8), s("b", "Panca", 30, 10, { kind: "warmup" }), s("b", "Panca", 90, 1, { deleted: true }), s("b", "Panca", 95, 1, { done_at: null }), s("c", "Panca", 200, 1), s("d", "Panca", 200, 1)] });
    expect(r.training).toMatchObject({ count: 2, minutes: 120, sets: 2, volume: 1160 });
    expect(r.exercises).toEqual([{ name: "Panca", sets: 2, workouts: 2, best: { load: 70, reps: 8 }, gain: 10 }]);
  });
  it("trova la striscia più lunga, anche a cavallo dei mesi e con giorni doppi", () => {
    expect(longestRun(["2026-01-31", "2026-02-01", "2026-02-01", "2026-02-02", "2026-02-10"])).toBe(3);
    expect(longestRun([])).toBe(0);
  });
});

describe("Pagine: solo quelle che premiano", () => {
  it("senza dati non c'è nessuna pagina", () => expect(recapPages(yearRecap({ year: 2026 }))).toEqual([]));
  it("chi ha solo l'alimentazione non vede pagine di allenamento", () => {
    const r = yearRecap({ year: 2026, entries: days("2026-11-01", 20).map(d => entry(d, { diet_adherence: 9 })) });
    expect(ids(r)).toEqual(["copertina", "dieta", "diario", "insieme"]);
  });
  it("un'aderenza bassa non viene mostrata", () => {
    const r = yearRecap({ year: 2026, entries: days("2026-11-01", 20).map(d => entry(d, { diet_adherence: 4 })) });
    expect(ids(r)).not.toContain("dieta");
  });
  it("il peso si vede solo se va verso l'obiettivo", () => {
    expect(weightNews({ diff: -3 }, "Perdere grasso")).toBeTruthy();
    expect(weightNews({ diff: 2 }, "Perdere grasso")).toBeNull();
    expect(weightNews({ diff: 2 }, "Aumentare la massa muscolare")).toBeTruthy();
    expect(weightNews({ diff: -3 }, "Aumentare la massa muscolare")).toBeNull();
    expect(weightNews({ diff: -3 }, "")).toBeNull();
    expect(weightNews(null, "Perdere grasso")).toBeNull();
  });
  it("il peso non finisce mai nell'immagine finale", () => {
    const r = yearRecap({ year: 2026, goal: "Perdere grasso", workouts: [w("a", "2026-10-02"), w("b", "2026-10-04")], sets: [s("a", "Panca", 60, 10)],
      entries: days("2026-10-01", 40).map((d, i) => entry(d, { weight: 84.3 - i * 0.1 })) });
    const pages = recapPages(r);
    expect(pages.find(p => p.id === "peso")).toMatchObject({ private: true });
    const last = pages.at(-1);
    expect(last.id).toBe("insieme");
    expect(pageText(last)).not.toMatch(/84|80|peso|chili/i);
  });
});

describe("Immagini", () => {
  it("il testo lungo va a capo e si ferma con i puntini", () => {
    const m = l => l.length;
    expect(wrapLines(m, "uno due tre", 7)).toEqual(["uno due", "tre"]);
    const cut = wrapLines(m, "Distensioni su panca inclinata con manubri", 12, 2);
    expect(cut).toHaveLength(2);
    expect(cut[1].endsWith("…")).toBe(true);
    expect(cut.every(l => l.length <= 12)).toBe(true);
  });
  it("una tacca per giorno, anche negli anni bisestili", () => {
    const c = { strong: "s", faint: "f" };
    const t = yearTicks(2026, ["2026-01-01", "2026-12-31"], c);
    expect(t).toHaveLength(365);
    expect(t.map((x, i) => (x.color === "s" ? i : -1)).filter(i => i >= 0)).toEqual([0, 364]);
    expect(yearTicks(2028, [], c)).toHaveLength(366);
  });
  it("una tacca per serie e i record per primi", () => {
    const ex = [{ name: "A", best: {}, bestText: "50 kg × 8", record: false, sets: [{ load: 50, reps: 8 }, { load: 40, reps: 8 }] }, { name: "B", best: {}, bestText: "12 ripetizioni", record: true, sets: [{ load: 0, reps: 12 }] }];
    const t = setTicks(ex, { strong: "s", mark: "m" });
    expect(t).toHaveLength(3);
    expect(t[0].len).toBeGreaterThan(t[1].len);
    expect(storyBest(ex).map(e => e.name)).toEqual(["B", "A"]);
    const story = workoutStory({ workout: { session_name: "Pull", performed_on: "2026-12-21" }, recap: { volume: 0, reps: 28, sets: 3, exercises: ex }, total: 4, durationText: "" });
    expect(story.big).toEqual(["28", "ripetizioni"]);
    expect(storyText(story)).toContain("B: 12 ripetizioni, record");
  });
});

describe("Letture lunghe", () => {
  beforeEach(() => { db.calls = 0; });
  it("legge tutte le serie oltre le 1000 righe", async () => {
    db.rows = Array.from({ length: 2500 }, (_, i) => ({ id: i, workout_id: "a" }));
    expect(await fetchIn("set_logs", "*", "workout_id", ["a"], q => q.order("id"))).toHaveLength(2500);
    expect(db.calls).toBe(3);
  });
});

describe("Salva su Android", () => {
  it("nell'app installata scarica il file, senza aprire il menu Condividi", async () => {
    const share = vi.fn(), a = { click: vi.fn(), remove: vi.fn() };
    vi.stubGlobal("window", { navigator: {}, matchMedia: () => ({ matches: true }) });
    vi.stubGlobal("navigator", { userAgent: "Android", canShare: () => true, share });
    vi.stubGlobal("document", { createElement: () => a, body: { appendChild() {} } });
    vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL() {} });
    const { saveImage } = await import("../src/lib/shareImage.js");
    expect(await saveImage(new Blob(["x"]), "seduta.png")).toBe("downloaded");
    expect(a.download).toBe("seduta.png");
    expect(share).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
