import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, Trash2 } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { formatDay, todayIso } from "../../lib/format.js";
import { setVolume } from "../../lib/timedSets.js";
import { moveWorkout } from "../../lib/lateWorkout.js";
import { parseNumber } from "../checkin/FieldInput.jsx";
import { useTrainingData } from "./useTrainingData.js";
import { durationMin } from "./WorkoutHistory.jsx";
import { deleteWorkout } from "./trainingApi.js";
import SyncNotice from "./SyncNotice.jsx";
import Band from "../../ui/Band.jsx";
import { backIsParent, previousPath } from "../../lib/backNav.js";
import PickerInput from "../../ui/PickerInput.jsx";

const num = v => (v === null || v === undefined || v === "" ? "" : String(v).replace(".", ","));
const hhmm = iso => { if (!iso) return ""; const d = new Date(iso); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const withTime = (iso, day, value) => {
  const [h, m] = value.split(":").map(Number);
  const d = iso ? new Date(iso) : new Date(`${day}T12:00:00`);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};

// Esercizi della seduta nell'ordine della scheda (se c'è ancora), poi quelli rimasti; dentro ogni esercizio
// i riscaldamenti aggiunti in testa, poi le serie in ordine (Nave 8/12).
export function logGroups(sets, session) {
  const order = new Map((session?.exercises || []).map((ex, i) => [ex.id, i]));
  const groups = [];
  for (const s of Object.values(sets || {}).filter(x => !x.deleted)) {
    const key = s.session_exercise_id || s.exercise_name;
    let g = groups.find(x => x.key === key);
    if (!g) groups.push(g = { key, name: s.exercise_name, sets: [] });
    g.sets.push(s);
  }
  const rank = s => (s.kind === "warmup" ? -1e6 : 0) + s.set_index;
  for (const g of groups) g.sets.sort((a, b) => rank(a) - rank(b));
  return groups.sort((a, b) => (order.get(a.key) ?? 1e6) - (order.get(b.key) ?? 1e6)
    || Math.min(...a.sets.map(s => s.set_index)) - Math.min(...b.sets.map(s => s.set_index)));
}

// Registro di una seduta fatta (Nave 8/12): non la schermata della palestra, ma un riepilogo su una sola
// pagina che scorre, con carico e ripetizioni correggibili al tocco. Le correzioni passano dalla coda del telefono.
export default function WorkoutLog() {
  const { workoutId } = useParams();
  const actor = useActor();
  const data = useTrainingData(actor.id);
  const { outbox } = data;
  const readOnly = actor.assisting;
  const [entry, setEntry] = useState(() => outbox.get(workoutId));
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleteState, setDeleteState] = useState("idle");
  const navigate = useNavigate();
  const timer = useRef(null);

  useEffect(() => {
    if (entry) return;
    (async () => {
      const { data: w } = await supabase.from("workout_logs").select("*").eq("id", workoutId).maybeSingle();
      if (!w) { setEntry(null); return; }
      const { data: sets } = await supabase.from("set_logs").select("*").eq("workout_id", workoutId);
      setEntry({ workout: w, sets: Object.fromEntries((sets || []).map(s => [s.id, s])) });
    })().catch(() => {
      // Senza rete: la copia del registro sul telefono.
      const w = [...(data.workouts || []), ...(data.bonusWorkouts || [])].find(x => x.id === workoutId);
      setEntry(w ? { workout: w, sets: Object.fromEntries(data.sets.filter(s => s.workout_id === workoutId).map(s => [s.id, s])) } : null);
    });
  }, [workoutId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearTimeout(timer.current), []);

  // Allenamento bonus: nessuna seduta della scheda, l'ordine è quello in cui l'atleta ha scelto gli esercizi.
  const session = useMemo(() => (entry?.workout?.bonus
    ? { exercises: (entry.workout.exercise_notes?._bonus || []).map(it => ({ id: it.name })) }
    : data.program?.sessions.find(s => s.id === entry?.workout?.session_id)), [data.program, entry]);
  const groups = useMemo(() => logGroups(entry?.sets, session), [entry, session]);
  // Esercizi a corpo libero con resistenza nella scheda: si scrive la resistenza anche se nella serie manca.
  const resistanceEx = useMemo(() => new Set((session?.exercises || []).filter(e => e.bodyweight && e.resistance).map(e => e.id)), [session]);

  if (entry === undefined) return <p className="muted">Caricamento…</p>;
  if (entry === null) return <div className="notice">Seduta non trovata. <Link to="/allenamento">Torna all'allenamento</Link></div>;
  const w = entry.workout;
  if (w.status === "in_progress") {
    return <div className="notice">Questa seduta è ancora aperta. <Link to={`/allenamento/${w.bonus ? "bonus" : "seduta"}/${w.id}`}>Riprendila</Link></div>;
  }

  // Una correzione mette la seduta nella coda del telefono (se non c'è già) e la invia poco dopo.
  const ensureQueued = () => {
    if (outbox.get(workoutId)) return;
    const { workout, sets } = entry;
    outbox.putWorkout(workout);
    for (const s of Object.values(sets)) outbox.putSet(workoutId, s);
  };
  const scheduleSync = () => {
    clearTimeout(timer.current);
    setSaving(true);
    timer.current = setTimeout(() => data.sync().finally(() => setSaving(false)), 900);
  };
  const writeSet = (set, patch) => {
    if (readOnly) return;
    ensureQueued();
    outbox.putSet(workoutId, { ...outbox.get(workoutId).sets[set.id], ...patch });
    setEntry(outbox.get(workoutId));
    data.setPending(outbox.pendingCount());
    scheduleSync();
  };
  const writeWorkout = patch => {
    if (readOnly) return;
    ensureQueued();
    outbox.putWorkout({ ...outbox.get(workoutId).workout, ...patch });
    setEntry(outbox.get(workoutId));
    data.setPending(outbox.pendingCount());
    scheduleSync();
  };

  // Seduta segnata nel giorno sbagliato (Nave 22/12): si sposta con le sue serie, agli stessi orari.
  const changeDay = day => {
    if (readOnly || !day || day > todayIso() || day === w.performed_on) return;
    ensureQueued();
    const moved = moveWorkout(outbox.get(workoutId).workout, Object.values(outbox.get(workoutId).sets), day);
    for (const s of moved.sets) outbox.putSet(workoutId, s);
    writeWorkout(moved.workout);
  };

  const mins = durationMin(w);
  const work = groups.flatMap(g => g.sets).filter(s => s.done_at && s.kind !== "warmup");
  const volume = work.reduce((n, s) => n + setVolume(s), 0);
  const status = data.offline ? "Offline, salvato sul telefono" : saving || data.pending ? "Salvataggio…" : "Salvato";

  return (
    <section className="hf-page wlog">
      <Band back={backIsParent(previousPath(), "/allenamento/storico") ? { to: "/allenamento/storico", label: "Le mie sedute" } : { to: "/allenamento", label: "Allenamento" }} eyebrow={formatDay(w.performed_on)} title={w.session_name || "Seduta"}
        sub={w.status === "skipped" ? "Seduta saltata." : readOnly ? undefined : "Tocca un numero, il giorno o un orario per correggerlo."} />
      <div className="hf-cards">
        {data.pending > 0 && <SyncNotice pending={data.pending} offline={data.offline} failed={data.syncFailed} onSync={() => data.sync()} />}
        <div className="hf-card wlog-card">
          <dl className="wlog-head">
            <div><dt>Giorno</dt><dd>{readOnly ? <span className="num">{formatDay(w.performed_on)}</span>
              : <PickerInput type="date" className="wlog-time num" aria-label="Giorno della seduta" max={todayIso()} value={w.performed_on}
                onCommit={changeDay} />}</dd></div>
            <div><dt>Inizio</dt><dd>{readOnly ? <span className="num">{hhmm(w.started_at) || "—"}</span>
              : <PickerInput className="wlog-time num" aria-label="Ora di inizio" value={hhmm(w.started_at)}
                onCommit={v => writeWorkout({ started_at: withTime(w.started_at, w.performed_on, v) })} />}</dd></div>
            <div><dt>Fine</dt><dd>{readOnly ? <span className="num">{hhmm(w.finished_at) || "—"}</span>
              : <PickerInput className="wlog-time num" aria-label="Ora di fine" value={hhmm(w.finished_at)}
                onCommit={v => writeWorkout({ finished_at: withTime(w.finished_at, w.performed_on, v) })} />}</dd></div>
            <div><dt>Durata</dt><dd className="num">{mins ? `${mins} min` : "—"}</dd></div>
            <div><dt>Serie</dt><dd className="num">{work.length}</dd></div>
            {volume > 0 && <div><dt>Volume</dt><dd className="num">{Math.round(volume).toLocaleString("it-IT", { useGrouping: "always" })} kg</dd></div>}
          </dl>
          {w.notes && <p className="wlog-note">{w.notes}</p>}
          <span className="wlog-status muted" role="status">{readOnly ? "" : status}</span>
        </div>

        {groups.length === 0 && <div className="hf-card"><p className="muted" style={{ margin: 0 }}>Nessuna serie registrata.</p></div>}
        {groups.map(g => {
          const warm = (w.warmups?.[g.key] || []).filter(r => r.done_at);
          let n = 0;
          return (
            <section key={g.key} className="hf-card wlog-ex" aria-label={g.name}>
              <h2 className="wlog-ex-name">{g.name}</h2>
              {warm.length > 0 && <p className="muted wlog-warm">Riscaldamento <span className="num">{warm.map(r => `${num(r.load) || "0"}×${r.reps ?? "—"}`).join("  ")}</span></p>}
              <ol className="wlog-sets">
                {g.sets.map(s => {
                  const isWarm = s.kind === "warmup";
                  if (!isWarm) n += 1;
                  const label = isWarm ? "Riscaldamento" : `Serie ${n}`;
                  return (
                    <li key={s.id} className={`wlog-set${s.done_at ? "" : " undone"}${isWarm ? " warm" : ""}`}>
                      <span className="wlog-n num" aria-hidden="true">{isWarm ? "R" : n}</span>
                      {(s.resistance != null || resistanceEx.has(s.session_exercise_id)) ? (<>
                        {/* Corpo libero con elastico (Nave 10/12): la resistenza scritta al posto dei kg. */}
                        <input className="wlog-in wlog-resist" readOnly={readOnly} maxLength={60} aria-label={`${label}, resistenza`}
                          value={s.resistance ?? ""} placeholder="resistenza" onFocus={e => e.target.select()}
                          onChange={e => writeSet(s, { resistance: e.target.value.trim() ? e.target.value : null, load: null })} />
                        <span className="wlog-x" aria-hidden="true">×</span>
                      </>) : (<>
                      <input className="wlog-in num" inputMode="decimal" readOnly={readOnly} aria-label={`${label}, carico in kg`}
                        value={s.loadText ?? num(s.load)} placeholder="–" onFocus={e => e.target.select()}
                        onChange={e => { const v = parseNumber(e.target.value); writeSet(s, { loadText: e.target.value, load: v === "" || Number.isNaN(v) ? null : v }); }} />
                      <span className="wlog-x" aria-hidden="true">kg ×</span>
                      </>)}
                      <input className="wlog-in num" inputMode="numeric" readOnly={readOnly} aria-label={`${label}, ${s.timed ? "secondi" : "ripetizioni"}`}
                        value={s.reps ?? ""} placeholder="–" onFocus={e => e.target.select()}
                        onChange={e => { const v = e.target.value.replace(/[^\d]/g, ""); writeSet(s, { reps: v === "" ? null : Number(v) }); }} />
                      <span className={`wlog-tag muted${s.timed ? " timed" : ""}`}>{s.timed && <span className="wlog-unit" aria-hidden="true">s</span>}{!s.done_at ? "non fatta" : s.extra && !isWarm ? "aggiunta" : ""}</span>
                    </li>
                  );
                })}
              </ol>
              {w.exercise_notes?.[g.key] && <p className="muted wlog-exnote">{w.exercise_notes[g.key]}</p>}
            </section>
          );
        })}

        {w.status === "done" && <Link to={`/allenamento/riepilogo/${w.id}`} className="btn ghost block wlog-full">Riepilogo della seduta<ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" /></Link>}
        <Link to={`/allenamento/seduta/${w.id}`} className="btn ghost block wlog-full">Apri la seduta completa<ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" /></Link>
        {/* Seduta registrata per sbaglio o doppia (Nave 10/12). */}
        {!readOnly && (confirming ? (
          <div className="notice history-delete" role="alert">
            <p style={{ margin: 0 }}>Eliminare {w.session_name || "la seduta"} del {formatDay(w.performed_on)}? Le serie registrate si perdono e non si può annullare.</p>
            {deleteState === "error" && <p className="error" style={{ margin: 0 }}>Non sono riuscito a eliminarla: controlla la connessione e riprova.</p>}
            <div className="history-delete-actions">
              <button type="button" className="btn danger" disabled={deleteState === "busy"} onClick={async () => {
                setDeleteState("busy");
                clearTimeout(timer.current);
                try { await deleteWorkout(w); data.setPending(outbox.pendingCount()); navigate("/allenamento", { replace: true }); }
                catch { setDeleteState("error"); }
              }}>{deleteState === "busy" ? "Elimino…" : "Elimina"}</button>
              <button type="button" className="btn ghost" disabled={deleteState === "busy"} onClick={() => setConfirming(false)}>Annulla</button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn link block history-delete-btn" onClick={() => setConfirming(true)}>
            <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />Elimina la seduta
          </button>
        ))}
      </div>
    </section>
  );
}
