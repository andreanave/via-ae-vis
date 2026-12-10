// Sincronizzazione delle sedute: invii sovrapposti, dallo stesso telefono o da due dispositivi,
// su un database vero (PGlite con le migrazioni e le regole RLS) come atleta autenticato.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createOutbox } from "../src/lib/trainingOutbox.js";

const ATHLETE = "00000000-0000-0000-0000-00000000000a";
let db;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, 'atleta@test.local', '{}')", [ATHLETE]);
  // Da qui in poi tutto gira come l'atleta, con le regole RLS attive.
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ATHLETE}', false);`);
});

afterEach(() => vi.useRealTimers());

const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const deferred = () => { let open; const promise = new Promise(r => { open = r; }); return { promise, open }; };

// Client con la stessa forma di supabase-js per upsert e delete. Come PostgREST, un invio di più righe usa
// l'unione delle colonne e mette NULL dove una riga non ne ha una (Nave 8/12: seduta ferma su "invio in corso"). Ogni richiesta aspetta il "cancello":
// così il test decide quale invio arriva per primo al server.
const makeClient = gate => ({
  from: table => ({
    upsert: async rows => {
      await gate?.promise;
      try {
        const all = [].concat(rows);
        const cols = [...new Set(all.flatMap(r => Object.keys(r)))];
        for (const r of all) {
          await db.query(`insert into ${table} (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")})
            on conflict (id) do update set ${cols.filter(c => c !== "id").map(c => `${c} = excluded.${c}`).join(", ")}`,
          cols.map(c => r[c] ?? null));
        }
        return { error: null };
      } catch (error) { return { error }; }
    },
    // Lettura dopo l'invio: select(colonne).eq(colonna, valore).
    select: cols => ({
      eq: async (col, value) => {
        await gate?.promise;
        try {
          const { rows } = await db.query(`select ${cols} from ${table} where ${col} = $1`, [value]);
          return { data: rows.map(r => ({ ...r, client_updated_at: r.client_updated_at?.toISOString?.() ?? r.client_updated_at, load: r.load == null ? r.load : Number(r.load) })), error: null };
        } catch (error) { return { data: null, error }; }
      },
    }),
    delete: () => ({
      in: async (col, ids) => {
        await gate?.promise;
        try {
          await db.query(`delete from ${table} where ${col} = any($1::uuid[])`, [ids]);
          return { error: null };
        } catch (error) { return { error }; }
      },
    }),
  }),
});

let n = 0;
const uuid = () => `20000000-0000-0000-0000-${String(++n).padStart(12, "0")}`;
const serverSet = async id => (await db.query("select reps, load from set_logs where id = $1", [id])).rows[0];
const serverWorkout = async id => (await db.query("select status, notes from workout_logs where id = $1", [id])).rows[0];
const at = iso => vi.setSystemTime(new Date(iso));

describe("server: vince la modifica più recente sul dispositivo", () => {
  it("una versione più vecchia che arriva dopo non sovrascrive, una più recente sì", async () => {
    const w = uuid(), s = uuid();
    const client = makeClient();
    await client.from("workout_logs").upsert({ id: w, athlete_id: ATHLETE, performed_on: "2026-11-30", client_updated_at: "2026-11-30T10:00:02Z", notes: "v2" });
    await client.from("set_logs").upsert({ id: s, workout_id: w, set_index: 0, reps: 9, client_updated_at: "2026-11-30T10:00:02Z" });
    // Arriva in ritardo la versione v1: nessun errore, nessuna modifica.
    const late = await client.from("set_logs").upsert({ id: s, workout_id: w, set_index: 0, reps: 8, client_updated_at: "2026-11-30T10:00:01Z" });
    await client.from("workout_logs").upsert({ id: w, athlete_id: ATHLETE, performed_on: "2026-11-30", client_updated_at: "2026-11-30T10:00:01Z", notes: "v1" });
    expect(late.error).toBeNull();
    expect((await serverSet(s)).reps).toBe(9);
    expect((await serverWorkout(w)).notes).toBe("v2");
    // Una versione successiva passa normalmente.
    await client.from("set_logs").upsert({ id: s, workout_id: w, set_index: 0, reps: 10, client_updated_at: "2026-11-30T10:00:03Z" });
    expect((await serverSet(s)).reps).toBe(10);
  });

  it("le regole restano: l'atleta non scrive sedute di altri", async () => {
    const res = await makeClient().from("workout_logs").upsert({ id: uuid(), athlete_id: "00000000-0000-0000-0000-00000000000f",
      performed_on: "2026-11-30", client_updated_at: "2026-11-30T10:00:00Z" });
    expect(res.error).toBeTruthy();
  });
});

describe("stesso telefono: due invii sovrapposti", () => {
  it("il secondo invio aspetta il primo e la modifica fatta nel frattempo arriva al server", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const w = uuid(), s = uuid();
    const box = createOutbox(ATHLETE, memory());
    const gate = deferred();
    const client = makeClient(gate);
    at("2026-11-30T10:00:01Z");
    box.putWorkout({ id: w, athlete_id: ATHLETE, performed_on: "2026-11-30", status: "in_progress" });
    box.putSet(w, { id: s, set_index: 0, load: 80, reps: 8 });
    const first = box.flush(client); // v1 resta in viaggio
    at("2026-11-30T10:00:02Z");
    box.putSet(w, { id: s, reps: 9 }); // v2 mentre v1 è in viaggio
    const second = box.flush(client);
    expect(second).toBe(first); // nessun secondo invio in parallelo
    gate.open();
    const result = await second;
    expect(result.failed).toBe(0);
    expect((await serverSet(s)).reps).toBe(9);
    expect(box.pendingCount()).toBe(0);
    expect(box.get(w).sets[s].reps).toBe(9);
  });

  it("dopo un errore di rete la modifica resta in coda e parte al tentativo successivo", async () => {
    const w = uuid(), s = uuid();
    const box = createOutbox(ATHLETE, memory());
    box.putWorkout({ id: w, athlete_id: ATHLETE, performed_on: "2026-11-30", status: "in_progress" });
    box.putSet(w, { id: s, set_index: 0, reps: 6 });
    const offline = { from: () => ({ upsert: async () => ({ error: new Error("offline") }) }) };
    expect(await box.flush(offline)).toEqual({ sent: 0, failed: 1 });
    expect(box.pendingCount()).toBe(1);
    expect(await serverSet(s)).toBeUndefined();
    await box.flush(makeClient());
    expect(box.pendingCount()).toBe(0);
    expect((await serverSet(s)).reps).toBe(6);
  });
});

describe("due dispositivi indipendenti sulla stessa seduta", () => {
  // Il telefono A modifica alle 10:00:01, il B alle 10:00:02: B è la versione più recente.
  const setup = () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const w = uuid(), s = uuid();
    const a = createOutbox(ATHLETE, memory()), b = createOutbox(ATHLETE, memory());
    at("2026-11-30T10:00:01Z");
    a.putWorkout({ id: w, athlete_id: ATHLETE, performed_on: "2026-11-30", status: "in_progress", notes: "da A" });
    a.putSet(w, { id: s, set_index: 0, load: 80, reps: 8 });
    at("2026-11-30T10:00:02Z");
    b.putWorkout({ id: w, athlete_id: ATHLETE, performed_on: "2026-11-30", status: "in_progress", notes: "da B" });
    b.putSet(w, { id: s, set_index: 0, load: 80, reps: 10 });
    const gateA = deferred(), gateB = deferred();
    return { w, s, a, b, gateA, gateB, clientA: makeClient(gateA), clientB: makeClient(gateB) };
  };
  const expectNewest = async ({ w, s, a, b }) => {
    expect((await serverSet(s)).reps).toBe(10);
    expect((await serverWorkout(w)).notes).toBe("da B");
    // Nessuna delle due code resta "da inviare": il server ha valutato entrambe le versioni.
    expect(a.pendingCount()).toBe(0);
    expect(b.pendingCount()).toBe(0);
    // Un nuovo invio di A con orologio rimasto indietro rispetto a B non cambia il risultato.
    at("2026-11-30T10:00:01.500Z");
    a.putSet(w, { id: s, reps: 8 });
    await a.flush(makeClient());
    expect(a.pendingCount()).toBe(0);
    expect((await serverSet(s)).reps).toBe(10);
  };

  it("arriva prima A (più vecchia), poi B: resta B", async () => {
    const ctx = setup();
    const pa = ctx.a.flush(ctx.clientA), pb = ctx.b.flush(ctx.clientB);
    ctx.gateA.open(); expect((await pa).failed).toBe(0);
    ctx.gateB.open(); expect((await pb).failed).toBe(0);
    await expectNewest(ctx);
  });

  it("arriva prima B (più recente), poi A: resta B", async () => {
    const ctx = setup();
    const pa = ctx.a.flush(ctx.clientA), pb = ctx.b.flush(ctx.clientB);
    ctx.gateB.open(); expect((await pb).failed).toBe(0);
    ctx.gateA.open(); expect((await pa).failed).toBe(0);
    await expectNewest(ctx);
  });
});

describe("dopo uno scarto del server la copia locale si allinea", () => {
  it("server a 10, telefono a 8: dopo l'invio il telefono mostra 10 e una nota non riporta il server a 8", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const w = uuid(), s = uuid();
    const a = createOutbox(ATHLETE, memory()), b = createOutbox(ATHLETE, memory());
    at("2026-11-30T10:00:01Z");
    a.putWorkout({ id: w, athlete_id: ATHLETE, performed_on: "2026-11-30", status: "in_progress" });
    a.putSet(w, { id: s, set_index: 0, load: 80, reps: 8 });
    at("2026-11-30T10:00:02Z");
    b.putWorkout({ id: w, athlete_id: ATHLETE, performed_on: "2026-11-30", status: "in_progress" });
    b.putSet(w, { id: s, set_index: 0, load: 80, reps: 10 });
    await b.flush(makeClient());
    expect((await a.flush(makeClient())).failed).toBe(0); // il server scarta A senza errore
    expect((await serverSet(s)).reps).toBe(10);
    expect(a.pendingCount()).toBe(0);
    expect(a.get(w).sets[s].reps).toBe(10); // prima della correzione restava 8
    // A modifica solo la nota: il server deve restare a 10.
    at("2026-11-30T10:00:05Z");
    a.putSet(w, { ...a.get(w).sets[s], note: "presa larga" });
    await a.flush(makeClient());
    const row = (await db.query("select reps, note from set_logs where id = $1", [s])).rows[0];
    expect(row).toEqual({ reps: 10, note: "presa larga" });
  });

  it("se la rilettura non riesce la seduta resta da inviare", async () => {
    const w = uuid(), s = uuid();
    const box = createOutbox(ATHLETE, memory());
    box.putWorkout({ id: w, athlete_id: ATHLETE, performed_on: "2026-11-30", status: "in_progress" });
    box.putSet(w, { id: s, set_index: 0, reps: 7 });
    const real = makeClient();
    const noRead = { from: t => ({ ...real.from(t), select: () => ({ eq: async () => ({ data: null, error: new Error("rete") }) }) }) };
    expect((await box.flush(noRead)).failed).toBe(1);
    expect(box.pendingCount()).toBe(1);
    await box.flush(makeClient());
    expect(box.pendingCount()).toBe(0);
  });
});

describe("seduta chiusa: la copia sul telefono si aggiorna subito", () => {
  it("dopo l'invio il registro in cache ha la seduta completata, non più in corso", async () => {
    const storage = memory();
    const outbox = createOutbox(ATHLETE, storage);
    const w = uuid();
    outbox.cache({ program: null, workouts: [{ id: w, athlete_id: ATHLETE, performed_on: "2026-12-05", status: "in_progress" }], sets: [], overrides: [], catalog: [] });
    outbox.putWorkout({ id: w, athlete_id: ATHLETE, performed_on: "2026-12-05", session_name: "A", status: "in_progress" });
    outbox.putWorkout({ id: w, status: "done", finished_at: new Date().toISOString() });
    await outbox.flush(makeClient());
    expect(outbox.get(w)).toBeNull();
    const cached = outbox.cache().workouts.find(x => x.id === w);
    expect(cached.status).toBe("done");
  });
});

describe("serie aggiunte insieme a quelle del programma (Nave 8/12)", () => {
  it("un riscaldamento aggiunto non blocca l'invio delle altre serie", async () => {
    const w = uuid(), a = uuid(), b = uuid();
    const box = createOutbox(ATHLETE, memory());
    box.putWorkout({ id: w, athlete_id: ATHLETE, performed_on: "2026-12-08", status: "done" });
    box.putSet(w, { id: a, set_index: 0, load: 80, reps: 8, done_at: "2026-12-08T12:10:00Z" });
    box.putSet(w, { id: b, set_index: -1, load: 40, reps: 12, extra: true, kind: "warmup" });
    const result = await box.flush(makeClient());
    expect(result.failed).toBe(0);
    expect(box.pendingCount()).toBe(0);
    const rows = (await db.query("select id, extra, kind from set_logs where workout_id = $1 order by set_index", [w])).rows;
    expect(rows).toEqual([{ id: b, extra: true, kind: "warmup" }, { id: a, extra: false, kind: "work" }]);
  });
});

describe("seduta eliminata (Nave 10/12)", () => {
  it("se il telefono la reinvia, il server la ignora e lei esce dalla coda e dal registro sul telefono", async () => {
    const w = "30000000-0000-0000-0000-000000000001", s = "30000000-0000-0000-0000-000000000002";
    const storage = memory();
    const box = createOutbox(ATHLETE, storage);
    box.putWorkout({ id: w, athlete_id: ATHLETE, performed_on: "2026-12-09", status: "done" });
    box.putSet(w, { id: s, set_index: 0, load: 60, reps: 10 });
    await box.flush(makeClient());
    // Eliminata (per esempio dal coach) mentre il telefono ne ha ancora una modifica da inviare.
    box.putWorkout({ id: w, athlete_id: ATHLETE, performed_on: "2026-12-09", status: "done" });
    box.putSet(w, { id: s, set_index: 0, load: 62.5, reps: 10 });
    box.cache({ workouts: [{ id: w, performed_on: "2026-12-09" }], sets: [{ id: s, workout_id: w }] });
    await db.query(`delete from workout_logs where id = $1`, [w]);
    expect(await box.flush(makeClient())).toEqual({ sent: 1, failed: 0 });
    expect((await db.query(`select id from workout_logs where id = $1`, [w])).rows).toHaveLength(0);
    expect((await db.query(`select id from set_logs where id = $1`, [s])).rows).toHaveLength(0);
    expect(box.get(w)).toBeNull();
    expect(box.cache()).toEqual({ workouts: [], sets: [] });
  });
});
