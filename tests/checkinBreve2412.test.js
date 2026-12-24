// Check-in breve per chi è seguito solo per l'alimentazione (Nave 24/12): app e promemoria devono contare le stesse voci.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { SHORT_DEFAULT, SHORT_KEYS, normalizeConfig, shortConfig } from "../src/lib/checkinFields.js";
import { dayFields, dayProgress } from "../src/lib/dayReport.js";
import { weekTable } from "../src/lib/reportWeek.js";

const full = {
  morning: ["weight", "sleep_hours", "sleep_quality", "energy"],
  evening: ["steps", "stress", "hunger", "neat", "diet_adherence", "nutrition_notes", "bristol"],
  weekly: ["weight", "steps", "workouts_done", "diet_adherence", "hunger"].map(key => ({ key, required: true })), weekday: 0,
};
const short = raw => shortConfig(normalizeConfig(raw));
const keys = f => f.map(x => x.key);

describe("check-in breve nell'app", () => {
  it("chiede poche voci e lascia le altre da aggiungere a mano", () => {
    const c = short(full);
    expect(c.morning).toEqual(["weight"]);
    expect(c.evening).toEqual(["hunger", "diet_adherence", "nutrition_notes", "bristol", "day_notes"]);
    expect(c.weekly.filter(w => w.required).map(w => w.key)).toEqual(["weight", "diet_adherence", "hunger"]);
    expect(c.extras.map(x => x.key)).toEqual(expect.arrayContaining(["sleep_hours", "steps", "stress", "energy", "cycle"]));
    expect(c.extras.map(x => x.key)).not.toContain("training_enjoyment");
    expect(dayProgress(c, []).total).toBe(3); // peso, fame, aderenza
  });

  it("una voce aggiunta a mano compare nel giorno e nella settimana, senza diventare obbligatoria", () => {
    const c = short(full);
    const rows = [{ day: "2026-12-22", moment: "evening", values: { steps: { v: 8000 } } }];
    expect(keys(dayFields(c, { rows }))).toContain("steps");
    expect(keys(dayFields(c, { rows: [] }))).not.toContain("steps");
    expect(dayProgress(c, rows)).toMatchObject({ answered: 0, total: 3 });
    expect(keys(weekTable(c, rows, "2026-12-27").rows)).toContain("steps");
    expect(keys(weekTable(c, [], "2026-12-27").rows)).not.toContain("steps");
  });

  it("rispetta le scelte del coach: domande sue, obbligatorie e configurazione salvata", () => {
    const own = short({ ...full, evening: [...full.evening, "c_acqua1"], custom: [{ key: "c_acqua1", label: "Acqua", kind: "number", moments: ["evening"] }], requiredDaily: { morning: ["sleep_hours"] } });
    expect(own.evening).toContain("c_acqua1");
    expect(own.morning).toEqual(["weight", "sleep_hours"]);
    const chosen = short({ ...full, chosen: true });
    expect(chosen.morning).toEqual(full.morning);
    expect(chosen.short).toBeUndefined();
    expect(normalizeConfig(chosen).chosen).toBe(true);
    expect(short({ morning: ["sleep_hours"], evening: ["steps"], weekly: [] }).morning).toEqual(["sleep_hours"]);
    expect(short(SHORT_DEFAULT).morning).toEqual(["weight"]);
  });
});

describe("check-in breve nel database", () => {
  const id = n => `00000000-0000-0000-0000-0000000000${n}`;
  const food = id("a1"), both = id("a2"), coach = id("c1"), trainer = id("c2"), stranger = id("f1");
  let db;
  const q = async (sql, p) => (await db.query(sql, p)).rows;
  const missing = async (a, moment = null) => (await q("select report_missing($1, '2026-12-22', $2) as n", [a, moment]))[0].n;
  const ask = async (who, a) => {
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${who}', false);`);
    try { return (await q("select nutrition_only($1) as x", [a]))[0].x; } finally { await db.exec("reset role;"); }
  };
  const config = c => db.query("update checkin_settings set config = $1", [JSON.stringify(c)]);

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
    for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
    for (const x of [food, both, coach, trainer, stranger]) await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, '{}')", [x, `${x}@test.local`]);
    await db.exec(`update profiles set role = 'professional' where id in ('${coach}', '${trainer}', '${stranger}');
      insert into care_links (athlete_id, professional_id, modules) values
        ('${food}', '${coach}', array['nutrition','checkin']), ('${both}', '${coach}', array['nutrition','checkin']), ('${both}', '${trainer}', array['training']);`);
    await db.query("insert into checkin_settings (athlete_id, config) values ($1, $3), ($2, $3)", [food, both, JSON.stringify(full)]);
  }, 120_000);

  it("le voci sono le stesse dell'app", async () => {
    expect((await q("select checkin_short_keys() as k"))[0].k).toEqual(SHORT_KEYS);
  });

  it("solo chi segue l'atleta sa che è seguito per la sola alimentazione, anche se un altro coach segue l'allenamento", async () => {
    expect(await ask(food, food)).toBe(true);
    expect(await ask(coach, food)).toBe(true);
    expect(await ask(stranger, food)).toBe(false);
    expect(await ask(coach, both)).toBe(false);
  });

  it("i promemoria contano le voci che l'app chiede davvero", async () => {
    const cases = [full, { ...full, chosen: true }, { ...full, requiredDaily: { morning: ["sleep_hours"], evening: ["bristol"] } }, { morning: ["sleep_hours"], evening: ["steps"], weekly: [] }];
    for (const c of cases) {
      await config(c);
      for (const m of [null, "morning", "evening"]) expect(await missing(food, m)).toBe(dayProgress(short(c), [], m).total);
      expect(await missing(both)).toBe(dayProgress(normalizeConfig(c), []).total);
    }
  });
});
