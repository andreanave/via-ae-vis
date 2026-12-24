// Avvio di un nuovo atleta: questionari del coach, scheda anamnestica e stato dell'avvio. Chi vede e chi scrive cosa.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-0000000000a1",
  athlete2: "00000000-0000-0000-0000-0000000000a2",
  coach: "00000000-0000-0000-0000-0000000000c1",
  nutri: "00000000-0000-0000-0000-0000000000e1",
  other: "00000000-0000-0000-0000-0000000000f1",
  master: "00000000-0000-0000-0000-0000000000ff",
};
let db;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
const FORM = JSON.stringify({ name: "Base", sections: [{ title: "Obiettivi", questions: [{ key: "goal", label: "Obiettivo", type: "text" }] }] });

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) {
    await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  }
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)",
      [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.nutri}', '${ids.other}');
    update profiles set is_master = true where id = '${ids.master}';
    insert into care_links (athlete_id, professional_id, modules) values
      ('${ids.athlete}', '${ids.coach}', array['training','nutrition','checkin']),
      ('${ids.athlete}', '${ids.nutri}', array['nutrition']),
      ('${ids.athlete2}', '${ids.other}', array['training']);`);
});

describe("questionari del coach", () => {
  it("il professionista crea i suoi, uno solo come base", async () => {
    const [f] = await rows("coach", "insert into intake_forms (name, sections, is_default) values ('Base', '[]', true) returning id, professional_id");
    expect(f.professional_id).toBe(ids.coach);
    await expect(rows("coach", "insert into intake_forms (name, sections, is_default) values ('Altro', '[]', true)")).rejects.toThrow();
    expect(await rows("coach", "insert into intake_forms (name, sections) values ('Altro', '[]') returning id")).toHaveLength(1);
  });

  it("l'atleta non ne crea e non vede quelli del coach; un altro coach nemmeno; il master li legge", async () => {
    await expect(rows("athlete", "insert into intake_forms (name, sections) values ('X', '[]')")).rejects.toThrow();
    expect(await rows("athlete", "select id from intake_forms")).toHaveLength(0);
    expect(await rows("other", "select id from intake_forms")).toHaveLength(0);
    expect(await rows("master", "select id from intake_forms")).toHaveLength(2);
    await expect(rows("other", `insert into intake_forms (professional_id, name, sections) values ('${ids.coach}', 'X', '[]')`)).rejects.toThrow();
  });
});

describe("scheda anamnestica dell'atleta", () => {
  it("la manda solo un professionista che segue l'atleta, a proprio nome", async () => {
    await expect(rows("other", `insert into athlete_intakes (athlete_id, professional_id, form) values ('${ids.athlete}', '${ids.other}', $1)`, [FORM])).rejects.toThrow();
    await expect(rows("athlete", `insert into athlete_intakes (athlete_id, professional_id, form) values ('${ids.athlete}', '${ids.coach}', $1)`, [FORM])).rejects.toThrow();
    await expect(rows("nutri", `insert into athlete_intakes (athlete_id, professional_id, form) values ('${ids.athlete}', '${ids.coach}', $1)`, [FORM])).rejects.toThrow();
    expect(await rows("coach", `insert into athlete_intakes (athlete_id, professional_id, form) values ('${ids.athlete}', '${ids.coach}', $1) returning id`, [FORM])).toHaveLength(1);
  });

  it("la vedono l'atleta, chi l'ha mandata e il master; non l'altro professionista né altri", async () => {
    expect(await rows("athlete", "select id from athlete_intakes")).toHaveLength(1);
    expect(await rows("coach", "select id from athlete_intakes")).toHaveLength(1);
    expect(await rows("master", "select id from athlete_intakes")).toHaveLength(1);
    expect(await rows("nutri", "select id from athlete_intakes")).toHaveLength(0);
    expect(await rows("other", "select id from athlete_intakes")).toHaveLength(0);
    expect(await rows("athlete2", "select id from athlete_intakes")).toHaveLength(0);
  });

  it("l'atleta scrive le risposte ma non il questionario; il coach il contrario", async () => {
    await rows("athlete", `update athlete_intakes set answers = '{"goal":"forza"}' where athlete_id = '${ids.athlete}'`);
    await expect(rows("athlete", `update athlete_intakes set form = '{}' where athlete_id = '${ids.athlete}'`)).rejects.toThrow(/intake_form_locked/);
    await expect(rows("coach", `update athlete_intakes set answers = '{}' where athlete_id = '${ids.athlete}'`)).rejects.toThrow(/intake_answers_locked/);
    await expect(rows("coach", `update athlete_intakes set status = 'done' where athlete_id = '${ids.athlete}'`)).rejects.toThrow(/intake_only_athlete_sends/);
    expect(await rows("athlete2", `update athlete_intakes set answers = '{}' returning id`)).toHaveLength(0);
  });

  it("dopo l'invio l'atleta non la cambia più, finché il coach non la riapre", async () => {
    const [r] = await rows("athlete", `update athlete_intakes set status = 'done' where athlete_id = '${ids.athlete}' returning submitted_at`);
    expect(r.submitted_at).toBeTruthy();
    await expect(rows("athlete", `update athlete_intakes set answers = '{}' where athlete_id = '${ids.athlete}'`)).rejects.toThrow(/intake_already_sent/);
    const [o] = await rows("coach", `update athlete_intakes set status = 'sent' where athlete_id = '${ids.athlete}' returning submitted_at`);
    expect(o.submitted_at).toBeNull();
    expect(await rows("athlete", `update athlete_intakes set answers = '{"goal":"massa"}' returning answers`)).toEqual([{ answers: { goal: "massa" } }]);
  });

  it("un professionista che smette di seguire l'atleta non la vede più", async () => {
    await db.exec(`update care_links set status = 'ended' where athlete_id = '${ids.athlete}' and professional_id = '${ids.coach}'`);
    expect(await rows("coach", "select id from athlete_intakes")).toHaveLength(0);
    // La riapertura non la fa il coach (link_reopen_forbidden): qui la fa il database, senza una persona collegata.
    await db.exec(`select set_config('request.jwt.claim.sub', '', false);
      update care_links set status = 'active' where athlete_id = '${ids.athlete}' and professional_id = '${ids.coach}'`);
  });
});

describe("stato dell'avvio", () => {
  it("lo chiude il professionista del collegamento, non l'atleta", async () => {
    expect(await rows("athlete", `update care_links set setup_done_at = now() returning id`)).toHaveLength(0);
    expect(await rows("coach", `update care_links set setup_done_at = now() where athlete_id = '${ids.athlete}' returning setup_done_at`)).toHaveLength(1);
    expect((await rows("athlete", `select setup_done_at from care_links where professional_id = '${ids.coach}'`))[0].setup_done_at).toBeTruthy();
  });
});
