// Ricette inserite a mano: coach e suoi atleti (alimentazione) scrivono; badge di autore e suggerimento;
// le ricette degli atleti le vedono gli altri atleti solo quando il coach le condivide.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  nutri: "00000000-0000-0000-0000-0000000000e1", // segue l'alimentazione di athlete e athlete2
  coach: "00000000-0000-0000-0000-0000000000c1", // solo allenamento con athlete
  other: "00000000-0000-0000-0000-0000000000f1", // altro professionista
  athlete: "00000000-0000-0000-0000-0000000000a1",
  athlete2: "00000000-0000-0000-0000-0000000000a2",
  stranger: "00000000-0000-0000-0000-0000000000a9", // atleta di other
  master: "00000000-0000-0000-0000-0000000000ff",
};
let db;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
const add = (key, prof, title, extra = "") => rows(key,
  `insert into recipes (professional_id, title, cat, ingredients${extra ? ", suggested_by" : ""}) values ($1, $2, 'unico', '[{"name":"riso basmati","grams":80}]'${extra ? ", $3" : ""}) returning *`,
  extra ? [ids[prof], title, ids[extra]] : [ids[prof], title]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.nutri}', '${ids.coach}', '${ids.other}');
    update profiles set is_master = true where id = '${ids.master}';
    update profiles set nickname = 'Nave' where id = '${ids.athlete}';
    insert into care_links (athlete_id, professional_id, modules) values
      ('${ids.athlete}', '${ids.nutri}', array['nutrition','checkin']),
      ('${ids.athlete2}', '${ids.nutri}', array['nutrition']),
      ('${ids.athlete}', '${ids.coach}', array['training']),
      ('${ids.stranger}', '${ids.other}', array['nutrition']);`);
});

describe("ricette", () => {
  it("il coach scrive nel suo ricettario e la ricetta nasce condivisa, col suo badge", async () => {
    const [r] = await add("nutri", "nutri", "Pollo al curry");
    expect(r.shared).toBe(true);
    expect(r.author_id).toBe(ids.nutri);
    expect(r.author_name).toBe("nutri");
  });

  it("l'atleta scrive nel ricettario di chi lo segue per l'alimentazione: privata, badge col soprannome", async () => {
    const [r] = await rows("athlete", `insert into recipes (professional_id, title, cat, shared) values ($1, 'Pancake di Nave', 'colazione', true) returning *`, [ids.nutri]);
    expect(r.shared).toBe(false); // non può condividerla da solo
    expect(r.author_name).toBe("Nave");
  });

  it("niente ricette nel ricettario di chi non lo segue per l'alimentazione, né a nome di altri", async () => {
    await expect(add("athlete", "coach", "No")).rejects.toThrow();
    await expect(add("athlete", "other", "No")).rejects.toThrow();
    await expect(add("athlete", "athlete", "No")).rejects.toThrow();
    const [r] = await rows("athlete2", `insert into recipes (professional_id, author_id, title, cat) values ($1, $2, 'Finto', 'dolce') returning author_id`, [ids.nutri, ids.athlete]).catch(() => [null]);
    expect(r?.author_id ?? ids.athlete2).toBe(ids.athlete2); // author_id non si sceglie
  });

  it("gli altri atleti vedono le ricette condivise del coach, non quelle private di un compagno", async () => {
    const titles = async key => (await rows(key, "select title from recipes order by title")).map(r => r.title);
    expect(await titles("athlete2")).toEqual(["Pollo al curry"]);
    expect(await titles("athlete")).toEqual(["Pancake di Nave", "Pollo al curry"]);
    expect(await titles("nutri")).toEqual(["Pancake di Nave", "Pollo al curry"]);
    expect(await titles("master")).toEqual(["Pancake di Nave", "Pollo al curry"]);
    expect(await titles("coach")).toEqual([]);
    expect(await titles("other")).toEqual([]);
    expect(await titles("stranger")).toEqual([]);
  });

  it("solo il coach condivide la ricetta di un atleta; poi la vedono gli altri suoi atleti", async () => {
    await expect(rows("athlete", "update recipes set shared = true where title = 'Pancake di Nave'")).rejects.toThrow();
    await rows("nutri", "update recipes set shared = true where title = 'Pancake di Nave'");
    expect((await rows("athlete2", "select author_name from recipes where title = 'Pancake di Nave'"))[0].author_name).toBe("Nave");
  });

  it("badge 'suggerita da': solo il coach o un suo atleta", async () => {
    const [r] = await add("nutri", "nutri", "Bowl suggerita", "athlete");
    expect(r.suggested_name).toBe("Nave");
    await expect(add("nutri", "nutri", "No", "stranger")).rejects.toThrow();
  });

  it("modifica e cancella l'autore o il coach; un compagno no", async () => {
    expect(await rows("athlete2", "update recipes set title = 'Rubata' where title = 'Pancake di Nave' returning id")).toHaveLength(0);
    expect(await rows("athlete2", "delete from recipes where title = 'Pancake di Nave' returning id")).toHaveLength(0);
    expect(await rows("athlete", "update recipes set title = 'Pancake proteici di Nave' where title = 'Pancake di Nave' returning id")).toHaveLength(1);
    expect(await rows("athlete", "delete from recipes where title = 'Pollo al curry' returning id")).toHaveLength(0);
    expect(await rows("nutri", "delete from recipes where title = 'Pancake proteici di Nave' returning id")).toHaveLength(1);
  });
});
