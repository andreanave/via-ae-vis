// Password iniziali rimaste nella cronologia pubblica (Nave 26/12): chi ha ancora quella non entra più, gli altri non cambiano.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { expect, it } from "vitest";

it("cambia la password e chiude le sessioni solo a chi ha ancora quella vecchia", async () => {
  const file = "20261228110000_password_vecchie.sql", old = "valore-di-prova", id = n => `00000000-0000-0000-0000-0000000000a${n}`;
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  await db.exec("create schema if not exists extensions; create extension if not exists pgcrypto with schema extensions; alter table auth.users add column if not exists recovery_token text;");
  for (const f of readdirSync("supabase/migrations").sort().filter(f => f < file)) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [n, pw] of [[1, old], [2, "scelta-da-lui"]]) {
    await db.query("insert into auth.users (id, email, encrypted_password) values ($1, $2, $3)", [id(n), `a${n}@prova.test`, pw]);
    await db.query("insert into auth.sessions (user_id) values ($1)", [id(n)]);
  }
  const profiles = (await db.query("select * from profiles order by id")).rows;
  // Al posto di una delle impronte vere, quella del valore di prova.
  await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8").replace("fc41c0a980c7bc39af0ef7a990be3451", createHash("md5").update(old).digest("hex")));
  const users = (await db.query("select encrypted_password p from auth.users order by id")).rows.map(r => r.p);
  expect(users[0]).toMatch(/^\$2a\$10\$/);
  expect(users[1]).toBe("scelta-da-lui");
  expect((await db.query("select user_id from auth.sessions")).rows).toEqual([{ user_id: id(2) }]);
  expect((await db.query("select * from profiles order by id")).rows).toEqual(profiles);
}, 60_000);
