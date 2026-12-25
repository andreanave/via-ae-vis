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
    insert into care_links (athlete_id, professional_id, modules) values ('${ids.athlete}', '${ids.coach}', array['nutrition', 'checkin']);
    -- Dal 21/12 ognuno nasce con l'IA accesa: questi test partono da spenta e con i limiti di prima.
    delete from ai_access;
    update ai_config set enabled = false, per_athlete_daily = 5, tools_daily = 20, global_daily = 150;`);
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

describe("pasto extra al posto di un pasto del piano (Nave 20/12)", () => {
  it("un solo avviso al coach, con la stima della nota come testo", async () => {
    const choices = JSON.stringify({ "@composto": { items: [{ name: "Piadina", grams: 250, per100: { kcal: 300 } }], offPlan: { mode: "replace", from: "extra", at: "t9", planned: { kcal: 600 } } } });
    const note = "Stima del pasto: al posto di «Pranzo». Piadina 250 g ≈ 750 kcal (piano 600 kcal, +150 kcal)";
    await rows("athlete", `insert into meal_logs (athlete_id, day, item_key, item_name, choices, note) values ('${ids.athlete}', current_date, 'pranzo', 'Pranzo', '${choices}', '${note}')`);
    const n = await rows("coach", "select title, body from notifications where kind = 'meal_note' and (title like '%pranzo%' or body like '%Piadina%')");
    expect(n).toHaveLength(1);
    expect(n[0].title).toBe("Un atleta ha mangiato altro al posto di pranzo");
    expect(n[0].body).toBe(note);
    // Una nota scritta dopo, da sola, avvisa come sempre.
    await rows("athlete", "update meal_logs set note = note || E'\\nera buona' where item_key = 'pranzo'");
    expect(await rows("coach", "select 1 from notifications where title like '%nota su pranzo%'")).toHaveLength(1);
    // L'atleta non può scrivere il pasto di un altro.
    await expect(rows("other", `insert into meal_logs (athlete_id, day, item_key, item_name, choices) values ('${ids.athlete}', current_date, 'cena', 'Cena', '${choices}')`)).rejects.toThrow();
  });
});

describe("ia per etichette e ricette (13/12)", () => {
  it("spente finché il master non le accende per la persona, con quota separata dai pasti", async () => {
    expect((await begin("coach", "label", "req-label-01")).reason).toBe("disabled");
    let [s] = await rows("athlete", "select * from ai_tools_status()");
    expect(s).toMatchObject({ label_ok: false, recipe_ok: false, used: 0, daily_limit: 20 });
    await rows("master", `update ai_access set label = true where athlete_id = '${ids.athlete}'`);
    await rows("master", `insert into ai_access (athlete_id, meal_text, label, recipe) values ('${ids.coach}', false, true, true)`);
    [s] = await rows("athlete", "select * from ai_tools_status()");
    expect(s).toMatchObject({ label_ok: true, recipe_ok: false });
    // L'atleta ha finito i pasti di oggi, ma le etichette hanno la loro quota.
    expect((await begin("athlete", "text", "req-after-quota")).reason).toBe("quota");
    const r = await begin("athlete", "label", "req-label-02");
    expect(r).toMatchObject({ ok: true, used: 1, limit: 20 });
    await service("select ai_meal_finish($1, 'ok', 'mock', 800, 200, 3000)", [r.id]);
    expect((await begin("athlete", "recipe", "req-recipe-01")).reason).toBe("disabled");
    // Il coach non può leggere pasti (meal_text spento) ma può leggere le ricette.
    expect((await begin("coach", "text", "req-coach-meal")).reason).toBe("disabled");
    const c = await begin("coach", "recipe", "req-coach-rec");
    expect(c.ok).toBe(true);
    await service("select ai_meal_finish($1, 'ok', 'mock', 1500, 600, 6000)", [c.id]);
  });

  it("con le foto spente si fermano anche etichette e ricette", async () => {
    await rows("master", "update ai_config set photo_enabled = false");
    expect((await begin("coach", "recipe", "req-coach-rec2")).reason).toBe("photo_disabled");
    const [s] = await rows("coach", "select * from ai_tools_status()");
    expect(s.recipe_ok).toBe(false);
    await rows("master", "update ai_config set photo_enabled = true");
  });

  it("la lettura delle diete nasce accesa e la spegne solo il master (25/12)", async () => {
    expect((await rows("coach", "select * from ai_tools_status()"))[0].diet_ok).toBe(true);
    await rows("master", `update ai_access set diet = false where athlete_id = '${ids.coach}'`);
    expect((await rows("coach", "select * from ai_tools_status()"))[0].diet_ok).toBe(false);
    await rows("coach", `update ai_access set diet = true where athlete_id = '${ids.coach}'`);
    expect((await begin("coach", "diet", "req-diet-02")).reason).toBe("disabled");
    await rows("master", `update ai_access set diet = true where athlete_id = '${ids.coach}'`);
    expect((await rows("coach", "select * from ai_tools_status()"))[0].diet_ok).toBe(true);
    const r = await begin("coach", "diet", "req-diet-03");
    expect(r.ok).toBe(true);
    // Una lettura andata male non consuma la quota: i conti dei test qui sotto non cambiano.
    await service("select ai_meal_finish($1, 'error', 'mock', 0, 0, 0)", [r.id]);
    expect((await rows("master", "select * from ai_access_list()")).find(x => x.user_id === ids.coach).diet).toBe(true);
    await rows("master", `update ai_access set diet = false where athlete_id = '${ids.coach}'`);
  });

  it("l'elenco di chi la usa e i limiti li vede e cambia solo il master", async () => {
    await expect(rows("coach", "select * from ai_access_list()")).rejects.toThrow(/forbidden/);
    const list = await rows("master", "select * from ai_access_list()");
    expect(list.map(r => r.user_id).sort()).toEqual([ids.athlete, ids.coach].sort());
    expect(list.find(r => r.user_id === ids.coach)).toMatchObject({ label: true, recipe: true, meal_text: false, used_today: 1 });
    await expect(rows("coach", `update ai_access set recipe = false where athlete_id = '${ids.coach}'`)).resolves.toHaveLength(0);
    await expect(rows("master", "update ai_config set tools_daily = 500")).rejects.toThrow();
    await rows("master", "update ai_config set tools_daily = 30");
    const [s] = await rows("coach", "select * from ai_tools_status()");
    expect(s.daily_limit).toBe(30);
  });

  it("tipi sconosciuti rifiutati", async () => {
    expect((await begin("coach", "poster", "req-video-01")).reason).toBe("bad_kind");
  });
});

describe("ia per tutti (21/12)", () => {
  const read = (who, kind, req, subject) => service("select ai_meal_begin($1, $2, $3, $4) as r", [ids[who], kind, req, subject ? ids[subject] : null]).then(r => r[0].r);
  const done = id => service("select ai_meal_finish($1, 'ok', 'mock', 10, 10, 10, 95)", [id]);
  const NEW = "00000000-0000-0000-0000-0000000000e1";

  it("chi si registra entra con l'IA accesa secondo il ruolo, e il cambio di ruolo aggiunge gli strumenti da coach", async () => {
    await db.query("insert into auth.users (id, email) values ($1, 'nuovo@test.local')", [NEW]);
    const row = async () => (await db.query("select * from ai_access where athlete_id = $1", [NEW])).rows[0];
    expect(await row()).toMatchObject({ meal_text: true, meal_photo: true, voice: false, ask: true, program: false, summary: false });
    await db.query("update profiles set role = 'professional' where id = $1", [NEW]);
    expect(await row()).toMatchObject({ ask: true, voice: false, program: true, summary: true });
  });

  it("il consenso lo scrive solo l'atleta, lo vede chi lo segue e nessun altro", async () => {
    await expect(rows("coach", `insert into ai_consents (athlete_id, granted) values ('${ids.athlete}', true)`)).rejects.toThrow();
    await rows("athlete", `insert into ai_consents (athlete_id, granted) values ('${ids.athlete}', false)`);
    expect(await rows("coach", "select granted from ai_consents")).toEqual([{ granted: false }]);
    expect(await rows("master", "select granted from ai_consents")).toHaveLength(1);
    expect(await rows("other", "select granted from ai_consents")).toHaveLength(0);
    await rows("coach", "update ai_consents set granted = true");
    await rows("other", "update ai_consents set granted = true");
    expect(await rows("athlete", "select granted from ai_consents")).toEqual([{ granted: false }]);
  });

  it("vocali e riassunto: servono consenso e legame con l'atleta", async () => {
    await rows("master", `update ai_access set voice = true, summary = true, ask = true, program = true where athlete_id = '${ids.coach}'`);
    expect((await read("coach", "summary", "req-sum-0001")).reason).toBe("disabled");
    expect((await read("coach", "summary", "req-sum-0002", "other")).reason).toBe("disabled");
    expect((await read("coach", "summary", "req-sum-0003", "athlete")).reason).toBe("no_consent");
    await rows("athlete", "update ai_consents set granted = true");
    const ok = await read("coach", "summary", "req-sum-0004", "athlete");
    expect(ok.ok).toBe(true);
    await done(ok.id);
    const voice = await read("coach", "voice", "req-voice-01", "athlete");
    expect(voice.ok).toBe(true);
    await done(voice.id);
    expect((await db.query("select audio_s from ai_usage where id = $1", [voice.id])).rows[0].audio_s).toBe(95);
    await rows("athlete", "update ai_consents set granted = false");
    expect((await read("coach", "voice", "req-voice-02", "athlete")).reason).toBe("no_consent");
  });

  it("le domande ai dati hanno la loro quota e non dipendono dalle foto", async () => {
    await rows("master", "update ai_config set photo_enabled = false, tools_daily = 1");
    expect((await read("coach", "program", "req-prog-001")).reason).toBe("photo_disabled");
    const q = await read("coach", "query", "req-query-01");
    expect(q).toMatchObject({ ok: true, used: 1 });
    await done(q.id);
    expect((await read("coach", "query", "req-query-02")).reason).toBe("quota");
    await rows("master", "update ai_config set photo_enabled = true, tools_daily = 60");
    const [s] = await rows("coach", "select * from ai_tools_status()");
    expect(s).toMatchObject({ ask_ok: true, voice_ok: true, summary_ok: true, program_ok: true });
    await expect(rows("coach", `select ai_meal_begin('${ids.coach}', 'query', 'req-query-03', null)`)).rejects.toThrow(/permission denied/);
  });
});
