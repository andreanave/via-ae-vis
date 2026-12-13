// Voce del report saltata solo per oggi (Nave 13/12: «stamattina non mi sono pesato»).
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { cellOf, dayProgress, isSkipped, shortValue, skipValue } from "../src/lib/dayReport.js";
import { aggregateField, groupEntries } from "../src/lib/checkinMath.js";
import { averageText } from "../src/lib/reportWeek.js";
import { FIELD_BY_KEY } from "../src/lib/checkinFields.js";
import { formatNumber } from "../src/lib/checkinMath.js";

const athlete = "00000000-0000-0000-0000-0000000000a1";
let db;
const q = async (sql, params) => (await db.query(sql, params)).rows;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, 'a@test.local', '{}')", [athlete]);
  await db.exec(`insert into checkin_settings (athlete_id, config) values
    ('${athlete}', '{"morning": ["weight", "sleep_hours", "c_umore"], "evening": ["steps"], "weekly": []}');`);
});

describe("nell'app", () => {
  const config = { morning: ["weight", "sleep_hours"], evening: ["steps"], weekly: [] };
  it("una voce saltata conta come compilata ma senza valore", () => {
    const rows = [{ moment: "morning", values: { weight: skipValue(null), sleep_hours: { v: 7.5 } } }];
    expect(isSkipped(cellOf(rows, "weight", "morning"))).toBe(true);
    expect(dayProgress(config, rows, "morning")).toMatchObject({ answered: 2, total: 2, done: true });
    expect(shortValue(FIELD_BY_KEY.weight, cellOf(rows, "weight", "morning"))).toBe("Non pesato oggi");
  });
  it("la media della settimana si fa sui giorni con il valore", () => {
    const days = ["2026-12-07", "2026-12-08", "2026-12-09"];
    const entries = [
      { day: days[0], moment: "morning", values: { weight: { v: 80 } } },
      { day: days[1], moment: "morning", values: { weight: skipValue(null) } },
      { day: days[2], moment: "morning", values: { weight: { v: 81 } } },
    ];
    const agg = aggregateField("weight", days, groupEntries(entries));
    expect(agg).toMatchObject({ value: 80.5, count: 2 });
    expect(averageText({ field: FIELD_BY_KEY.weight, value: agg.value, count: agg.count }, formatNumber)).toMatch(/80,5 kg di media · 2 pesate/);
    expect(averageText({ field: FIELD_BY_KEY.weight, value: 80, count: 1 }, formatNumber)).toMatch(/80 kg · una sola pesata/);
  });
});

describe("nei promemoria", () => {
  it("una voce saltata non è più mancante; le domande del coach contano solo se obbligatorie", async () => {
    expect((await q(`select report_missing('${athlete}', '2026-12-13', 'morning') as n`))[0].n).toBe(2);
    await q(`insert into daily_entries (athlete_id, day, moment, "values", status) values
      ('${athlete}', '2026-12-13', 'morning', '{"weight": {"v": null, "status": "skipped"}}', 'done')`);
    expect((await q(`select report_missing('${athlete}', '2026-12-13', 'morning') as n`))[0].n).toBe(1);
    expect((await q(`select report_missing('${athlete}', '2026-12-13') as n`))[0].n).toBe(2);
  });
});

describe("con Salute collegata", () => {
  it("un peso arrivato dopo non sovrascrive la voce saltata", async () => {
    await q(`insert into health_samples (athlete_id, metric, source, recorded_at, day, value)
      values ('${athlete}', 'weight', 'apple', '2026-12-13T08:00:00Z', '2026-12-13', 80.5)`);
    await q(`select health_refresh('${athlete}', '2026-12-13', 'weight')`);
    const [{ cell }] = await q(`select "values"->'weight' as cell from daily_entries where athlete_id = '${athlete}' and day = '2026-12-13' and moment = 'morning'`);
    expect(cell).toEqual({ v: null, status: "skipped" });
  });
});
