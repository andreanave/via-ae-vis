// Campi del report creati e modificati dal coach, con lo storico (Nave 24/12).
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { CUSTOM_KINDS, FIELD_BY_KEY, customToField, formatClock, normalizeConfig, parseClock } from "../src/lib/checkinFields.js";
import { applyConfig, archiveQuestion, diffConfigs, isAutomatic, isRequired, placeIn, questionLibrary, resetOverride, restoreQuestion, saveOverride, saveQuestion, setRequired } from "../src/lib/checkinEdit.js";
import { aggregateField, choiceWeek, formatNumber, groupEntries, missingRequired, weekDays, weeklyFor } from "../src/lib/checkinMath.js";
import { compareWeeks, weekValue } from "../src/lib/weekCompare.js";

const start = () => normalizeConfig({ morning: ["weight"], evening: ["steps", "c_vino1"], weekly: [{ key: "weight" }, { key: "c_vino1" }], weekday: 0,
  requiredDaily: { evening: ["c_vino1"] }, custom: [{ key: "c_vino1", label: "Vino", kind: "yesno", moments: ["evening", "weekly"] }] });
const savedKeys = ["c_vino1"], day = "2026-12-24";

describe("modificare le domande", () => {
  it("il nome si cambia sulla stessa domanda, il tipo ne apre una nuova al suo posto", () => {
    const a = saveQuestion(start(), { ...start().custom[0], label: "Alcol" }, { savedKeys, day });
    expect(a).toMatchObject({ key: "c_vino1", forked: false });
    expect(a.config.custom).toHaveLength(1);
    const b = saveQuestion(start(), { ...start().custom[0], kind: "number", unit: "calici" }, { savedKeys, day, makeKey: () => "c_nuova" });
    expect(b.forked).toBe(true);
    expect(b.config.custom.find(c => c.key === "c_vino1")).toMatchObject({ kind: "yesno", archived: day });
    expect(b.config.evening).toContain("c_nuova");
    expect(b.config.evening).not.toContain("c_vino1");
    expect(b.config.weekly.map(w => w.key).slice(0, 2)).toEqual(["weight", "c_nuova"]);
    expect(isRequired(b.config, "evening", "c_nuova")).toBe(true);
    expect(FIELD_BY_KEY.c_vino1.options.yes).toBe("Sì");
  });
  it("una domanda mai salvata cambia tipo o si elimina senza lasciare tracce", () => {
    expect(saveQuestion(start(), { ...start().custom[0], kind: "text" }, { savedKeys: [] }).forked).toBe(false);
    expect(archiveQuestion(start(), "c_vino1", { saved: false }).custom).toHaveLength(0);
  });
  it("tolta dall'ultimo momento si archivia e si può rimettere", () => {
    let c = placeIn(start(), "weekly", "c_vino1", false, { day });
    expect(c.custom[0]).toMatchObject({ moments: ["evening"] });
    expect(c.custom[0].archived).toBeUndefined();
    c = placeIn(c, "evening", "c_vino1", false, { day });
    expect(c.custom[0].archived).toBe(day);
    expect(c.evening).not.toContain("c_vino1");
    c = restoreQuestion(c, "c_vino1");
    expect(c.evening).toContain("c_vino1");
    expect(c.custom[0].archived).toBeUndefined();
  });
  it("le voci dell'app cambiano nome solo per quell'atleta", () => {
    const c = saveOverride(start(), "steps", { label: "Passi del telefono", days: "rest" });
    expect(FIELD_BY_KEY.steps).toMatchObject({ label: "Passi del telefono", days: "rest", type: "number" });
    normalizeConfig(start());
    expect(FIELD_BY_KEY.steps.label).toBe("Passi");
    normalizeConfig(c);
    expect(resetOverride(c, "steps").fields).toEqual({});
    expect(FIELD_BY_KEY.steps.label).toBe("Passi");
  });
  it("un modello non cancella le domande dell'atleta né sposta il giorno del resoconto", () => {
    const c = applyConfig(start(), { morning: ["energy"], evening: [], weekly: [], weekday: 3, custom: [] }, { savedKeys, day });
    expect(c.weekday).toBe(0);
    expect(c.morning).toEqual(["energy"]);
    expect(c.custom).toEqual([expect.objectContaining({ key: "c_vino1", archived: day })]);
  });
  it("riprende le domande scritte per altri atleti, una volta sola", () => {
    const other = { custom: [{ key: "c_acqua1", label: "Acqua", kind: "number", moments: ["evening"] }, { key: "c_altro1", label: "vino", kind: "yesno", moments: ["evening"] }] };
    expect(questionLibrary([other, other], start()).map(c => c.key)).toEqual(["c_acqua1"]);
  });
  it("le note dei giorni nel settimanale arrivano da sole", () => {
    const c = normalizeConfig({ morning: ["sleep_notes"], evening: ["steps"], weekly: [] });
    expect(isAutomatic(c, "weekly", "sleep_notes")).toBe(true);
    expect(isAutomatic(c, "morning", "sleep_notes")).toBe(false);
    expect(isAutomatic(c, "evening", "steps")).toBe(false);
  });
  it("lo storico dice cosa è cambiato", () => {
    const a = start(), b = setRequired(placeIn(a, "morning", "energy", true), "morning", "weight", true);
    const d = diffConfigs(a, b);
    expect(d).toContain("Mattino: aggiunta «Energia al risveglio»");
    expect(d).toContain("«Peso al risveglio» ora obbligatoria (mattino)");
    expect(diffConfigs(a, a)).toEqual([]);
  });
});

describe("tipi di dato", () => {
  it("ogni tipo ha un campo", () => {
    for (const kind of Object.keys(CUSTOM_KINDS)) expect(customToField({ key: "c_x11", label: "X", kind, options: [{ k: "o1", label: "A" }] }).type).toBeTruthy();
  });
  it("orari: media attraverso la mezzanotte", () => {
    normalizeConfig({ custom: [{ key: "c_letto", label: "A letto", kind: "time", moments: ["morning"] }] });
    const byDay = groupEntries([["2026-12-21", 23.5], ["2026-12-22", 0.5]].map(([d, v]) => ({ day: d, moment: "morning", values: { c_letto: { v } } })));
    expect(formatClock(aggregateField("c_letto", ["2026-12-21", "2026-12-22"], byDay).value)).toBe("00:00");
    expect(parseClock("23:30")).toBe(23.5);
    expect(formatNumber(23.5, FIELD_BY_KEY.c_letto)).toBe("23:30");
  });
  it("scelte: si contano i giorni, e chi ha già risposto nei giorni non deve farlo di nuovo", () => {
    normalizeConfig(start());
    const days = weekDays("2026-12-27");
    const byDay = groupEntries(days.slice(0, 3).map((d, i) => ({ day: d, moment: "evening", values: { c_vino1: { v: i ? "no" : "yes" } } })));
    expect(choiceWeek("c_vino1", days, byDay)).toBe("No 2 · Sì 1");
    expect(choiceWeek("c_vino1", days, {}, "yes")).toBe("Sì");
    const aggregate = aggregateField("c_vino1", days, byDay);
    expect(missingRequired([{ key: "c_vino1", required: true }], { c_vino1: { value: null, aggregate } }, {})).toHaveLength(0);
    expect(missingRequired([{ key: "c_vino1", required: true }], { c_vino1: { value: null, aggregate: aggregateField("c_vino1", days, {}) } }, {})).toHaveLength(1);
  });
  it("una risposta tolta non si propone più ma si legge ancora", () => {
    const f = customToField({ key: "c_y11", label: "Y", kind: "choice", options: [{ k: "o1", label: "Bene" }, { k: "o2", label: "Male", off: true }] });
    expect(f.offered).toEqual(["o1"]);
    expect(f.options.o2).toBe("Male");
  });
});

describe("giorno del resoconto spostato", () => {
  const weeklies = [{ week_end: "2026-12-20", status: "confirmed", snapshot: { weight: { value: 80 } }, answers: {} }];
  it("il settimanale già inviato si trova nella settimana in cui cade", () => {
    expect(weeklyFor(weeklies, "2026-12-23")?.week_end).toBe("2026-12-20");
    expect(weeklyFor(weeklies, "2026-12-27")).toBeUndefined();
    expect(weekValue("weight", "2026-12-23", {}, weeklies[0]).value).toBe(80);
    const byDay = groupEntries([{ day: "2026-12-22", moment: "morning", values: { weight: { v: 79 } } }]);
    expect(weekValue("weight", "2026-12-23", byDay, weeklies[0]).value).toBe(79);
    expect(compareWeeks({ keys: ["weight"], byDay, weeklies, a: "2026-12-16", b: "2026-12-23" }).status.b).toBe("confirmed");
  });
});

describe("nel database", () => {
  const ids = { coach: "c1", collega: "c2", estraneo: "c3", atleta: "a1", altro: "a2" };
  const uid = k => `00000000-0000-0000-0000-0000000000${ids[k]}`;
  let db;
  const q = async (sql, params) => (await db.query(sql, params)).rows;
  const as = async (key, fn) => {
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid(key)}', false);`);
    try { return await fn(); } finally { await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false);"); }
  };
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
    for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
    for (const k of Object.keys(ids)) await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, '{}')", [uid(k), `${k}@test.local`]);
    await db.exec(`update profiles set role = 'professional' where id in ('${uid("coach")}', '${uid("collega")}', '${uid("estraneo")}');
      delete from studio_members where profile_id in ('${uid("coach")}', '${uid("collega")}', '${uid("estraneo")}');
      insert into studios (id, name, created_by) values ('00000000-0000-0000-0000-00000000005a', 'Studio A', '${uid("coach")}'), ('00000000-0000-0000-0000-00000000005b', 'Studio B', '${uid("estraneo")}');
      insert into studio_members (studio_id, profile_id, role) values ('00000000-0000-0000-0000-00000000005a', '${uid("coach")}', 'owner'),
        ('00000000-0000-0000-0000-00000000005a', '${uid("collega")}', 'member'), ('00000000-0000-0000-0000-00000000005b', '${uid("estraneo")}', 'owner');
      insert into care_links (athlete_id, professional_id, modules, status) values ('${uid("atleta")}', '${uid("coach")}', '{checkin}', 'active');`);
  }, 60000);

  const cfg = custom => JSON.stringify({ morning: ["weight"], evening: [], weekly: [], custom });
  it("un campo tolto resta archiviato anche se l'app che salva non lo sa, e ogni versione resta", async () => {
    await as("coach", async () => {
      await q("insert into checkin_settings (athlete_id, config, updated_by) values ($1, $2, $3)", [uid("atleta"), cfg([{ key: "c_vino1", label: "Vino", kind: "yesno" }]), uid("coach")]);
      await q("update checkin_settings set config = $2 where athlete_id = $1", [uid("atleta"), cfg([])]);
      const [row] = await q("select config from checkin_settings where athlete_id = $1", [uid("atleta")]);
      expect(row.config.custom[0]).toMatchObject({ key: "c_vino1", label: "Vino", archived: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) });
      expect(await q("select id from checkin_settings_versions")).toHaveLength(2);
      // Salvata di nuovo uguale: nessuna versione in più.
      await q("update checkin_settings set config = config where athlete_id = $1", [uid("atleta")]);
      expect(await q("select id from checkin_settings_versions")).toHaveLength(2);
    });
  });
  it("lo storico lo legge solo chi segue l'atleta e nessuno lo cambia", async () => {
    for (const k of ["collega", "estraneo", "altro"]) expect(await as(k, () => q("select id from checkin_settings_versions"))).toHaveLength(0);
    for (const sql of ["delete from checkin_settings_versions", "update checkin_settings_versions set config = '{}'",
      `insert into checkin_settings_versions (athlete_id, config) values ('${uid("atleta")}', '{}')`]) {
      await expect(as("coach", () => q(sql))).rejects.toThrow(/permission denied/);
    }
  });
  it("un modello condiviso lo leggono i coach dello studio, lo cambia solo chi l'ha scritto", async () => {
    const A = "00000000-0000-0000-0000-00000000005a", B = "00000000-0000-0000-0000-00000000005b";
    await as("coach", () => q("insert into checkin_templates (professional_id, name, config) values ($1, 'Mio', '{}')", [uid("coach")]));
    expect(await as("collega", () => q("select id from checkin_templates"))).toHaveLength(0);
    await as("coach", () => q("update checkin_templates set studio_id = $1", [A]));
    expect(await as("collega", () => q("select id from checkin_templates"))).toHaveLength(1);
    expect(await as("estraneo", () => q("select id from checkin_templates"))).toHaveLength(0);
    expect(await as("altro", () => q("select id from checkin_templates"))).toHaveLength(0);
    expect(await as("collega", () => q("update checkin_templates set name = 'Rubato' returning id"))).toHaveLength(0);
    expect(await as("collega", () => q("delete from checkin_templates returning id"))).toHaveLength(0);
    await expect(as("coach", () => q("update checkin_templates set studio_id = $1", [B]))).rejects.toThrow(/row-level security/);
  });
});
