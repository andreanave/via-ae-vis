// Due studi nello stesso database (Nave 23/12): chi sta nello studio B non legge, non cambia, non elimina e non scrive
// nulla dello studio A. Le tabelle si leggono dallo schema: una tabella nuova entra nella prova da sola.
// Compreso il caso di un atleta passato dallo studio B allo studio A: il vecchio coach non vede quello che è suo adesso.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const id = s => `00000000-0000-0000-0000-${s.padStart(12, "0")}`;
const A = { coach: id("a1"), collega: id("a2"), atleta: id("a3"), spostato: id("a4") };
const B = { coach: id("b1"), collega: id("b2"), atleta: id("b3"), estraneo: id("b4") };
const STUDIO = { a: id("d1"), b: id("d2") };
const LINK = { a: id("e1"), spostatoA: id("e2"), spostatoB: id("e3"), b: id("e4") };

// Il catalogo degli alimenti è di tutti: si legge da ogni studio, ma lo cambia solo il master.
const SHARED = new Set(["foods", "food_versions"]);

let db;
let tables;
const as = async (uid, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try { return await fn(); } finally { await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false);"); }
};
const attempt = async (sql, params) => {
  await db.exec("begin");
  try { return (await db.query(sql, params)).affectedRows ?? 0; } catch (e) { return e.code; } finally { await db.exec("rollback"); }
};
const all = async sql => (await db.query(sql)).rows;

const ATHLETE = /^(athlete_id|sender_id)$/;
const COACH = /^(professional_id|coach_id|owner_id|created_by|invited_by|reviewed_by|studio_id)$/;

// Riempie ogni tabella con righe dello studio A: una per ogni valore ammesso delle colonne a scelta (stato, visibilità…),
// scritte sia a nome del coach sia a nome dell'atleta dove la colonna non dice di chi è.
async function fill() {
  const cols = await all(`select c.relname as t, a.attname as col, a.attnum, format_type(a.atttypid, a.atttypmod) as type, a.attnotnull as nn, a.atthasdef as def,
      a.attidentity as ident, a.attgenerated as gen,
      (select array_agg(f.confrelid::regclass::text) from pg_constraint f where f.contype = 'f' and f.conrelid = c.oid and f.conkey = array[a.attnum]) as ref,
      (select string_agg(pg_get_constraintdef(k.oid), ' ') from pg_constraint k where k.contype = 'c' and k.conrelid = c.oid and k.conkey = array[a.attnum]) as chk
    from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1, 3`);
  tables = [...new Set(cols.map(c => c.t))].map(t => ({ t, cols: cols.filter(c => c.t === t) }));
  const uid = (t, n) => id((tables.findIndex(x => x.t === t) + 1).toString(16).padStart(3, "0") + "f" + n.toString(16).padStart(4, "0"));
  for (const c of await all(`select conrelid::regclass::text as t, conname from pg_constraint where (contype = 'c' or condeferrable) and connamespace = 'public'::regnamespace`)) {
    await db.exec(`alter table ${c.t} drop constraint "${c.conname}"`);
  }
  await db.exec("set session_replication_role = replica");
  const keep = new Set(["profiles", "studios", "studio_members", "care_links"]);
  for (const { t, cols: cs } of tables) {
    if (keep.has(t)) continue;
    const choices = cs.flatMap(c => (/text/.test(c.type) && !/\[\]/.test(c.type) && c.chk?.includes("ANY") ? [...c.chk.matchAll(/'([^']*)'::text/g)].map(m => ({ [c.col]: m[1] })) : []))
      .concat(cs.filter(c => c.type === "boolean").flatMap(c => [{ [c.col]: true }, { [c.col]: false }]));
    let n = 0;
    for (const pick of [{}, ...choices]) {
      for (const who of [{ a: A.atleta, l: LINK.a }, { a: A.spostato, l: LINK.spostatoA }]) {
        for (const other of [A.coach, who.a]) {
          n += 1;
          const row = {};
          for (const c of cs) {
            const refs = (c.ref || []).map(r => r.replace(/"/g, ""));
            if (c.ident || c.gen) continue;
            if (c.col in pick) row[c.col] = pick[c.col];
            else if (refs.includes("profiles") || c.col === "athlete") row[c.col] = ATHLETE.test(c.col) ? who.a : COACH.test(c.col) ? A.coach : other;
            else if (refs.includes("studios")) row[c.col] = STUDIO.a;
            else if (refs.includes("care_links")) row[c.col] = who.l;
            else if (refs.length) row[c.col] = refs[0] === t ? null : uid(refs[0], 1);
            else if (c.col === "id" && c.type === "uuid") row[c.col] = uid(t, n);
            else if (c.def) continue;
            else if (c.type === "uuid") row[c.col] = c.nn ? uid(t, n) : null;
            else if (/\[\]/.test(c.type)) row[c.col] = [];
            else if (/json/.test(c.type)) row[c.col] = {};
            else if (/date|time/.test(c.type)) row[c.col] = c.type.startsWith("time ") ? "10:00" : "2026-12-01";
            else if (/int|numeric|double|real/.test(c.type)) row[c.col] = n;
            else if (c.type === "boolean") row[c.col] = false;
            else row[c.col] = `${t} ${n}`;
          }
          const names = Object.keys(row).map(k => `"${k}"`).join(", ");
          if (!names) { await db.exec(`insert into public.${t} default values on conflict do nothing`); continue; }
          // Le chiavi doppie si saltano: basta che la tabella abbia almeno una riga per persona.
          await db.query(`insert into public.${t} (${names}) select ${names} from jsonb_populate_record(null::public.${t}, $1) on conflict do nothing`, [JSON.stringify(row)]);
        }
      }
    }
  }
  await db.exec("set session_replication_role = origin");
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [k, uid] of Object.entries({ ...Object.fromEntries(Object.entries(A).map(([k2, v]) => [`A ${k2}`, v])), ...Object.fromEntries(Object.entries(B).map(([k2, v]) => [`B ${k2}`, v])) })) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [uid, `${k.replace(" ", ".")}@test.local`, JSON.stringify({ full_name: k })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${A.coach}', '${A.collega}', '${B.coach}', '${B.collega}');
    insert into studios (id, name, created_by) values ('${STUDIO.a}', 'Studio A', '${A.coach}'), ('${STUDIO.b}', 'Studio B', '${B.coach}');
    insert into studio_members (studio_id, profile_id, role) values ('${STUDIO.a}', '${A.coach}', 'owner'), ('${STUDIO.a}', '${A.collega}', 'member'),
      ('${STUDIO.b}', '${B.coach}', 'owner'), ('${STUDIO.b}', '${B.collega}', 'member');
    insert into care_links (id, athlete_id, professional_id, studio_id, modules, status, community) values
      ('${LINK.a}', '${A.atleta}', '${A.coach}', '${STUDIO.a}', array['training','nutrition','checkin'], 'active', 'on'),
      ('${LINK.spostatoB}', '${A.spostato}', '${B.coach}', '${STUDIO.b}', array['training','nutrition','checkin'], 'ended', 'on'),
      ('${LINK.spostatoA}', '${A.spostato}', '${A.coach}', '${STUDIO.a}', array['training','nutrition','checkin'], 'active', 'on'),
      ('${LINK.b}', '${B.atleta}', '${B.coach}', '${STUDIO.b}', array['training','nutrition','checkin'], 'active', 'on');`);
  await fill();
});

describe("lo studio B non entra nello studio A", () => {
  it("la prova copre ogni tabella", async () => {
    const empty = [];
    for (const { t } of tables) if (!(await all(`select count(*)::int as n from public.${t}`))[0].n) empty.push(t);
    expect(empty).toEqual([]);
  });

  const mine = [...Object.values(B), STUDIO.b, LINK.b, LINK.spostatoB];
  const ofA = j => { const s = JSON.stringify(j); return [...Object.values(A), STUDIO.a, LINK.a, LINK.spostatoA].some(v => s.includes(v)) && !mine.some(v => s.includes(v)); };

  it("non legge niente", async () => {
    const seen = [];
    for (const [name, uid] of Object.entries(B)) await as(uid, async () => {
      for (const { t } of tables) {
        if (SHARED.has(t)) continue;
        const rows = await all(`select to_jsonb(x) as j from public.${t} x`).catch(() => []);
        if (rows.some(r => !mine.some(v => JSON.stringify(r.j).includes(v)))) seen.push(`${name}: ${t}`);
      }
    });
    expect(seen).toEqual([]);
  });

  it("chi ha davvero accesso legge le stesse righe (la prova non passa a vuoto)", async () => {
    const count = await as(A.coach, async () => {
      let n = 0;
      for (const { t } of tables) if ((await all(`select to_jsonb(x) as j from public.${t} x`).catch(() => [])).some(r => ofA(r.j))) n += 1;
      return n;
    });
    expect(count).toBeGreaterThan(50);
  });

  it("non cambia e non elimina niente", async () => {
    // Le righe che ognuno ha di suo: profilo, studio e rapporti con il coach B.
    const own = { profiles: 1, studios: 1, care_links: 2 };
    const done = [];
    for (const [name, uid] of Object.entries(B)) await as(uid, async () => {
      for (const { t, cols } of tables) for (const sql of [`delete from public.${t}`, `update public.${t} set "${cols[0].col}" = "${cols[0].col}"`]) {
        const r = await attempt(sql);
        if (typeof r === "number" && r > (own[t] || 0)) done.push(`${name}: ${sql} (${r})`);
      }
    });
    expect(done).toEqual([]);
  });

  it("non scrive niente al posto dello studio A, neanche firmando con il proprio nome", async () => {
    // Senza chiavi già usate e senza colonne che decide il database: resta solo la regola di accesso.
    const refused = r => r === "42501" || r === "P0001";
    const rows = [];
    for (const { t, cols } of tables) for (const { j } of await all(`select to_jsonb(x) as j from public.${t} x`)) {
      if (ofA(j)) rows.push({ t, j, names: cols.filter(c => !c.ident && !c.gen).map(c => `"${c.col}"`).join(", ") });
    }
    const done = new Set();
    for (const [name, uid] of Object.entries(B)) await as(uid, async () => {
      for (const { t, j, names } of rows) for (const signed of [false, true]) {
        const text = signed ? JSON.stringify(j).replaceAll(A.coach, uid) : JSON.stringify(j);
        // Regole di un coach OPPURE di uno studio, mai tutte e due: lo garantisce un controllo che fill() ha tolto.
        if (signed && t === "practice_settings") continue;
        // Firmata con il mio nome non riguarda più nessuno dello studio A: è una riga mia (preferenze, modelli, «già visto»).
        if (signed && !ofA(JSON.parse(text.replaceAll(uid, "")))) continue;
        const r = await attempt(`insert into public.${t} (${names}) select ${names} from jsonb_populate_record(null::public.${t}, $1)`, [text]);
        if (!refused(r)) done.add(`${name}: ${t}${signed ? " firmato" : ""} (${r})`);
      }
    });
    expect([...done]).toEqual([]);
  });

  it("non vede i file: foto profilo, bacheca, vocali e PDF della dieta", async () => {
    const files = [["avatars", `${A.atleta}/a.jpg`], ["avatars", `${A.spostato}/a.jpg`], ["community", `${STUDIO.a}/${A.atleta}/a.jpg`], ["community", `${A.coach}/${A.atleta}/a.jpg`],
      ["chat-audio", `${LINK.a}/a.webm`], ["chat-audio", `${LINK.spostatoA}/a.webm`], ["nutrition-pdfs", `${A.atleta}/a.pdf`], ["nutrition-pdfs", `${A.spostato}/a.pdf`]];
    for (const [b, n] of files) await db.query("insert into storage.objects (bucket_id, name) values ($1, $2)", [b, n]);
    const read = uid => as(uid, () => all("select bucket_id, name from storage.objects"));
    expect((await read(A.coach)).length).toBeGreaterThanOrEqual(7);
    for (const uid of [B.collega, B.atleta, B.estraneo]) expect(await read(uid)).toEqual([]);
    // L'ex coach può ancora vedere al massimo la foto profilo di chi ha seguito (la vecchia chat resta sua).
    expect((await read(B.coach)).filter(f => f.bucket_id !== "avatars")).toEqual([]);
  });
}, 60000);

describe("inviti e rapporti tra studi", () => {
  it("un coach non può invitare a nome di un altro studio", async () => {
    const invite = studio => as(B.coach, () => all(`insert into invites (email, invited_by, studio_id) values ('x@test.local', '${B.coach}', ${studio ? `'${studio}'` : "null"}) returning id`));
    await expect(invite(STUDIO.a)).rejects.toThrow(/studio_forbidden/);
    expect(await invite(STUDIO.b)).toHaveLength(1);
    expect(await invite(null)).toHaveLength(1);
  });

  it("codice, durata e accettazione dell'invito li decide il database", async () => {
    const token = id("f1");
    const [i] = await as(B.coach, () => all(`insert into invites (email, invited_by, token, expires_at, accepted_at, accepted_by, with_demo)
      values ('y@test.local', '${B.coach}', '${token}', now() + interval '5 years', now(), '${A.atleta}', true) returning *`));
    expect(i.token).not.toBe(token);
    expect(i).toMatchObject({ accepted_at: null, accepted_by: null, with_demo: false });
    expect(new Date(i.expires_at) - Date.now()).toBeLessThan(31 * 86400000);
  });

  it("un rapporto chiuso non lo riapre l'ex coach, ma l'atleta che accetta un nuovo invito sì", async () => {
    await expect(as(B.coach, () => db.query(`update care_links set status = 'active' where id = '${LINK.spostatoB}'`))).rejects.toThrow(/link_reopen_forbidden/);
    const [{ token }] = await as(B.coach, () => all(`insert into invites (email, invited_by, modules) values ('a.spostato@test.local', '${B.coach}', array['training']) returning token`));
    await db.exec("begin");
    await db.exec("select set_config('request.jwt.claim.email', 'A.spostato@test.local', false)");
    await as(A.spostato, () => db.query("select accept_invite($1, true, true, 'v1')", [token]));
    expect((await all(`select status from care_links where id = '${LINK.spostatoB}'`))[0].status).toBe("active");
    await db.exec("rollback");
  });
});

describe("chi ha una storia non si elimina per sbaglio", () => {
  it("il database rifiuta, anche dall'accesso; con l'OK esplicito nella transazione passa", async () => {
    await expect(db.query(`delete from auth.users where id = '${A.atleta}'`)).rejects.toThrow(/person_has_history/);
    await expect(db.query(`delete from auth.users where id = '${A.coach}'`)).rejects.toThrow(/person_has_history/);
    await db.exec(`begin; select set_config('app.delete_person', '${B.atleta}', true); delete from auth.users where id = '${B.atleta}'; rollback;`);
    // Con righe in ogni tabella: nessun vincolo ferma una cancellazione chiesta (master_delete_account).
    await db.exec(`begin; select set_config('app.delete_person', '${A.atleta}', true); delete from invites where accepted_by = '${A.atleta}'; delete from auth.users where id = '${A.atleta}'; rollback;`);
    await db.exec(`begin; delete from auth.users where id = '${B.estraneo}'; rollback;`);
  });

  it("nessuno dall'app può svuotare una tabella", async () => {
    const left = await all(`select table_name, privilege_type from information_schema.role_table_grants
      where table_schema = 'public' and grantee in ('anon', 'authenticated') and privilege_type in ('TRUNCATE', 'REFERENCES', 'TRIGGER')`);
    expect(left).toEqual([]);
  });
});
