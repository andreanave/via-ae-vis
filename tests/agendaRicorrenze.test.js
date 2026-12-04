// Agenda, seconda parte: attività ricorrenti, promemoria delle serie, "questa e le successive".
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-00000000000a",
  coach: "00000000-0000-0000-0000-00000000000c",
  other: "00000000-0000-0000-0000-00000000000f",
};
let db;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
const count = async sql => (await db.query(sql)).rows[0].n;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.other}');
    insert into care_links (athlete_id, professional_id, modules) values ('${ids.athlete}', '${ids.coach}', array['training']);`);
});

describe("attività ricorrenti", () => {
  it("completando un pagamento mensile nasce il prossimo, dopo oggi; riaprire non crea doppioni", async () => {
    const [{ id }] = await rows("coach", `insert into coach_tasks (professional_id, athlete_id, title, due_on, repeat, kind)
      values ('${ids.coach}', '${ids.athlete}', 'Verificare il pagamento', current_date - 40, 'monthly', 'payment') returning id`);
    await rows("coach", `update coach_tasks set done_at = now() where id = '${id}'`);
    const open = await rows("coach", "select due_on > current_date as future, kind, repeat from coach_tasks where done_at is null");
    expect(open).toEqual([{ future: true, kind: "payment", repeat: "monthly" }]);
    await rows("coach", `update coach_tasks set done_at = null where id = '${id}'`);
    await rows("coach", `update coach_tasks set done_at = now() where id = '${id}'`);
    expect(await rows("coach", "select id from coach_tasks where done_at is null")).toHaveLength(1);
  });
  it("una ricorrenza senza scadenza non si salva; gli altri non vedono", async () => {
    await expect(rows("coach", `insert into coach_tasks (professional_id, title, repeat) values ('${ids.coach}', 'x', 'weekly')`)).rejects.toThrow();
    expect(await rows("other", "select id from coach_tasks")).toHaveLength(0);
  });
});

describe("appuntamenti ricorrenti", () => {
  let series;
  it("una serie settimanale ha un promemoria per ogni occorrenza dei prossimi 120 giorni", async () => {
    [{ id: series }] = await rows("coach", `insert into appointments (athlete_id, title, starts_at, shared, repeat, remind_min)
      values ('${ids.athlete}', 'Check', date_trunc('day', now()) + interval '1 day 17 hours', true, 'weekly', 60) returning id`);
    const n = await count(`select count(*)::int n from notifications where link = '/?a=${series}' and title like 'Promemoria:%'`);
    expect(n).toBeGreaterThanOrEqual(17);
    expect(n).toBeLessThanOrEqual(18);
  });
  it("un'eccezione toglie il promemoria dell'occorrenza sostituita e ha il suo", async () => {
    const before = await count(`select count(*)::int n from notifications where link = '/?a=${series}'  and title like 'Promemoria:%'`);
    await rows("coach", `insert into appointments (athlete_id, title, starts_at, shared, remind_min, series_id, original_start)
      select athlete_id, title, starts_at + interval '7 days 1 hour', true, 60, id, starts_at + interval '7 days' from appointments where id = '${series}'`);
    expect(await count(`select count(*)::int n from notifications where link = '/?a=${series}' and title like 'Promemoria:%'`)).toBe(before - 1);
  });
  it("questa e le successive: la serie si divide, le eccezioni dopo si azzerano, un solo avviso", async () => {
    const notices = () => rows("athlete", "select title from notifications where kind = 'appointment' and title not like 'Promemoria:%'");
    const n0 = (await notices()).length;
    const [{ appointment_split: id }] = await rows("coach", `select appointment_split('${series}',
      (select starts_at + interval '7 days' from appointments where id = '${series}'),
      jsonb_build_object('title', 'Check nuovo orario', 'athlete_id', '${ids.athlete}', 'shared', true, 'repeat', 'weekly', 'remind_min', '60',
        'starts_at', (select starts_at + interval '7 days 2 hours' from appointments where id = '${series}')))`);
    const after = await notices();
    expect(after.length).toBe(n0 + 1);
    expect(after.at(-1).title).toBe("Appuntamenti spostati");
    expect(await rows("coach", `select id from appointments where series_id = '${series}'`)).toHaveLength(0);
    const [old] = await rows("coach", `select repeat_until is not null as ends from appointments where id = '${series}'`);
    expect(old.ends).toBe(true);
    expect(await rows("athlete", `select title from appointments where id = '${id}'`)).toEqual([{ title: "Check nuovo orario" }]);
    await rows("coach", `select appointment_split('${id}', (select starts_at + interval '14 days' from appointments where id = '${id}'), '{"cancel": true}'::jsonb)`);
    expect((await notices()).at(-1).title).toBe("Appuntamenti annullati");
    await expect(rows("other", `select appointment_split('${series}', now() + interval '30 days', '{}'::jsonb)`)).rejects.toThrow();
  });
});
