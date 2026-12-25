// Diario dei pasti, orari della giornata e "Da rispondere": chi scrive e chi legge.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-0000000000a1",
  coach: "00000000-0000-0000-0000-0000000000c1", // solo allenamento
  nutri: "00000000-0000-0000-0000-0000000000e1", // alimentazione
  other: "00000000-0000-0000-0000-0000000000f1",
  athlete2: "00000000-0000-0000-0000-0000000000a2",
  master: "00000000-0000-0000-0000-0000000000ff",
};
let db;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
const log = (key, athlete = key, note = "") => rows(key, `insert into meal_logs (athlete_id, day, item_key, item_name, note)
  values ($1, current_date, 'pranzo', 'Pranzo', $2) returning id`, [ids[athlete], note]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)",
      [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.nutri}', '${ids.other}');
    update profiles set is_master = true where id = '${ids.master}';
    insert into care_links (athlete_id, professional_id, modules) values
      ('${ids.athlete}', '${ids.coach}', array['training','checkin']),
      ('${ids.athlete}', '${ids.nutri}', array['nutrition','checkin']);`);
});

describe("diario dei pasti", () => {
  it("l'atleta registra il proprio pasto, non quello di altri; i professionisti non scrivono", async () => {
    expect(await log("athlete")).toHaveLength(1);
    await expect(log("athlete2", "athlete")).rejects.toThrow();
    await expect(log("nutri", "athlete")).rejects.toThrow();
    await expect(log("coach", "athlete")).rejects.toThrow();
  });

  it("il pasto si può segnare «non ancora fatto» (open) e rispuntare; altri stati no (Nave 20/12)", async () => {
    await rows("athlete", "update meal_logs set status = 'open' where item_key = 'pranzo'");
    expect((await rows("athlete", "select status from meal_logs where item_key = 'pranzo'"))[0].status).toBe("open");
    await expect(rows("athlete", "update meal_logs set status = 'boh' where item_key = 'pranzo'")).rejects.toThrow();
    await rows("athlete", "update meal_logs set status = 'done' where item_key = 'pranzo'");
    expect((await rows("athlete", "select status from meal_logs where item_key = 'pranzo'"))[0].status).toBe("done");
  });

  it("legge chi segue l'alimentazione e il master; il coach senza modulo e gli altri no", async () => {
    expect(await rows("nutri", "select id from meal_logs")).toHaveLength(1);
    expect(await rows("master", "select id from meal_logs")).toHaveLength(1);
    expect(await rows("coach", "select id from meal_logs")).toHaveLength(0);
    expect(await rows("other", "select id from meal_logs")).toHaveLength(0);
    expect(await rows("athlete2", "select id from meal_logs")).toHaveLength(0);
  });

  it("una nota sul pasto avvisa chi segue l'alimentazione", async () => {
    await rows("athlete", "update meal_logs set note = 'Ero fuori, bistecca e patate' where item_key = 'pranzo'");
    const n = await rows("nutri", "select kind, title, body from notifications");
    expect(n).toHaveLength(1);
    expect(n[0].kind).toBe("meal_note");
    expect(n[0].body).toContain("bistecca");
    expect(await rows("coach", "select id from notifications")).toHaveLength(0);
  });

  it("un'alternativa del piano non avvisa; un alimento fuori piano sì, una volta (revisione 6/12)", async () => {
    await db.exec("delete from notifications");
    await rows("athlete", `update meal_logs set choices = '{"g1":"opt2","g2":{"text":"Ananas 200 g"}}' where item_key = 'pranzo'`);
    expect(await rows("nutri", "select id from notifications")).toHaveLength(0);
    await rows("athlete", `update meal_logs set choices = '{"g1":{"custom":{"foodId":"f9","name":"Bresaola","grams":80}}}' where item_key = 'pranzo'`);
    const n = await rows("nutri", "select title, body from notifications");
    expect(n).toHaveLength(1);
    expect(n[0].title).toMatch(/fuori piano/);
    expect(n[0].body).toContain("Bresaola");
    // Stessa sostituzione salvata di nuovo (nota, altro gruppo del piano): nessun nuovo avviso.
    await rows("athlete", `update meal_logs set choices = '{"g1":{"custom":{"foodId":"f9","name":"Bresaola","grams":90}},"g3":"opt1"}' where item_key = 'pranzo'`);
    expect(await rows("nutri", "select id from notifications")).toHaveLength(1);
  });

  it("il professionista non modifica il diario dell'atleta", async () => {
    await rows("nutri", "update meal_logs set note = 'cambiata'");
    const [r] = await rows("athlete", "select note from meal_logs");
    expect(r.note).toContain("bistecca");
  });
});

describe("orari e cose viste", () => {
  it("l'atleta imposta i propri orari, non quelli di altri", async () => {
    await rows("athlete", `update profiles set day_times = '{"meal:pranzo":"12:30"}' where id = $1`, [ids.athlete]);
    await rows("athlete2", `update profiles set day_times = '{"meal:pranzo":"14:00"}' where id = $1`, [ids.athlete]);
    const [p] = await rows("athlete", "select day_times from profiles where id = $1", [ids.athlete]);
    expect(p.day_times["meal:pranzo"]).toBe("12:30");
  });

  it("ogni professionista vede solo le proprie segnature", async () => {
    const [m] = await rows("athlete", "select id from meal_logs");
    await rows("nutri", "insert into coach_reviews (source, source_id) values ('meal', $1)", [m.id]);
    await expect(rows("nutri", "insert into coach_reviews (professional_id, source, source_id) values ($1, 'meal', $2)", [ids.coach, m.id])).rejects.toThrow();
    expect(await rows("nutri", "select * from coach_reviews")).toHaveLength(1);
    expect(await rows("coach", "select * from coach_reviews")).toHaveLength(0);
  });
});

describe("testo dell'andamento", () => {
  it("lo scrive chi segue l'atleta, l'atleta lo legge ma non lo cambia", async () => {
    await rows("coach", "insert into progress_notes (athlete_id, body) values ($1, 'Peso in calo regolare')", [ids.athlete]);
    await expect(rows("athlete", "insert into progress_notes (athlete_id, body) values ($1, 'x')", [ids.athlete2])).rejects.toThrow();
    await expect(rows("other", "insert into progress_notes (athlete_id, body) values ($1, 'x')", [ids.athlete2])).rejects.toThrow();
    await rows("athlete", "update progress_notes set body = 'mio'");
    const [r] = await rows("athlete", "select body from progress_notes");
    expect(r.body).toBe("Peso in calo regolare");
    expect(await rows("other", "select * from progress_notes")).toHaveLength(0);
    await rows("nutri", "update progress_notes set body = 'Bene anche a tavola', updated_by = $1", [ids.nutri]);
    const [r2] = await rows("athlete", "select body from progress_notes");
    expect(r2.body).toBe("Bene anche a tavola");
  });
});

describe("avvisi delle variazioni di oggi (Nave 24/12)", () => {
  const custom = (name, x) => JSON.stringify({ g1: { custom: { foodId: null, name, ...x } } });
  const titles = async () => (await rows("nutri", "select title, body from notifications where kind = 'meal_note' order by created_at")).map(n => `${n.title} | ${n.body}`);

  it("alimento tolto o ridotto: l'avviso non dice «fuori piano»", async () => {
    const before = (await titles()).length;
    await rows("athlete", `insert into meal_logs (athlete_id, day, item_key, item_name, choices) values ($1, current_date - 3, 'cena', 'Cena', $2)`,
      [ids.athlete, custom("Grissini", { grams: 0, skipped: true, replaces: { grams: 60 } })]);
    await rows("athlete", `insert into meal_logs (athlete_id, day, item_key, item_name, choices) values ($1, current_date - 4, 'cena', 'Cena', $2)`,
      [ids.athlete, custom("Olio", { foodId: "x", grams: 5, by: "quantita", replaces: { grams: 10 } })]);
    const got = (await titles()).slice(before);
    expect(got).toHaveLength(2);
    expect(got.join("\n")).toContain("Quantità: non mangiato grissini");
    expect(got.join("\n")).toContain("Quantità: olio 5 g invece di 10 g");
    expect(got.join("\n")).not.toMatch(/fuori piano|Al posto/);
  });

  it("compensare un cambio non manda un secondo avviso, né entra nel primo (Nave 25/12)", async () => {
    const before = (await titles()).length;
    const swap = { foodId: "t", name: "Tacchino", grams: 150 }, oil = { foodId: "o", name: "Olio", grams: 15, by: "ricalibra", replaces: { grams: 10 } }, nuts = { foodId: null, name: "Mandorle", grams: 10, by: "aggiunta" };
    await rows("athlete", `insert into meal_logs (athlete_id, day, item_key, item_name, choices) values ($1, current_date - 9, 'pranzo', 'Pranzo', $2)`, [ids.athlete, JSON.stringify({ g1: { custom: swap } })]);
    await rows("athlete", "update meal_logs set choices = $1 where day = current_date - 9 and item_key = 'pranzo'", [JSON.stringify({ g1: { custom: swap }, g3: { custom: oil }, "+mandorle": { custom: nuts } })]);
    const got = (await titles()).slice(before);
    expect(got).toHaveLength(1);
    expect(got[0]).toContain("Al posto del piano: Tacchino");
  });

  it("giornata variata: un avviso solo, quello del riassunto; un cambio più tardi avvisa di nuovo", async () => {
    const before = (await titles()).length;
    const at = "2026-12-24T12:00:00Z", later = "2026-12-24T12:00:05Z", evening = "2026-12-24T18:00:00Z";
    await rows("athlete", `insert into meal_logs (athlete_id, day, item_key, item_name, note, updated_at) values ($1, current_date - 5, 'giornata', 'Variazioni della giornata', 'Rispetto al piano: −45 kcal', $2)`, [ids.athlete, at]);
    await rows("athlete", `insert into meal_logs (athlete_id, day, item_key, item_name, choices, updated_at) values ($1, current_date - 5, 'pranzo', 'Pranzo', $2, $3)`,
      [ids.athlete, custom("Olio", { grams: 5, by: "quantita", replaces: { grams: 10 } }), later]);
    expect((await titles()).slice(before)).toHaveLength(1);
    await rows("athlete", `insert into meal_logs (athlete_id, day, item_key, item_name, choices, updated_at) values ($1, current_date - 5, 'cena', 'Cena', $2, $3)`,
      [ids.athlete, custom("Pizza", { foodId: "p", grams: 300 }), evening]);
    const got = (await titles()).slice(before);
    expect(got).toHaveLength(2);
    expect(got.join("\n")).toContain("fuori piano | Al posto del piano: Pizza");
    expect(await rows("other", "select id from notifications where kind = 'meal_note'")).toHaveLength(0);
  });

  it("il riassunto della giornata si aggiorna nello stesso avviso; uno nuovo solo se l'atleta scrive altro", async () => {
    const day = async () => rows("nutri", "select title, body, link from notifications where title like '%variato i pasti%' and link like '%' || to_char(current_date - 6, 'YYYY-MM-DD')");
    await rows("athlete", `insert into meal_logs (athlete_id, day, item_key, item_name, note) values ($1, current_date - 6, 'giornata', 'Variazioni della giornata', $2)`, [ids.athlete, "Rispetto al piano: −45 kcal. Cambiati: Pranzo"]);
    const set = note => rows("athlete", "update meal_logs set note = $1 where item_key = 'giornata' and day = current_date - 6", [note]);
    await rows("nutri", "update notifications set read_at = now() where title like '%variato i pasti%'");
    await set("Rispetto al piano: −90 kcal. Cambiati: Pranzo, Cena");
    let got = await day();
    expect(got).toHaveLength(1);
    expect(got[0].body).toContain("−90 kcal");
    expect(got[0].link).toMatch(new RegExp(`^/atleti/${ids.athlete}\\?sezione=nutrizione&giorno=\\d{4}-\\d{2}-\\d{2}$`));
    await set("Stasera pizza\nRispetto al piano: −90 kcal. Cambiati: Pranzo, Cena");
    got = await day();
    expect(got).toHaveLength(2);
    expect(got.some(n => n.body.startsWith("Stasera pizza"))).toBe(true);
    await expect(rows("athlete", "select public.meal_own_note('x')")).rejects.toThrow();
  });
});
