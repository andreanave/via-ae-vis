// Coda locale delle sedute: tutto viene salvato prima sul telefono e inviato quando c'è rete.
// Gli id sono generati qui, quindi reinviare gli stessi dati aggiorna le righe invece di duplicarle.

const WORKOUT_COLUMNS = ["id", "athlete_id", "program_id", "session_id", "session_name", "performed_on", "status", "notes", "exercise_notes", "warmups", "started_at", "finished_at", "client_updated_at"];
// «bonus» (19/12) solo in scrittura e solo se c'è: le sedute normali non lo mandano.
const WORKOUT_WRITE = [...WORKOUT_COLUMNS, "bonus"];
const SET_COLUMNS = ["id", "workout_id", "session_exercise_id", "exercise_name", "set_index", "load", "reps", "note", "done_at", "extra", "kind", "resistance", "reps_strong", "client_updated_at"];
// «timed» (serie a secondi) lo decide il server: si rilegge ma non si manda mai.
const SET_READ = [...SET_COLUMNS, "timed"];
const pick = (row, cols) => Object.fromEntries(cols.filter(c => row[c] !== undefined).map(c => [c, row[c]]));
// Serie da inviare tutte con le stesse colonne. Con un invio di più righe il server prende l'unione delle colonne
// e mette NULL dove una riga non ne ha una: le serie del programma non hanno "extra" e "kind" (solo quelle aggiunte),
// e la colonna NOT NULL faceva fallire tutto l'invio, che restava fermo su "invio in corso" (Nave 8/12).
// Colonne con un valore obbligatorio: qui il valore predefinito della tabella al posto del vuoto.
const SET_REQUIRED = { extra: false, kind: "work", note: "", exercise_name: "" };
const SET_DEFAULTS = { ...SET_REQUIRED, load: null, resistance: null, reps: null, done_at: null, session_exercise_id: null };
export const setRow = s => {
  const r = { ...SET_DEFAULTS, ...pick(s, SET_COLUMNS) };
  for (const [k, v] of Object.entries(SET_REQUIRED)) if (r[k] == null) r[k] = v;
  return r;
};

const PREFIX = "app.training.outbox.";
const KEY = athleteId => `${PREFIX}${athleteId}`;
const CACHE = athleteId => `app.training.cache.${athleteId}`;

const read = (storage, key, fallback) => {
  try { return JSON.parse(storage.getItem(key)) ?? fallback; } catch { return fallback; }
};
// true se il telefono ha davvero scritto il dato (con lo spazio pieno setItem lancia un errore).
const write = (storage, key, value) => { try { storage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };

// Coda che il telefono non è riuscito a scrivere (revisione ChatGPT 12/12): resta in memoria, l'app lo dice
// ("Salvataggio non riuscito · Riprova") e la seduta non si chiude finché il dato non è al sicuro.
const unsavedByStorage = new WeakMap(); // archivio -> Map(chiave -> testo JSON non scritto)
const unsavedMap = storage => {
  let m = unsavedByStorage.get(storage);
  if (!m) unsavedByStorage.set(storage, (m = new Map()));
  return m;
};

const time = v => { const t = Date.parse(v || ""); return Number.isNaN(t) ? -Infinity : t; };
// La versione del server è più recente di quella locale (l'ha scritta un altro dispositivo).
const serverNewer = (server, local) => time(server?.client_updated_at) > time(local?.client_updated_at);

// Dopo un invio: il server può aver scartato una versione più vecchia della sua. Qui la copia locale
// prende le righe più recenti del server (e quelle che mancano), così una modifica successiva parte
// dai valori davvero salvati e non reinvia quelli vecchi con un orario nuovo.
export function reconcile(entry, serverWorkout, serverSets = []) {
  const out = { ...entry, sets: { ...entry.sets } };
  if (serverWorkout && serverNewer(serverWorkout, entry.workout)) out.workout = { ...entry.workout, ...pick(serverWorkout, WORKOUT_COLUMNS) };
  for (const row of serverSets) {
    const local = out.sets[row.id];
    if (local && !serverNewer(row, local)) continue;
    const { loadText: _ignored, ...rest } = local || {};
    out.sets[row.id] = { ...rest, ...pick(row, SET_READ) };
  }
  return out;
}

export const newId = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID()
  : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  }));

// Un solo invio alla volta per coda (stesso archivio e stesso atleta): un invio chiesto mentre un altro è
// in corso si accoda a quello, che al termine riparte se nel frattempo sono arrivate altre modifiche.
const running = new WeakMap(); // archivio -> Map(atleta -> invio in corso)
const MAX_ROUNDS = 5;

// Sedute da inviare di chiunque abbia usato questo dispositivo: serve quando nessuno ha fatto l'accesso.
export function pendingOnDevice(storage = globalThis.localStorage) {
  try {
    return Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter(k => k?.startsWith(PREFIX))
      .reduce((n, k) => n + createOutbox(k.slice(PREFIX.length), storage).pendingCount(), 0);
  } catch { return 0; }
}

export function createOutbox(athleteId, storage = globalThis.localStorage) {
  const pendingWrites = unsavedMap(storage);
  const load = () => {
    const kept = pendingWrites.get(KEY(athleteId));
    return kept ? JSON.parse(kept) : read(storage, KEY(athleteId), {});
  };
  const save = data => {
    if (write(storage, KEY(athleteId), data)) { pendingWrites.delete(KEY(athleteId)); return true; }
    pendingWrites.set(KEY(athleteId), JSON.stringify(data));
    return false;
  };
  const stamp = () => new Date().toISOString();
  // Toglie una seduta dalla coda e dalla copia locale del registro (seduta eliminata).
  const forgetIn = id => {
    const data = load();
    if (data[id]) { delete data[id]; save(data); }
    const cached = read(storage, CACHE(athleteId), null);
    if (cached && (cached.workouts || []).some(w => w.id === id)) {
      write(storage, CACHE(athleteId), { ...cached, workouts: cached.workouts.filter(w => w.id !== id), sets: (cached.sets || []).filter(x => x.workout_id !== id) });
    }
  };

  // Un giro di invio. Una seduta resta in memoria finché è aperta, così le modifiche successive ripartono
  // complete; esce quando è chiusa e inviata, e non è cambiata nel frattempo. Se cambia durante l'invio
  // resta da inviare. Sul server una versione più vecchia di quella salvata viene scartata (migrazione
  // 20261130000100), quindi l'ordine di arrivo non conta.
  const flushOnce = async client => {
    const data = load();
    const results = { sent: 0, failed: 0 };
    for (const [id, entry] of Object.entries(data)) {
      if (!entry.dirty) continue;
      try {
        const { error: we } = await client.from("workout_logs").upsert(pick(entry.workout, WORKOUT_WRITE), { onConflict: "id" });
        if (we) throw we;
        const sets = Object.values(entry.sets);
        const live = sets.filter(s => !s.deleted).map(setRow);
        const gone = sets.filter(s => s.deleted).map(s => s.id);
        if (live.length) {
          const { error } = await client.from("set_logs").upsert(live, { onConflict: "id" });
          if (error) throw error;
        }
        if (gone.length) {
          const { error } = await client.from("set_logs").delete().in("id", gone);
          if (error) throw error;
        }
        // Rilegge ciò che il server ha davvero tenuto. Se la lettura non riesce, la seduta resta da inviare:
        // reinviarla con gli stessi orari non fa danni, perché il server scarta le versioni più vecchie.
        const [{ data: sw, error: re1 }, { data: ss, error: re2 }] = await Promise.all([
          client.from("workout_logs").select(WORKOUT_COLUMNS.join(", ")).eq("id", id),
          // Tutte le colonne: così l'invio non si blocca se l'app nuova arriva prima della migrazione di una colonna.
          client.from("set_logs").select("*").eq("workout_id", id),
        ]);
        if (re1 || re2) throw re1 || re2;
        // La seduta non c'è più sul server: è stata eliminata (dall'atleta su un altro telefono o dal coach,
        // migrazione 20261210000100). Esce dalla coda e dalla copia sul telefono invece di ricomparire.
        if (!sw?.length) { forgetIn(id); results.sent++; continue; }
        const now = load();
        if (JSON.stringify(now[id]) === JSON.stringify(entry)) {
          if (entry.workout.status === "in_progress") {
            const kept = { ...entry, sets: Object.fromEntries(Object.entries(entry.sets).filter(([, s]) => !s.deleted)) };
            now[id] = { ...reconcile(kept, sw?.[0], ss || []), dirty: false };
          } else {
            delete now[id];
            // Seduta chiusa e inviata: la copia sul telefono prende subito la versione finale, così il registro
            // e "In corso" sono giusti anche prima che l'app riscarichi i dati dal server.
            const cached = read(storage, CACHE(athleteId), null);
            if (cached) {
              const row = { ...entry.workout, ...(sw?.[0] || {}) };
              const workouts = [row, ...(cached.workouts || []).filter(w => w.id !== id)]
                .sort((a, b) => (b.performed_on || "").localeCompare(a.performed_on || ""));
              const sets = [...(cached.sets || []).filter(x => x.workout_id !== id), ...(ss || [])];
              write(storage, CACHE(athleteId), { ...cached, workouts, sets });
            }
          }
          save(now);
        }
        results.sent++;
      } catch {
        results.failed++;
      }
    }
    return results;
  };

  return {
    // Tutte le sedute in coda, con le loro serie.
    all: () => load(),
    // L'ultima modifica è solo in memoria: il telefono non è riuscito a scriverla.
    unsaved: () => pendingWrites.has(KEY(athleteId)),
    // Riprova a scrivere sul telefono la coda rimasta in memoria. true se ora è al sicuro.
    retrySave: () => (pendingWrites.has(KEY(athleteId)) ? save(load()) : true),
    // La seduta è al sicuro: scritta sul telefono, oppure già confermata dal server (non più da inviare).
    safe: id => !pendingWrites.has(KEY(athleteId)) || !load()[id]?.dirty,
    // Sedute con modifiche non ancora inviate.
    pendingCount: () => Object.values(load()).filter(e => e.dirty).length,
    get: id => load()[id] || null,

    putWorkout(workout) {
      const data = load();
      const prev = data[workout.id] || { sets: {} };
      data[workout.id] = { ...prev, dirty: true, workout: { ...prev.workout, ...workout, client_updated_at: stamp() } };
      save(data);
      return data[workout.id];
    },

    putSet(workoutId, set) {
      const data = load();
      const entry = data[workoutId];
      if (!entry) throw new Error("workout_not_in_outbox");
      entry.sets[set.id] = { ...entry.sets[set.id], ...set, workout_id: workoutId, client_updated_at: stamp() };
      entry.dirty = true;
      save(data);
      return entry.sets[set.id];
    },

    removeSet(workoutId, setId) {
      const data = load();
      const entry = data[workoutId];
      if (!entry?.sets[setId]) return;
      entry.sets[setId] = { ...entry.sets[setId], deleted: true, client_updated_at: stamp() };
      entry.dirty = true;
      save(data);
    },

    forget: id => forgetIn(id),

    // Invia le sedute modificate, un invio alla volta (vedi sopra). Restituisce { sent, failed } del giro completo.
    flush(client) {
      let byAthlete = running.get(storage);
      if (!byAthlete) running.set(storage, (byAthlete = new Map()));
      const current = byAthlete.get(athleteId);
      if (current) { current.again = true; return current.promise; }
      const state = { again: false };
      state.promise = (async () => {
        const total = { sent: 0, failed: 0 };
        try {
          for (let round = 0; round < MAX_ROUNDS; round++) {
            state.again = false;
            const r = await flushOnce(client);
            total.sent += r.sent; total.failed += r.failed;
            const dirty = Object.values(load()).some(e => e.dirty);
            if (r.failed || !(state.again || dirty)) break;
          }
        } finally {
          byAthlete.delete(athleteId);
        }
        return total;
      })();
      byAthlete.set(athleteId, state);
      return state.promise;
    },

    // Copia della scheda per usarla in palestra senza rete.
    cache: value => (value === undefined ? read(storage, CACHE(athleteId), null) : write(storage, CACHE(athleteId), value)),
  };
}
