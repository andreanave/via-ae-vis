// Il seed dei dati di prova gira sul database con le migrazioni e si può rieseguire senza doppioni.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

let db;
const count = async sql => Number((await db.query(sql)).rows[0].n);
const NOVA = ["franchino@test.it", "avvio@test.it", "giulia.bassi@test.it", "luca.ferri@test.it", "marco.riva@test.it", "sara.lodi@test.it"];
const STUDIO_NOVA = readFileSync("supabase/migrations/20261224102000_studio_nova.sql", "utf8");
const SEED = readFileSync("supabase/seed/demo.sql", "utf8");

// Database con le migrazioni e gli account di prova, pronto per il seed.
const freshDb = async () => {
  const db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  // Colonne e funzioni di Supabase Auth usate dal seed, ridotte al minimo.
  await db.exec(`
    alter table auth.users add column if not exists instance_id uuid, add column if not exists aud text, add column if not exists role text,
      add column if not exists encrypted_password text, add column if not exists email_confirmed_at timestamptz, add column if not exists raw_app_meta_data jsonb,
      add column if not exists created_at timestamptz, add column if not exists updated_at timestamptz, add column if not exists confirmation_token text,
      add column if not exists recovery_token text, add column if not exists email_change_token_new text, add column if not exists email_change text,
      add column if not exists email_change_token_current text, add column if not exists phone_change text, add column if not exists phone_change_token text,
      add column if not exists reauthentication_token text;
    create table if not exists auth.identities (provider_id text, user_id uuid, identity_data jsonb, provider text,
      last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
    create function gen_salt(text) returns text language sql as $$ select 'salt' $$;
    create function crypt(text, text) returns text language sql as $$ select md5($1 || $2) $$;
    insert into auth.users (id, email, raw_user_meta_data) values
      ('00000000-0000-0000-0000-0000000000c1', 'rugge@test.it', '{"full_name":"Rugge (test)"}'),
      ('00000000-0000-0000-0000-0000000000a1', 'atleta@test.it', '{"full_name":"Nave Test"}');
    insert into auth.identities (provider_id, user_id, identity_data, provider) values ('00000000-0000-0000-0000-0000000000a1',
      '00000000-0000-0000-0000-0000000000a1', '{"sub":"00000000-0000-0000-0000-0000000000a1","email":"atleta@test.it"}', 'email');
    update profiles set role = 'professional' where id = '00000000-0000-0000-0000-0000000000c1';
    insert into studios (id, name, created_by) values ('00000000-0000-0000-0000-0000000000d1', 'Vis ae Vis', '00000000-0000-0000-0000-0000000000c1');
    insert into studio_members values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'owner'),
      ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', 'member');
    insert into care_links (athlete_id, professional_id, studio_id, modules) values
      ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1', array['training','nutrition','checkin']);
    insert into programs (id, athlete_id, professional_id, name, status) values
      ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', 'Scheda di prova', 'active');
    insert into program_sessions (id, program_id, position, name) values
      ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000b1', 0, 'A · Spinta'),
      ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000b1', 1, 'B · Tirata');
    insert into session_exercises (session_id, position, name, sets, reps, load) values
      ('00000000-0000-0000-0000-0000000000e1', 0, 'Panca piana con bilanciere', 4, '6-8', '70 kg'),
      ('00000000-0000-0000-0000-0000000000e1', 1, 'Croci ai cavi', 3, '12-15', ''),
      ('00000000-0000-0000-0000-0000000000e2', 0, 'Trazioni alla sbarra', 4, '6-8', '');
    update session_exercises set bodyweight = true where name = 'Trazioni alla sbarra';
  `);
  return db;
};

beforeAll(async () => { db = await freshDb(); }, 60_000);

const totals = async () => ({
  athletes: await count("select count(*) n from care_links"),
  daily: await count("select count(*) n from daily_entries"),
  weekly: await count("select count(*) n from weekly_checkins where status = 'confirmed'"),
  workouts: await count("select count(*) n from workout_logs"),
  sets: await count("select count(*) n from set_logs"),
  messages: await count("select count(*) n from messages"),
  notifications: await count("select count(*) n from notifications"),
  tasks: await count("select count(*) n from coach_tasks"),
  meals: await count("select count(*) n from meal_logs where kind = 'meal'"),
  mealNotes: await count("select count(*) n from meal_logs where note <> ''"),
  supplements: await count("select count(*) n from meal_logs where kind = 'supplement'"),
});

describe("seed dei dati di prova", () => {
  it("crea atleti, check-in, sedute, chat e agenda", async () => {
    await db.exec(SEED);
    // Sul database vero la migrazione di Studio Nova arriva quando i dati di prova ci sono già.
    await db.exec(STUDIO_NOVA);
    const t = await totals();
    expect(t.athletes).toBe(10);
    expect(t.daily).toBeGreaterThan(5 * 30);
    expect(t.weekly).toBeGreaterThanOrEqual(16);
    expect(t.workouts).toBeGreaterThan(30);
    expect(t.sets).toBeGreaterThan(100);
    expect(t.messages).toBe(16);
    expect(t.notifications).toBe(3);
    expect(t.tasks).toBe(5);
    // Diario dei pasti: il numero esatto dipende dai giorni A/B della settimana (vedi il blocco sotto).
    expect(t.meals).toBe(await expectedMeals(db));
    expect(t.mealNotes).toBeGreaterThan(0);
    expect(t.supplements).toBeGreaterThan(5);
    const [snap] = (await db.query(`select snapshot from weekly_checkins w join auth.users u on u.id = w.athlete_id
      where u.email = 'marco.riva@test.it' order by week_end desc limit 1`)).rows;
    expect(snap.snapshot.weight.count).toBeGreaterThan(0);
    expect(snap.snapshot.workouts_done.origin).toBe("override");
    // I trigger delle notifiche tornano attivi.
    const triggers = await count(`select count(*) n from pg_trigger where tgname in ('weekly_notify','messages_notify','checkin_comment_notify','meal_note_notify') and tgenabled = 'O'`);
    expect(triggers).toBe(4);
  });

  it("Valentina Navetta (vals@test.it): solo alimentazione e check-in, nessun dato finto", async () => {
    const [v] = (await db.query(`select p.full_name, p.role, cl.modules, cl.studio_id, u.encrypted_password
      from auth.users u join profiles p on p.id = u.id join care_links cl on cl.athlete_id = u.id where u.email = 'vals@test.it'`)).rows;
    expect(v).toMatchObject({ full_name: "Valentina Navetta", role: "athlete", modules: ["nutrition", "checkin"] });
    expect(v.studio_id).toBe("00000000-0000-0000-0000-0000000000d1");
    // Repository pubblica: nel file non ci sono password, nemmeno cifrate. L'account nasce con una casuale.
    expect(v.encrypted_password).toBeTruthy();
    expect(SEED).not.toMatch(/\$2[aby]\$\d/);
    const mine = t => count(`select count(*) n from ${t} x join auth.users u on u.id = x.athlete_id where u.email = 'vals@test.it'`);
    expect(await mine("checkin_settings")).toBe(1);
    const [{ config }] = (await db.query(`select c.config from checkin_settings c join auth.users u on u.id = c.athlete_id where u.email = 'vals@test.it'`)).rows;
    const asked = [...config.evening, ...config.weekly.map(w => w.key ?? w)];
    for (const k of ["training_enjoyment", "workouts_done", "workouts_comment"]) expect(asked).not.toContain(k);
    expect(asked).toContain("steps");
    for (const t of ["nutrition_plans", "meal_logs", "daily_entries", "weekly_checkins", "programs"]) expect(await mine(t)).toBe(0);
  });

  it("Andrea Navetta (nave@test.it): scheda Upper / Lower dalle sue schermate, nessuno storico finto", async () => {
    const [p] = (await db.query(`select p.id, p.name, p.status, p.training_weekdays from programs p join auth.users u on u.id = p.athlete_id
      where u.email = 'nave@test.it'`)).rows;
    expect(p).toMatchObject({ name: "Upper / Lower", status: "active" });
    const sessions = (await db.query(`select s.name, count(e.id)::int n from program_sessions s join session_exercises e on e.session_id = s.id
      where s.program_id = $1 group by s.name, s.position order by s.position`, [p.id])).rows;
    expect(sessions).toEqual([{ name: "Upper 1", n: 7 }, { name: "Lower 1", n: 8 }, { name: "Upper 2", n: 6 }, { name: "Lower 2", n: 7 }]);
    // Ogni esercizio è nel catalogo del coach con il gruppo muscolare; i video sono quelli del catalogo.
    const loose = await count(`select count(*) n from session_exercises e left join exercises x on x.id = e.exercise_id
      join program_sessions s on s.id = e.session_id where s.program_id = '${p.id}' and (x.id is null or x.muscle_group is null)`);
    expect(loose).toBe(0);
    const [legCurl] = (await db.query(`select e.sets, e.set_details from session_exercises e join program_sessions s on s.id = e.session_id
      where s.program_id = $1 and s.name = 'Lower 2' and e.name = 'Leg-curl sdraiata'`, [p.id])).rows;
    // Nave 7/12: 3 serie totali, due top set e un back-off.
    expect(legCurl.sets).toBe(3);
    expect(legCurl.set_details).toHaveLength(3);
    expect(legCurl.set_details.at(-1)).toMatchObject({ reps: "12-15", rir: "0", tempo: "2-0-1-0" });
    const jump = (await db.query(`select e.group_label from session_exercises e join program_sessions s on s.id = e.session_id
      where s.program_id = $1 and s.name = 'Upper 1' and e.group_label is not null order by e.position`, [p.id])).rows;
    expect(jump.map(r => r.group_label)).toEqual(["A1", "A2"]);
    const mine = t => count(`select count(*) n from ${t} x join auth.users u on u.id = x.athlete_id where u.email = 'nave@test.it'`);
    for (const t of ["daily_entries", "weekly_checkins", "workout_logs", "meal_logs"]) expect(await mine(t)).toBe(0);
    // Gli altri atleti tengono la loro copia della scheda vecchia; Toty (10/12) e Pino (13/12) hanno la loro.
    expect(await count(`select count(*) n from programs where status = 'active'`)).toBe(7);
  });

  it("Andrea Totaro (toty@test.it): Push / Pull / Lower con la Push che si ripete, esercizi dal catalogo unico", async () => {
    const p = (await db.query(`select p.* from programs p join auth.users u on u.id = p.athlete_id
      where u.email = 'toty@test.it' and p.status = 'active'`)).rows[0];
    expect(p).toMatchObject({ name: "Push / Pull / Lower", training_weekdays: [1, 2, 4, 5, 6] });
    const sessions = (await db.query(`select id, name from program_sessions where program_id = $1 order by position`, [p.id])).rows;
    expect(sessions.map(x => x.name)).toEqual(["Push", "Pull 1", "Pull 2", "Lower"]);
    const byId = Object.fromEntries(sessions.map(x => [x.id, x.name]));
    expect(p.rotation.map(id => byId[id])).toEqual(["Push", "Pull 1", "Push", "Pull 2", "Lower"]);
    const n = name => count(`select count(*) n from session_exercises e join program_sessions s on s.id = e.session_id
      where s.program_id = '${p.id}' and s.name = '${name}'`);
    expect([await n("Push"), await n("Pull 1"), await n("Pull 2"), await n("Lower")]).toEqual([7, 7, 6, 6]);
    // Esercizi già nel catalogo (stesso video): stessa voce, il nome della riga resta quello di Toty.
    const crunch = (await db.query(`select e.name, c.name catalog from session_exercises e join program_sessions s on s.id = e.session_id
      join exercises c on c.id = e.exercise_id where s.program_id = $1 and e.name like 'Crunch%'`, [p.id])).rows[0];
    expect(crunch).toEqual({ name: "Crunch al cavo con vulken", catalog: "Crunch al cavo" });
    expect(await count(`select count(*) n from session_exercises e join program_sessions s on s.id = e.session_id
      where s.program_id = '${p.id}' and e.exercise_id is null`)).toBe(0);
    expect(await count(`select count(*) n from exercises where name in ('Plank', 'Crunch al cavo', 'Affondi in camminata')`)).toBe(3);
    expect(await count(`select count(*) n from exercises where name = 'Affondi camminati'`)).toBe(0);
  });

  it("Daniele Franco (pino@test.it): Upper / Lower / Push / Pull dalle sue schermate, esercizi dal catalogo unico", async () => {
    const p = (await db.query(`select p.* from programs p join auth.users u on u.id = p.athlete_id
      where u.email = 'pino@test.it' and p.status = 'active'`)).rows[0];
    expect(p).toMatchObject({ name: "Upper / Lower / Push / Pull", training_weekdays: [1, 2, 4, 5] });
    const sessions = (await db.query(`select id, name from program_sessions where program_id = $1 order by position`, [p.id])).rows;
    const byId = Object.fromEntries(sessions.map(x => [x.id, x.name]));
    expect(p.rotation.map(id => byId[id])).toEqual(["Upper", "Lower", "Push", "Pull"]);
    const n = name => count(`select count(*) n from session_exercises e join program_sessions s on s.id = e.session_id
      where s.program_id = '${p.id}' and s.name = '${name}'`);
    expect([await n("Upper"), await n("Lower"), await n("Push"), await n("Pull")]).toEqual([7, 7, 6, 6]);
    // Ogni riga ha la sua voce di catalogo con gruppo muscolare; niente doppioni nel catalogo.
    expect(await count(`select count(*) n from session_exercises e left join exercises x on x.id = e.exercise_id
      join program_sessions s on s.id = e.session_id where s.program_id = '${p.id}' and (x.id is null or x.muscle_group is null)`)).toBe(0);
    expect(await count(`select count(*) n from (select owner_id, name from exercises group by 1, 2 having count(*) > 1) d`)).toBe(0);
    const row = async (sess, name) => (await db.query(`select e.* from session_exercises e join program_sessions s on s.id = e.session_id
      where s.program_id = $1 and s.name = $2 and e.name = $3`, [p.id, sess, name])).rows[0];
    expect(await row("Push", "Spinte su panca 15° al multipower")).toMatchObject({ sets: 2, warmup_sets: 2, load: "Back-off",
      rest_seconds: 210, film: "Prima serie di lato", video_url: "https://youtu.be/qGRESEg715k" });
    expect((await row("Push", "Spinte su panca 15° al multipower")).set_details.at(-1)).toMatchObject({ reps: "8-10", tempo: "2-0-1-0" });
    expect(await row("Lower", "Calf-raise alla leg-press orizzontale")).toMatchObject({ reps: "10", load: "Target set @ 10RM", tempo: "3-3-1-1", rest_seconds: 60 });
    expect(await row("Upper", "Alzate a Y su panca ai cavi doppi")).toMatchObject({ reps: "8-11", rir: "1-0-0", tempo: "2-1-1-1" });
    expect(await row("Push", "Alzate a Y su panca ai cavi doppi")).toMatchObject({ reps: "7-10" });
    expect((await row("Lower", "Leg-curl sdraiata")).video_url).toBe("https://youtu.be/MuBiZewTbXk");
    // Nave 13/12: stacchi con 2 serie allenanti a RIR 1.
    const stacchi = await row("Pull", "Stacchi a gambe semi-tese con bilanciere");
    expect(stacchi.rir).toBe("1-1");
    expect(stacchi.set_details.map(d => d.rir)).toEqual(["1", "1"]);
  });

  it("Guè Fattore (ruggeatleta@test.it): senza anamnesi, Pull 1 / Push / Lower / Pull 2 con RIR per serie", async () => {
    const [g] = (await db.query(`select p.full_name, p.nickname, cl.setup_done_at, cl.modules from auth.users u join profiles p on p.id = u.id
      join care_links cl on cl.athlete_id = u.id where u.email = 'ruggeatleta@test.it'`)).rows;
    expect(g).toMatchObject({ full_name: "Guè Fattore", nickname: "Guė", modules: ["training", "nutrition", "checkin"] });
    expect(g.setup_done_at).not.toBeNull();
    const p = (await db.query(`select p.* from programs p join auth.users u on u.id = p.athlete_id
      where u.email = 'ruggeatleta@test.it' and p.status = 'active'`)).rows[0];
    expect(p).toMatchObject({ name: "Pull / Push / Lower / Pull", training_weekdays: [1, 2, 3, 5] });
    const sessions = (await db.query(`select id, name from program_sessions where program_id = $1 order by position`, [p.id])).rows;
    const byId = Object.fromEntries(sessions.map(x => [x.id, x.name]));
    expect(p.rotation.map(id => byId[id])).toEqual(["Pull 1", "Push", "Lower", "Pull 2"]);
    const n = name => count(`select count(*) n from session_exercises e join program_sessions s on s.id = e.session_id
      where s.program_id = '${p.id}' and s.name = '${name}'`);
    expect([await n("Pull 1"), await n("Push"), await n("Lower"), await n("Pull 2")]).toEqual([5, 8, 5, 5]);
    expect(await count(`select count(*) n from session_exercises e left join exercises x on x.id = e.exercise_id
      join program_sessions s on s.id = e.session_id where s.program_id = '${p.id}' and (x.id is null or x.muscle_group is null)`)).toBe(0);
    expect(await count(`select count(*) n from (select owner_id, name from exercises group by 1, 2 having count(*) > 1) d`)).toBe(0);
    const row = async (sess, name) => (await db.query(`select e.* from session_exercises e join program_sessions s on s.id = e.session_id
      where s.program_id = $1 and s.name = $2 and e.name = $3`, [p.id, sess, name])).rows[0];
    // Un valore di RIR per ogni serie allenante.
    expect(await count(`select count(*) n from session_exercises e join program_sessions s on s.id = e.session_id
      where s.program_id = '${p.id}' and e.rir <> '' and e.rir not like '%-%' and e.sets > 1`)).toBe(0);
    expect(await row("Pull 1", "Lat pulldown plate loaded Prime Strength")).toMatchObject({ sets: 3, warmup_sets: 2, rir: "1-1-0", tempo: "3-1-1-1", rest_seconds: 120 });
    expect((await row("Lower", "Leg-curl machine seduta")).set_details.map(d => [d.reps, d.rir])).toEqual([["7-10", "1"], ["7-10", "0"], ["11-15", "0"]]);
    expect((await row("Pull 2", "Seated row plate loaded Prime Strength")).set_details.map(d => d.reps)).toEqual(["5-7", "8-10", "8-10"]);
    expect(await row("Pull 1", "Ab-roller in piedi")).toMatchObject({ bodyweight: true, reps: "MAX" });
  });

  it("Andrea Navetta (nave@test.it): toglie lo storico prima del 7/12 e tiene quello di oggi, una volta sola", async () => {
    const local = await freshDb();
    const nave = "00000000-0000-0000-0000-0000000000a1";
    await local.exec(`
      insert into daily_entries (athlete_id, day, moment, "values", status) values
        ('${nave}', '2026-12-01', 'morning', '{"weight":{"v":81}}', 'done'),
        ('${nave}', '2026-12-07', 'morning', '{"weight":{"v":80.35}}', 'done');
      insert into workout_logs (id, athlete_id, program_id, session_name, performed_on, status) values
        ('00000000-0000-0000-0000-0000000000f1', '${nave}', '00000000-0000-0000-0000-0000000000b1', 'A · Spinta', '2026-12-06', 'done');
      insert into schedule_overrides (athlete_id, day, kind, source, day_type) values
        ('${nave}', '2026-12-07', 'training', 'manual', 'A'), ('${nave}', '2026-12-10', 'training', null, null);
    `);
    await local.exec(SEED);
    const days = (await local.query(`select day::text from daily_entries where athlete_id = '${nave}'`)).rows.map(r => r.day);
    expect(days).toEqual(["2026-12-07"]);
    expect(Number((await local.query(`select count(*) n from workout_logs where athlete_id = '${nave}'`)).rows[0].n)).toBe(0);
    expect((await local.query(`select day::text from schedule_overrides where athlete_id = '${nave}'`)).rows).toEqual([{ day: "2026-12-07" }]);
    // Rieseguito non tocca più niente: quello che Nave registra dopo resta.
    await local.exec(`insert into daily_entries (athlete_id, day, moment, "values", status) values ('${nave}', '2026-12-06', 'evening', '{}', 'done')`);
    await local.exec(SEED);
    expect(Number((await local.query(`select count(*) n from daily_entries where athlete_id = '${nave}'`)).rows[0].n)).toBe(2);
    // Il Leg-curl caricato il 7/12 con 4 serie passa a 3 (due top set e un back-off).
    await local.exec(`update session_exercises set sets = 4, notes = '3 serie a 7-10 e poi 1 di back-off a 12-15.',
      set_details = '[{},{},{},{}]' where id = md5('seed:nave:sx:4:5')::uuid`);
    await local.exec(SEED);
    const [lc] = (await local.query(`select sets, jsonb_array_length(set_details) n from session_exercises where id = md5('seed:nave:sx:4:5')::uuid`)).rows;
    expect(lc).toEqual({ sets: 3, n: 3 });
    await local.close();
  }, 60_000);

  it("account del 7/12: nomi, soprannomi, indirizzi nuovi e tutti nello studio di Ruggero", async () => {
    const people = (await db.query(`select u.email, p.full_name, p.nickname, p.role, u.encrypted_password pw,
        (select count(*)::int from auth.identities i where i.user_id = u.id and i.identity_data->>'email' = u.email) ids,
        (select count(*)::int from studio_members m where m.profile_id = u.id and m.studio_id = '00000000-0000-0000-0000-0000000000d1') studio
      from auth.users u join profiles p on p.id = u.id order by u.email`)).rows;
    const by = Object.fromEntries(people.map(r => [r.email, r]));
    expect(by["atleta@test.it"]).toBeUndefined();
    expect(by["comune@test.it"]).toBeUndefined();
    // Stesso account di prima: l'id non cambia, solo l'indirizzo.
    expect((await db.query(`select id from auth.users where email = 'nave@test.it'`)).rows[0].id).toBe("00000000-0000-0000-0000-0000000000a1");
    expect(by["nave@test.it"]).toMatchObject({ full_name: "Andrea Navetta", nickname: "Nave", role: "athlete" });
    expect(by["rugge@test.it"]).toMatchObject({ full_name: "Dott. Ruggero Fattore", role: "professional" });
    expect(by["vals@test.it"]).toMatchObject({ full_name: "Valentina Navetta", nickname: "Vals", role: "athlete" });
    expect(by["pino@test.it"]).toMatchObject({ full_name: "Daniele Franco", nickname: "Pino", role: "athlete" });
    for (const r of people) {
      expect(r.studio, r.email).toBe(NOVA.includes(r.email) ? 0 : 1); // gli inventati stanno nello Studio Nova dal 23/12
      if (r.email === "franchino@test.it") expect(r.pw).toBe(""); // nasce senza password: la crea il master
      else if (!["rugge@test.it", "nave@test.it"].includes(r.email)) expect(r.pw, r.email).toBeTruthy(); // questi due esistevano già
    }
    for (const e of ["nave@test.it", "vals@test.it", "pino@test.it"]) expect(by[e].ids, e).toBe(1);
    const [pino] = (await db.query(`select cl.modules from care_links cl join auth.users u on u.id = cl.athlete_id where u.email = 'pino@test.it'`)).rows;
    expect(pino.modules).toEqual(["training", "nutrition", "checkin"]);
    // Pino parte vuoto, come Nave e Vals: solo la sua scheda vera del 13/12 (test a parte).
    const mine = t => count(`select count(*) n from ${t} x join auth.users u on u.id = x.athlete_id where u.email = 'pino@test.it'`);
    for (const t of ["nutrition_plans", "daily_entries", "weekly_checkins", "meal_logs"]) expect(await mine(t), t).toBe(0);
    expect(await mine("checkin_settings")).toBe(1);
    // Toty come Pino; Avvio parte da zero: avvio aperto, niente Report e niente soprannome.
    expect(by["toty@test.it"]).toMatchObject({ full_name: "Andrea Totaro", nickname: "Toty", role: "athlete", studio: 1 });
    expect(by["avvio@test.it"]).toMatchObject({ full_name: "Avvio Nome Avvio Cognome", nickname: null, role: "athlete", studio: 0 });
    const of = (email, t) => count(`select count(*) n from ${t} x join auth.users u on u.id = x.athlete_id where u.email = '${email}'`);
    expect(await of("toty@test.it", "checkin_settings")).toBe(1);
    expect(await of("avvio@test.it", "checkin_settings")).toBe(0);
    for (const e of ["toty@test.it", "avvio@test.it"]) {
      // Toty ha la sua scheda vera dal 10/12 (test sopra); il resto parte vuoto.
      for (const t of ["nutrition_plans", ...(e === "avvio@test.it" ? ["programs"] : []), "daily_entries", "weekly_checkins", "meal_logs"]) expect(await of(e, t), `${e} ${t}`).toBe(0);
    }
    const open = (await db.query(`select u.email from care_links cl join auth.users u on u.id = cl.athlete_id
      where cl.setup_done_at is null order by u.email`)).rows.map(r => r.email);
    expect(open).toEqual(expect.arrayContaining(["avvio@test.it", "pino@test.it", "toty@test.it"]));
  });

  it("Studio Nova: il Dott. Stefano Franchino segue i cinque atleti inventati, con tutto il loro storico", async () => {
    const nova = async sql => (await db.query(sql)).rows;
    expect(await nova(`select p.full_name, p.role, m.role as studio_role, s.name from auth.users u join profiles p on p.id = u.id
      join studio_members m on m.profile_id = u.id join studios s on s.id = m.studio_id where u.email = 'franchino@test.it'`))
      .toEqual([{ full_name: "Dott. Stefano Franchino", role: "professional", studio_role: "owner", name: "Studio Nova" }]);
    const links = `select u.email, c.email coach, s.name from care_links l join auth.users u on u.id = l.athlete_id
      join auth.users c on c.id = l.professional_id join studios s on s.id = l.studio_id where l.status = 'active'`;
    expect(await nova(`${links} and s.name = 'Studio Nova' order by 1`)).toEqual(NOVA.slice(1).map(email => ({ email, coach: "franchino@test.it", name: "Studio Nova" })));
    // Gli altri cinque restano con Ruggero.
    expect((await nova(`${links} and c.email = 'rugge@test.it'`)).length).toBe(5);
    // Niente di questi atleti è rimasto intestato a Ruggero, in nessuna tabella con quell'atleta.
    const cols = await nova(`select c.table_name t, c.column_name c from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
      where c.table_schema = 'public' and t.table_type = 'BASE TABLE' and c.udt_name = 'uuid' and c.column_name not in ('id', 'athlete_id')
        and exists (select 1 from information_schema.columns k where k.table_schema = 'public' and k.table_name = c.table_name and k.column_name = 'athlete_id')`);
    expect(cols.length).toBeGreaterThan(15);
    for (const { t, c } of cols) {
      expect(await count(`select count(*) n from ${t} x join auth.users a on a.id = x.athlete_id join auth.users o on o.id = x.${c}
        where o.email = 'rugge@test.it' and a.email in (${NOVA.map(e => `'${e}'`)})`), `${t}.${c}`).toBe(0);
    }
    expect(await count(`select count(*) n from messages m join care_links l on l.id = m.care_link_id where m.sender_id not in (l.athlete_id, l.professional_id)`)).toBe(0);
    expect(await count(`select count(*) n from messages m join auth.users u on u.id = m.sender_id where u.email = 'franchino@test.it'`)).toBe(8);
    expect(await count(`select count(*) n from notifications n join auth.users u on u.id = n.recipient_id where u.email = 'rugge@test.it'`)).toBe(0);
    // Il nuovo coach li vede con le regole vere, Ruggero no.
    const sees = async email => {
      const [{ id }] = await nova(`select id from auth.users where email = '${email}'`);
      await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${id}', false);`);
      try { return Object.fromEntries((await nova("select p.full_name, count(d.athlete_id)::int n from profiles p left join daily_entries d on d.athlete_id = p.id where p.role = 'athlete' group by 1")).map(r => [r.full_name, r.n])); }
      finally { await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false);"); }
    };
    const f = await sees("franchino@test.it");
    expect(Object.keys(f).sort()).toEqual(["Avvio Nome Avvio Cognome", "Giulia Bassi", "Luca Ferri", "Marco Riva", "Sara Lodi"]);
    expect(f["Avvio Nome Avvio Cognome"]).toBe(0); // parte da zero
    for (const [name, n] of Object.entries(f)) if (!name.startsWith("Avvio")) expect(n).toBeGreaterThan(20);
    expect(Object.keys(await sees("rugge@test.it"))).not.toContain("Giulia Bassi");
  });

  it("dopo lo spostamento decide la Gestione: né il seed né la migrazione riportano indietro qualcuno", async () => {
    await db.exec(`update care_links set professional_id = (select id from auth.users where email = 'rugge@test.it'), studio_id = '00000000-0000-0000-0000-0000000000d1'
      where athlete_id = (select id from auth.users where email = 'sara.lodi@test.it')`);
    await db.exec(SEED);
    await db.exec(STUDIO_NOVA);
    const of = async email => (await db.query(`select c.email from care_links l join auth.users u on u.id = l.athlete_id join auth.users c on c.id = l.professional_id where u.email = '${email}'`)).rows.map(r => r.email);
    expect(await of("sara.lodi@test.it")).toEqual(["rugge@test.it"]);
    expect(await of("giulia.bassi@test.it")).toEqual(["franchino@test.it"]);
    expect(await of("avvio@test.it")).toEqual(["franchino@test.it"]);
    expect(await count("select count(*) n from studios where name = 'Studio Nova'")).toBe(1);
  });

  it("nome, soprannome e password cambiati dall'app restano dopo un nuovo seed", async () => {
    await db.exec(`update profiles set nickname = 'Andre', full_name = 'Andrea N.' where id = '00000000-0000-0000-0000-0000000000a1';
      update auth.users set encrypted_password = 'cambiata' where email = 'nave@test.it'`);
    await db.exec(SEED);
    const [r] = (await db.query(`select p.full_name, p.nickname, u.encrypted_password pw from auth.users u join profiles p on p.id = u.id where u.email = 'nave@test.it'`)).rows;
    expect(r).toEqual({ full_name: "Andrea N.", nickname: "Andre", pw: "cambiata" });
  });

  it("account spostati su un altro indirizzo: il seed li ritrova, non crea doppioni e lascia l'indirizzo nuovo", async () => {
    const before = await count("select count(*) n from auth.users");
    await db.exec(`update auth.users set raw_app_meta_data = raw_app_meta_data || jsonb_build_object('seed_email', email), email = 'x+' || split_part(email, '@', 1) || '@example.com'
      where email in ('rugge@test.it', 'vals@test.it')`);
    await db.exec(SEED);
    expect(await count("select count(*) n from auth.users")).toBe(before);
    expect(await count("select count(*) n from auth.users where email in ('x+rugge@example.com', 'x+vals@example.com')")).toBe(2);
    await db.exec(`update auth.users set email = raw_app_meta_data->>'seed_email', raw_app_meta_data = raw_app_meta_data - 'seed_email' where raw_app_meta_data ? 'seed_email'`);
  });

  it("rieseguito non crea doppioni", async () => {
    const before = await totals();
    await db.exec(SEED);
    const after = await totals();
    expect(after.athletes).toBe(before.athletes);
    expect(after.weekly).toBe(before.weekly);
    expect(after.workouts).toBe(before.workouts);
    expect(after.sets).toBe(before.sets);
    expect(after.messages).toBe(before.messages);
    expect(after.notifications).toBe(before.notifications);
    expect(after.tasks).toBe(before.tasks);
    expect(after.meals).toBe(before.meals);
    expect(after.supplements).toBe(before.supplements);
  });
});

// Pasti che il seed deve registrare: per ogni piano attivo degli account di prova, i pasti del tipo di giorno
// (schema settimanale A/B) di ciascuno dei 6 giorni prima di oggi. Il conto cambia col giorno della settimana.
const expectedMeals = async (db, today) => {
  const ref = today ?? (await db.query("select current_date::text d")).rows[0].d;
  const plans = (await db.query(`select np.content from nutrition_plans np join auth.users u on u.id = np.athlete_id
    where np.status = 'active' and u.email like '%@test.it' and u.email not in ('nave@test.it', 'vals@test.it', 'pino@test.it', 'toty@test.it', 'avvio@test.it')`)).rows;
  let n = 0;
  for (const { content } of plans) {
    for (let i = 1; i <= 6; i++) {
      const d = new Date(`${ref}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() - i);
      const isodow = ((d.getUTCDay() + 6) % 7) + 1;
      const key = content.weekPattern?.length === 7 ? content.weekPattern[isodow - 1] : null;
      const type = content.dayTypes.find(t => t.key === key) ?? content.dayTypes[0];
      n += type.meals.length;
    }
  }
  return n;
};

// Il seed usa la data corrente; qui la fisso sostituendo current_date, solo nel test, per provare
// una settimana da 40 pasti e una da 42 (schema A/B/A/B/A/B/B, due atleti con il piano di prova).
describe("diario dei pasti del seed in date diverse", () => {
  it.each([
    ["2026-11-30", 40],
    ["2026-12-01", 42],
  ])("al %s registra esattamente i pasti previsti dai piani (%i)", async (day, meals) => {
    const local = await freshDb();
    await local.exec(SEED.replaceAll("current_date", `date '${day}'`));
    const logged = (await local.query(`select l.athlete_id, l.day::text, l.item_key from meal_logs l where l.kind = 'meal'
      order by 1, 2, 3`)).rows;
    expect(logged.length).toBe(await expectedMeals(local, day));
    expect(logged.length).toBe(meals);
    // Ogni pasto registrato è del tipo di giorno giusto e cade nei 6 giorni prima della data.
    const from = new Date(`${day}T00:00:00Z`); from.setUTCDate(from.getUTCDate() - 6);
    for (const r of logged) {
      expect(r.day >= from.toISOString().slice(0, 10) && r.day < day).toBe(true);
      const dow = ((new Date(`${r.day}T12:00:00Z`).getUTCDay() + 6) % 7);
      expect(r.item_key.split(".")[0]).toBe(["A", "B", "A", "B", "A", "B", "B"][dow]);
    }
    await local.close();
  // Ogni caso crea un database da zero con tutte le migrazioni: su GitHub Actions supera i 5 s di default.
  }, 60_000);
});
