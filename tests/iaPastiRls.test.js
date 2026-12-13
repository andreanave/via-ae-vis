// Pasto fuori piano con l'IA (13/12): chi la usa lo decide il master, i limiti li conta il database,
// nessuno scrive i consumi dal browser.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-00000000000a",
  other: "00000000-0000-0000-0000-00000000000b",
  coach: "00000000-0000-0000-0000-00000000000c",
  master: "00000000-0000-0000-0000-0000000000ff",
};
let db;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);
    select set_config('request.jwt.claim.email', '${key}@test.local', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
const service = async (sql, params) => {
  await db.exec("set role service_role;");
  try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role;"); }
};
const begin = (who, kind, req) => service("select ai_meal_begin($1, $2, $3) as r", [ids[who], kind, req]).then(r => r[0].r);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) await db.query("insert into auth.users (id, email) values ($1, $2)", [id, `${key}@test.local`]);
  await db.exec(`update profiles set role = 'professional' where id = '${ids.coach}';
    update profiles set is_master = true where id = '${ids.master}';
    insert into care_links (athlete_id, professional_id, modules) values ('${ids.athlete}', '${ids.coach}', array['nutrition']);`);
});

describe("ia dei pasti: permessi", () => {
  it("all'inizio è spenta per tutti", async () => {
    const [s] = await rows("athlete", "select * from ai_meal_status()");
    expect(s).toMatchObject({ enabled: false, text_ok: false, photo_ok: false, used: 0, daily_limit: 5 });
    expect((await begin("athlete", "text", "req-00000001")).reason).toBe("disabled");
  });

  it("solo il master accende la funzione e i singoli atleti", async () => {
    await expect(rows("athlete", "update ai_config set enabled = true")).resolves.toHaveLength(0);
    await expect(rows("athlete", `insert into ai_access (athlete_id) values ('${ids.athlete}')`)).rejects.toThrow();
    await expect(rows("coach", `insert into ai_access (athlete_id) values ('${ids.athlete}')`)).rejects.toThrow();
    await rows("master", "update ai_config set enabled = true");
    await rows("master", `insert into ai_access (athlete_id, meal_photo) values ('${ids.athlete}', false)`);
    const [s] = await rows("athlete", "select * from ai_meal_status()");
    expect(s).toMatchObject({ enabled: true, text_ok: true, photo_ok: false });
    const [o] = await rows("other", "select * from ai_meal_status()");
    expect(o.enabled).toBe(false);
  });

  it("le foto restano spente finché il master non le accende", async () => {
    expect((await begin("athlete", "photo", "req-photo-01")).reason).toBe("photo_disabled");
  });

  it("nessuno chiama le funzioni di servizio dal browser né scrive i consumi", async () => {
    await expect(rows("athlete", `select ai_meal_begin('${ids.athlete}', 'text', 'req-browser-1')`)).rejects.toThrow(/permission denied/);
    await expect(rows("athlete", `insert into ai_usage (athlete_id, kind, request_id) values ('${ids.athlete}', 'text', 'req-browser-2')`)).rejects.toThrow();
    await expect(rows("athlete", "select * from ai_usage_summary(7)")).rejects.toThrow(/forbidden/);
  });
});

describe("ia dei pasti: limiti", () => {
  it("lo stesso tentativo ripetuto non consuma un'altra analisi", async () => {
    const r = await begin("athlete", "text", "req-dup-0001");
    expect(r.ok).toBe(true);
    expect((await begin("athlete", "text", "req-dup-0001")).reason).toBe("duplicate");
    await service("select ai_meal_finish($1, 'ok', 'mock', 100, 50, 900)", [r.id]);
  });

  it("un'analisi alla volta, e un errore del fornitore non conta", async () => {
    const r = await begin("athlete", "text", "req-busy-001");
    expect((await begin("athlete", "text", "req-busy-002")).reason).toBe("busy");
    await service("select ai_meal_finish($1, 'error', 'cloudflare', 0, 0, 100)", [r.id]);
    const [s] = await rows("athlete", "select * from ai_meal_status()");
    expect(s.used).toBe(1);
  });

  it("al sesto tentativo della giornata risponde quota", async () => {
    for (let i = 0; i < 4; i++) {
      const r = await begin("athlete", "text", `req-quota-${i}`);
      expect(r.ok).toBe(true);
      await service("select ai_meal_finish($1, 'ok', 'mock', 10, 10, 10)", [r.id]);
    }
    expect((await begin("athlete", "text", "req-quota-x")).reason).toBe("quota");
  });

  it("l'atleta vede solo i propri consumi, il master il riepilogo", async () => {
    expect((await rows("athlete", "select * from ai_usage")).length).toBe(6);
    expect(await rows("other", "select * from ai_usage")).toHaveLength(0);
    expect(await rows("coach", "select * from ai_usage")).toHaveLength(0);
    const sum = await rows("master", "select * from ai_usage_summary(7)");
    expect(sum.reduce((n, r) => n + r.analyses, 0)).toBe(6);
  });
});

describe("ia dei pasti: avviso al coach", () => {
  it("un pasto extra o fuori piano confermato avvisa chi segue l'alimentazione, una volta", async () => {
    const composed = at => JSON.stringify({ "@composto": { items: [{ name: "Pizza", grams: 320, per100: { kcal: 250 } }], offPlan: { mode: "extra", at } } });
    await rows("athlete", `insert into meal_logs (athlete_id, day, item_key, item_name, choices) values ('${ids.athlete}', current_date, 'extra:x1', 'Pasto extra', '${composed("t1")}')`);
    await rows("athlete", `update meal_logs set note = 'buona' where item_key = 'extra:x1'`);
    const n = await rows("coach", "select title, body from notifications where kind = 'meal_note' and title like '%registrato un pasto extra%'");
    expect(n).toHaveLength(1);
    expect(n[0].title).toMatch(/pasto extra/);
    expect(n[0].body).toContain("Pizza");
    await rows("athlete", `update meal_logs set choices = '${composed("t2")}' where item_key = 'extra:x1'`);
    expect(await rows("coach", "select 1 from notifications where title like '%registrato un pasto extra%'")).toHaveLength(2);
  });
});
