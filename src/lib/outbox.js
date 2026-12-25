// Coda locale per check-in, pasti e messaggi (Nave 12/12, sì alla domanda 2): se in palestra non c'è rete il dato
// resta sul telefono e parte appena la connessione torna. Le sedute hanno già la loro coda (trainingOutbox.js).
// Ogni operazione ha una chiave: una nuova operazione con la stessa chiave sostituisce quella vecchia (vale l'ultima),
// così dieci modifiche allo stesso check-in fatte offline diventano un invio solo.
import { actingFor } from "./supabase.js";

const KEY = "app.outbox.v1";
const MAX_FAILS = 5;
// Dopo cinque rifiuti veri un'operazione aspetta un giorno per volta; si butta solo dopo un mese (Nave 23/12: niente dati persi).
const PARK_MS = 24 * 3600 * 1000;
const DROP_MS = 30 * PARK_MS;

const read = storage => { try { return JSON.parse(storage.getItem(KEY) || "[]"); } catch { return []; } };
const write = (storage, list) => { try { storage.setItem(KEY, JSON.stringify(list)); return true; } catch { return false; } };

// Errore di rete (niente campo, server irraggiungibile) e non un rifiuto del server: solo questo va in coda.
export function isNetworkError(error, nav = globalThis.navigator) {
  if (nav && nav.onLine === false) return true;
  if (!error) return false;
  const text = `${error.name || ""} ${error.message || ""} ${error.details || ""}`;
  return /Failed to fetch|NetworkError|Load failed|Network request failed|fetch failed|ERR_INTERNET|ERR_NETWORK|timed? ?out/i.test(text)
    || (error.status === 0 && !error.code);
}

// Rifiuto vero: il database ha letto i dati e ha detto di no (regola di accesso, valore non valido). Tutto il resto
// (server fermo, accesso scaduto, codice dal telefono da scrivere, troppe richieste) passa da solo: non conta come rifiuto.
export function isRefusal(error) {
  if (/mfa_required|account_suspended/.test(error?.message || "")) return false;
  return /^(22|23|42|44|P0)...$|^PGRST[12]\d\d$/.test(error?.code || "");
}

// Di chi è l'operazione: sullo stesso telefono possono entrare due persone, e ognuna spedisce solo le sue cose.
const ownerOf = op => op.args?.athleteId || op.args?.row?.sender_id || null;
const isMine = (op, userId) => !userId || !ownerOf(op) || ownerOf(op) === userId;
const isParked = (op, now = Date.now()) => (op.retryAt || 0) > now;

const listeners = new Set();
const notify = storage => { const n = pendingCount(storage); listeners.forEach(f => f(n)); };
export const onOutboxChange = f => { listeners.add(f); return () => listeners.delete(f); };
export const queuedMessages = (linkId, storage = globalThis.localStorage) =>
  read(storage).filter(o => o.kind === "message" && o.args?.row?.care_link_id === linkId).map(o => ({ ...o.args.row, created_at: o.args.row.created_at || o.at }));
// Pasti e integratori in attesa, con la forma delle righe di meal_logs (removed: tolti senza rete).
export const queuedMeals = (athleteId, fromDay, toDay = fromDay, storage = globalThis.localStorage) =>
  read(storage).filter(o => (o.kind === "meal" || o.kind === "mealDelete") && o.args?.athleteId === athleteId && o.args.day >= fromDay && o.args.day <= toDay)
    .map(({ kind, args: a }) => {
      const key = { athlete_id: a.athleteId, day: a.day, kind: a.kind, item_key: a.key };
      return kind === "mealDelete" ? { ...key, removed: true }
        : { id: null, queued: true, ...key, item_name: a.name, plan_id: a.planId, status: a.status, choices: a.choices, choice_names: a.choiceNames, note: a.note, updated_at: a.updatedAt, created_at: a.updatedAt };
    });
export const pendingCount = (storage = globalThis.localStorage) => read(storage).filter(o => !isParked(o)).length;

export function enqueue(op, storage = globalThis.localStorage) {
  if (actingFor()) return false; // il master al posto di un altro: niente resta in coda sul suo dispositivo
  const list = read(storage).filter(o => o.key !== op.key);
  list.push({ ...op, at: new Date().toISOString(), fails: 0 });
  const ok = write(storage, list);
  notify(storage);
  return ok;
}
// Toglie dalla coda un'operazione in attesa (per esempio un pasto salvato offline e poi rimesso come da piano).
export function dropQueued(key, storage = globalThis.localStorage) {
  const list = read(storage);
  const next = list.filter(o => o.key !== key);
  if (next.length !== list.length) { write(storage, next); notify(storage); }
}

// Esecutori per tipo: ricevono il client Supabase e i dati salvati nella coda.
const runners = {
  async entry(client, a) {
    const { error } = await client.from("daily_entries")
      .upsert({ athlete_id: a.athleteId, day: a.day, moment: a.moment, values: a.values, status: a.status, updated_at: a.updatedAt },
        { onConflict: "athlete_id,day,moment" });
    if (error) throw error;
  },
  async meal(client, a) {
    const key = { athlete_id: a.athleteId, day: a.day, kind: a.kind, item_key: a.key };
    const values = { item_name: a.name, plan_id: a.planId, status: a.status, choices: a.choices, choice_names: a.choiceNames, note: a.note, updated_at: a.updatedAt };
    const up = await client.from("meal_logs").update(values).match(key).select("id");
    if (up.error) throw up.error;
    if (up.data?.length) return;
    const ins = await client.from("meal_logs").insert({ ...key, created_by: a.athleteId, ...values });
    if (ins.error && ins.error.code !== "23505") throw ins.error;
  },
  async mealDelete(client, a) {
    const { error } = await client.from("meal_logs").delete().match({ athlete_id: a.athleteId, day: a.day, kind: a.kind, item_key: a.key });
    if (error) throw error;
  },
  async message(client, a) {
    const { error } = await client.from("messages").insert(a.row);
    if (error && error.code !== "23505") throw error; // già arrivato: va bene così
  },
};

let running = null;
// Invia la coda in ordine, solo le operazioni di chi è collegato. Si ferma al primo problema passeggero (rete, server,
// accesso scaduto) e tiene tutto; un rifiuto vero non blocca le altre operazioni e non fa sparire il dato.
export function flushOutbox(client, storage = globalThis.localStorage) {
  if (running) return running;
  if (actingFor()) return Promise.resolve(0); // le cose in coda sono di chi è entrato, non della persona aperta
  running = (async () => {
    let sent = 0;
    if (!read(storage).length) return sent;
    let userId = null;
    if (client.auth?.getSession) {
      userId = (await client.auth.getSession()).data?.session?.user?.id || null;
      if (!userId) return sent;
    }
    const tried = new Set();
    const same = (a, b) => a.key === b.key && a.at === b.at;
    for (;;) {
      const op = read(storage).find(o => isMine(o, userId) && !isParked(o) && !tried.has(`${o.key} ${o.at}`));
      if (!op) break;
      tried.add(`${op.key} ${op.at}`);
      try {
        await runners[op.kind]?.(client, op.args);
        sent += 1;
        write(storage, read(storage).filter(o => !same(o, op)));
      } catch (e) {
        if (isNetworkError(e) || !isRefusal(e)) break;
        const fails = (op.fails || 0) + 1;
        const old = Date.now() - Date.parse(op.at) > DROP_MS;
        const next = { ...op, fails, ...(fails >= MAX_FAILS ? { retryAt: Date.now() + PARK_MS } : {}) };
        write(storage, read(storage).flatMap(o => (!same(o, op) ? [o] : fails >= MAX_FAILS && old ? [] : [next])));
      }
    }
    notify(storage);
    return sent;
  })().finally(() => { running = null; });
  return running;
}
