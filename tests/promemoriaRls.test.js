// Promemoria del report all'atleta e riepilogo delle variazioni al coach (Nave 10/12).
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { CHECKIN_FIELDS as FIELDS } from "../src/lib/checkinFields.js";

const ids = {
  athlete: "00000000-0000-0000-0000-0000000000a1",
  athlete2: "00000000-0000-0000-0000-0000000000a2",
  coach: "00000000-0000-0000-0000-0000000000c1",
  other: "00000000-0000-0000-0000-0000000000f1",
};
let db;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
const q = async (sql, params) => (await db.query(sql, params)).rows;
// 10/12/2026 alle 22:35 a Roma = 21:35 UTC (giovedì): chi va a dormire alle 23 riceve il check-out alle 22:30.
const EVENING = "2026-12-10T21:35:00Z";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.other}');
    insert into care_links (athlete_id, professional_id, modules) values
      ('${ids.athlete}', '${ids.coach}', array['training','checkin']),
      ('${ids.athlete2}', '${ids.coach}', array['training','checkin']);
    insert into checkin_settings (athlete_id, config) values
      ('${ids.athlete}', '{"morning": ["weight", "sleep_notes"], "evening": ["steps", "bristol", "bowel_frequency"], "weekly": []}'),
      ('${ids.athlete2}', '{"morning": ["weight"], "evening": [], "weekly": []}');`);
});

describe("voci facoltative", () => {
  it("sono le stesse voci a parole dell'app", async () => {
    const [{ keys }] = await q("select report_optional_keys() as keys");
    expect([...keys].sort()).toEqual(FIELDS.filter(f => f.type === "text").map(f => f.key).sort());
  });
});

describe("impostazioni dei promemoria", () => {
  it("ognuno vede e cambia solo le sue", async () => {
    await rows("athlete", `insert into reminder_settings (user_id, checkin_at) values ('${ids.athlete}', '21:30')`);
    await expect(rows("athlete", `insert into reminder_settings (user_id) values ('${ids.athlete2}')`)).rejects.toThrow();
    expect(await rows("coach", "select * from reminder_settings")).toHaveLength(0);
    expect(await rows("athlete", "select * from reminder_settings")).toHaveLength(1);
  });
  it("le funzioni del giro non si chiamano dall'app", async () => {
    await expect(rows("athlete", "select promemoria_run()")).rejects.toThrow();
    await expect(rows("coach", `select report_missing('${ids.athlete}', '2026-12-10')`)).rejects.toThrow();
  });
});

describe("promemoria del report", () => {
  it("conta solo le voci obbligatorie mancanti, senza le note e senza le evacuazioni se c'è Bristol", async () => {
    expect((await q(`select report_missing('${ids.athlete}', '2026-12-10') as n`))[0].n).toBe(3);
    await q(`insert into daily_entries (athlete_id, day, moment, "values", status) values
      ('${ids.athlete}', '2026-12-10', 'morning', '{"weight": {"v": 80.2}}', 'done')`);
    expect((await q(`select report_missing('${ids.athlete}', '2026-12-10') as n`))[0].n).toBe(2);
  });
  it("le domande del coach contano solo se obbligatorie, anche se a parole", async () => {
    const [{ config }] = await q(`select config from checkin_settings where athlete_id = '${ids.athlete}'`);
    const morning = [...(config.morning || []), "c_umore", "day_notes"];
    await q(`update checkin_settings set config = $1 where athlete_id = '${ids.athlete}'`, [{ ...config, morning }]);
    expect((await q(`select report_missing('${ids.athlete}', '2026-12-10') as n`))[0].n).toBe(2);
    await q(`update checkin_settings set config = $1 where athlete_id = '${ids.athlete}'`,
      [{ ...config, morning, requiredDaily: { morning: ["c_umore", "day_notes"], evening: [] } }]);
    expect((await q(`select report_missing('${ids.athlete}', '2026-12-10') as n`))[0].n).toBe(4);
    await q(`update checkin_settings set config = $1 where athlete_id = '${ids.athlete}'`, [config]);
  });
  it("la sera, mezz'ora prima di dormire, manda il check-out solo a chi ha voci mancanti, una volta sola", async () => {
    await q(`insert into daily_entries (athlete_id, day, moment, "values", status) values
      ('${ids.athlete2}', '2026-12-10', 'morning', '{"weight": {"v": 70}}', 'done')`);
    expect((await q("select promemoria_run($1) as n", ["2026-12-10T20:40:00Z"]))[0].n).toBe(0); // 21:40, troppo presto
    expect((await q("select promemoria_run($1) as n", [EVENING]))[0].n).toBe(1);
    const sent = await q("select recipient_id, title, body, link from notifications where kind = 'reminder'");
    expect(sent).toEqual([{ recipient_id: ids.athlete, title: "Check-out di oggi",
      body: "Prima di dormire mancano ancora 2 voci. Bastano un paio di minuti.", link: "/report?flusso=sera" }]);
    expect((await q("select promemoria_run($1) as n", ["2026-12-10T21:50:00Z"]))[0].n).toBe(0);
  });
  it("la mattina appena sveglio: check-out di ieri se manca, altrimenti il check-in nuovo", async () => {
    await q("delete from notifications");
    expect((await q("select promemoria_run($1) as n", ["2026-12-11T05:50:00Z"]))[0].n).toBe(0); // 6:50, dorme ancora
    expect((await q("select promemoria_run($1) as n", ["2026-12-11T06:05:00Z"]))[0].n).toBe(2);
    const sent = await q("select recipient_id, title, link from notifications where kind = 'reminder' order by recipient_id");
    expect(sent).toEqual([
      { recipient_id: ids.athlete, title: "Buongiorno: il report di ieri", link: "/report?giorno=2026-12-10&flusso=sera" },
      { recipient_id: ids.athlete2, title: "Buongiorno: check-in", link: "/report?flusso=mattina" },
    ]);
    expect((await q("select promemoria_run($1) as n", ["2026-12-11T06:30:00Z"]))[0].n).toBe(0);
  });
  it("usa gli orari della giornata dell'atleta, con giorni, turni, periodi e il giorno singolo", async () => {
    const times = {
      "checkin:morning": "07:00", "checkin:evening": "22:00",
      varianti: [
        { id: "v1", kind: "days", days: [6], times: { "checkin:evening": "20:00" } },
        { id: "s1", kind: "shift", days: [], times: { "checkin:morning": "05:00" } },
        { id: "p1", kind: "period", from: "2026-12-01", to: "2026-12-31", days: [4], times: { "pref:dormire": "00:30" } },
      ],
      turni: { start: "2026-12-07", cycle: ["s1", null], picks: { "2026-12-11": "none" } },
      "day:2026-12-10": { "checkin:evening": "23:15" },
    };
    await q("update profiles set day_times = $1 where id = $2", [JSON.stringify(times), ids.other]);
    const at = async d => (await q("select times_for_day($1, $2) as t", [ids.other, d]))[0].t;
    expect(await at("2026-12-10")).toMatchObject({ "checkin:morning": "05:00", "checkin:evening": "23:15", "pref:dormire": "00:30" });
    expect(await at("2026-12-11")).toMatchObject({ "checkin:morning": "07:00", "checkin:evening": "22:00" }); // turno tolto a mano
    expect(await at("2026-12-12")).toMatchObject({ "checkin:evening": "20:00" });
    expect(await at("2026-12-17")).toMatchObject({ "checkin:morning": "07:00" }); // settimana senza turno
    expect(await at("2026-12-14")).toMatchObject({ "checkin:morning": "07:00" }); // seconda settimana del giro: niente turno
    expect(await at("2026-12-21")).toMatchObject({ "checkin:morning": "05:00" });
    expect((await q("select evening_reminder_at('00:30') as t"))[0].t).toBe("23:30:00");
    expect((await q("select evening_reminder_at('23:00') as t"))[0].t).toBe("22:30:00");
  });
  it("spento dall'atleta non arriva", async () => {
    await rows("athlete", `update reminder_settings set checkin_on = false, checkin_sent_on = null where user_id = '${ids.athlete}'`);
    expect((await q("select promemoria_run($1) as n", [EVENING]))[0].n).toBe(0);
  });
  it("in pausa o archiviato dal coach non arriva; riattivato sì (Nave 11/12)", async () => {
    await rows("athlete", `update reminder_settings set checkin_on = true, checkin_sent_on = null where user_id = '${ids.athlete}'`);
    await rows("coach", `update care_links set pause_state = 'paused', paused_at = now() where athlete_id = '${ids.athlete}'`);
    expect((await q("select promemoria_run($1) as n", [EVENING]))[0].n).toBe(0);
    await rows("coach", `update care_links set pause_state = 'archived' where athlete_id = '${ids.athlete}'`);
    expect((await q("select promemoria_run($1) as n", [EVENING]))[0].n).toBe(0);
    // Né l'atleta né un altro coach lo cambiano.
    await rows("athlete", `update care_links set pause_state = null where athlete_id = '${ids.athlete}'`);
    await rows("other", `update care_links set pause_state = null where athlete_id = '${ids.athlete}'`);
    expect((await q(`select pause_state from care_links where athlete_id = '${ids.athlete}'`))[0].pause_state).toBe("archived");
    await rows("coach", `update care_links set pause_state = null, paused_at = null where athlete_id = '${ids.athlete}'`);
    expect((await q("select promemoria_run($1) as n", [EVENING]))[0].n).toBe(1);
    await rows("athlete", `update reminder_settings set checkin_on = false, checkin_sent_on = null where user_id = '${ids.athlete}'`);
  });
});

describe("riepilogo del coach", () => {
  it("arriva solo nel giorno scelto e solo se ci sono variazioni", async () => {
    await rows("coach", `insert into reminder_settings (user_id, digest_weekday, digest_at) values ('${ids.coach}', 4, '08:00')`);
    // giovedì 10/12 alle 9:00 di Roma: nessuna variazione ancora → nessuna notifica, ma il giro del giorno è fatto
    expect((await q("select promemoria_run($1) as n", ["2026-12-10T08:00:00Z"]))[0].n).toBe(0);
    await db.exec(`update reminder_settings set digest_sent_on = null where user_id = '${ids.coach}';
      insert into meal_logs (athlete_id, day, item_key, status, created_by) values ('${ids.athlete2}', '2026-12-08', 'Pranzo', 'skipped', '${ids.athlete2}')`);
    expect((await q("select promemoria_run($1) as n", ["2026-12-10T08:00:00Z"]))[0].n).toBe(1);
    const [d] = await rows("coach", "select kind, body, link from notifications where kind = 'digest'");
    expect(d).toEqual({ kind: "digest", body: "Un atleta ha delle variazioni da guardare.", link: "/riepilogo" });
  });
  it("un giorno diverso da quello scelto non manda nulla", async () => {
    await q(`update reminder_settings set digest_sent_on = null where user_id = '${ids.coach}'`);
    expect((await q("select promemoria_run($1) as n", ["2026-12-11T08:00:00Z"]))[0].n).toBe(0);
  });
});
