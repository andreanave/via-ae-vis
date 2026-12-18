import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Check, Plus, Trash2, Zap } from "lucide-react";
import Band from "../../ui/Band.jsx";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { newId } from "../../lib/trainingOutbox.js";
import { formatDay } from "../../lib/format.js";
import { writeActiveWorkout } from "../../app/sections.js";
import { parseNumber } from "../checkin/FieldInput.jsx";
import { useTrainingData } from "./useTrainingData.js";
import ExercisePicker from "./ExercisePicker.jsx";
import SyncNotice from "./SyncNotice.jsx";

const num = v => (v === null || v === undefined || v === "" ? "" : String(v).replace(".", ","));

// Allenamento bonus (Nave 19/12): in un giorno libero l'atleta si allena lo stesso e scrive da sé esercizi, serie,
// chili e ripetizioni. Si salva a parte (workout_logs.bonus): non conta nella rotazione della scheda e i suoi
// carichi non diventano le proposte della seduta ufficiale, così non sporcano lo storico della scheda.
export default function BonusSession() {
  const { workoutId } = useParams();
  const actor = useActor();
  const navigate = useNavigate();
  const data = useTrainingData(actor.id);
  const { outbox } = data;
  const [entry, setEntry] = useState(() => outbox.get(workoutId));
  const [picker, setPicker] = useState(false);
  const [catalog, setCatalog] = useState([]);
  const [confirmEnd, setConfirmEnd] = useState(false);
  // Anche finito si può correggere, come il registro delle sedute.
  const readOnly = actor.assisting;

  // Aperto da un altro telefono: lo scarico nella coda locale.
  useEffect(() => {
    if (entry) return;
    let alive = true;
    (async () => {
      const { data: w } = await supabase.from("workout_logs").select("*").eq("id", workoutId).maybeSingle();
      if (!alive || !w) return;
      const { data: sets } = await supabase.from("set_logs").select("*").eq("workout_id", workoutId);
      outbox.putWorkout(w);
      for (const s of sets || []) outbox.putSet(workoutId, s);
      setEntry(outbox.get(workoutId));
    })();
    return () => { alive = false; };
  }, [entry, outbox, workoutId]);

  // Esercizi che l'atleta può vedere (la libreria del suo coach); si può anche scrivere un nome libero.
  useEffect(() => {
    supabase.from("exercises").select("id, name, muscle_group, equipment, bodyweight").order("name")
      .then(({ data: rows }) => setCatalog(rows || []), () => {});
  }, []);

  const wStatus = entry?.workout?.status;
  useEffect(() => {
    if (actor.assisting || !wStatus) return;
    writeActiveWorkout(actor.id, wStatus === "in_progress" ? `/allenamento/bonus/${workoutId}` : null);
  }, [wStatus, workoutId, actor.id, actor.assisting]);

  const sets = useMemo(() => Object.values(entry?.sets || {}).filter(s => !s.deleted), [entry]);
  // Esercizi nell'ordine in cui sono stati aggiunti; il nome tiene insieme le serie.
  const exercises = useMemo(() => {
    const order = entry?.workout?.exercise_notes?.order || [];
    const names = [...new Set([...order, ...sets.slice().sort((a, b) => (a.client_updated_at || "").localeCompare(b.client_updated_at || "")).map(s => s.exercise_name)])];
    return names.map(name => ({ name, sets: sets.filter(s => s.exercise_name === name).sort((a, b) => a.set_index - b.set_index) }));
  }, [entry, sets]);

  if (!entry) return <p className="muted">Caricamento…</p>;
  const w = entry.workout;

  const refresh = () => { setEntry(outbox.get(workoutId)); data.sync().catch(() => {}); };
  const putSet = row => { outbox.putSet(workoutId, row); refresh(); };
  const addSet = name => {
    const list = sets.filter(s => s.exercise_name === name);
    const last = list.sort((a, b) => b.set_index - a.set_index)[0];
    putSet({ id: newId(), exercise_name: name, session_exercise_id: null, set_index: last ? last.set_index + 1 : 0, load: last?.load ?? null, reps: last?.reps ?? null, note: "", done_at: null, extra: true, kind: "work" });
  };
  const addExercises = items => {
    const order = [...(w.exercise_notes?.order || [])];
    for (const it of items) {
      if (order.includes(it.name) || exercises.some(e => e.name === it.name)) continue;
      order.push(it.name);
    }
    outbox.putWorkout({ ...w, exercise_notes: { ...(w.exercise_notes || {}), order } });
    for (const it of items) if (!exercises.some(e => e.name === it.name)) {
      outbox.putSet(workoutId, { id: newId(), exercise_name: it.name, session_exercise_id: null, set_index: 0, load: null, reps: null, note: "", done_at: null, extra: true, kind: "work" });
    }
    refresh();
  };
  const removeExercise = name => {
    for (const s of sets.filter(x => x.exercise_name === name)) outbox.removeSet(workoutId, s.id);
    const order = (w.exercise_notes?.order || []).filter(n => n !== name);
    outbox.putWorkout({ ...w, exercise_notes: { ...(w.exercise_notes || {}), order } });
    refresh();
  };
  const finish = () => {
    if (w.status !== "done" && !confirmEnd) { setConfirmEnd(true); return; }
    // Le serie scritte ma non spuntate contano come fatte; quelle vuote si tolgono.
    for (const s of sets) {
      if (s.load == null && s.reps == null) outbox.removeSet(workoutId, s.id);
      else if (!s.done_at) outbox.putSet(workoutId, { ...s, done_at: new Date().toISOString() });
    }
    outbox.putWorkout({ ...w, status: "done", finished_at: w.finished_at || new Date().toISOString() });
    writeActiveWorkout(actor.id, null);
    data.sync().catch(() => {});
    navigate("/allenamento");
  };

  return (
    <section className="hf-page bonus-session">
      <Band back={{ to: "/allenamento", label: "Allenamento" }} eyebrow={`Bonus · ${formatDay(w.performed_on)}`} title="Allenamento bonus"
        sub="Scrivi tu esercizi, serie, chili e ripetizioni. Resta a parte: non cambia la scheda né le proposte della prossima seduta." />
      <div className="hf-cards">
        <SyncNotice pending={data.pending} offline={data.offline} failed={data.syncFailed} onSync={() => data.sync().then(data.reload)} />
        {exercises.length === 0 && (
          <div className="hf-card bonus-empty">
            <Zap size={22} strokeWidth={1.75} aria-hidden="true" />
            <p>Aggiungi il primo esercizio: puoi sceglierlo dalla libreria o scriverne il nome.</p>
          </div>
        )}
        {exercises.map(ex => (
          <article key={ex.name} className="hf-card bonus-ex">
            <header className="bonus-ex-head">
              <h2>{ex.name}</h2>
              {!readOnly && (
                <button type="button" className="icon-btn" aria-label={`Togli ${ex.name}`} onClick={() => removeExercise(ex.name)}>
                  <Trash2 size={18} strokeWidth={1.75} aria-hidden="true" />
                </button>
              )}
            </header>
            <div className="bonus-table" role="group" aria-label={`Serie di ${ex.name}`}>
              <div className="bonus-row head" aria-hidden="true"><span>#</span><span>kg</span><span>Rip.</span><span /></div>
              {ex.sets.map((s, k) => {
                const done = Boolean(s.done_at);
                return (
                  <div key={s.id} className={`bonus-row${done ? " done" : ""}`}>
                    <span className="num">{k + 1}</span>
                    <input className="input gym-input" inputMode="decimal" readOnly={readOnly} aria-label={`Carico serie ${k + 1} in kg`}
                      placeholder="–" defaultValue={num(s.load)} onFocus={e => e.target.select()}
                      onChange={e => { const v = parseNumber(e.target.value); outbox.putSet(workoutId, { ...s, load: v === "" || Number.isNaN(v) ? null : v }); }}
                      onBlur={refresh} />
                    <input className="input gym-input" inputMode="numeric" readOnly={readOnly} aria-label={`Ripetizioni serie ${k + 1}`}
                      placeholder="–" defaultValue={s.reps ?? ""} onFocus={e => e.target.select()}
                      onChange={e => { const v = e.target.value.replace(/[^\d]/g, ""); outbox.putSet(workoutId, { ...s, reps: v === "" ? null : Number(v) }); }}
                      onBlur={refresh} />
                    <button type="button" className="set-done" aria-pressed={done} disabled={readOnly}
                      aria-label={`Serie ${k + 1} ${done ? "fatta, tocca per annullare" : "da fare, segna come fatta"}`}
                      onClick={() => putSet({ ...outbox.get(workoutId).sets[s.id], done_at: done ? null : new Date().toISOString() })}>
                      <Check size={22} strokeWidth={done ? 2 : 1.5} aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
            {!readOnly && (
              <button type="button" className="btn ghost sm add-set" onClick={() => addSet(ex.name)}>
                <Plus size={16} strokeWidth={1.75} aria-hidden="true" />Serie
              </button>
            )}
          </article>
        ))}
        {!readOnly && (
          <div className="bonus-actions">
            <button type="button" className="btn secondary" onClick={() => setPicker(true)}>
              <Plus size={18} strokeWidth={1.75} aria-hidden="true" />Aggiungi esercizio
            </button>
            <button type="button" className="btn" onClick={finish} onBlur={() => setConfirmEnd(false)}>
              <Check size={18} strokeWidth={2} aria-hidden="true" />{w.status === "done" ? "Salva le correzioni" : confirmEnd ? "Sì, ho finito" : "Fine allenamento"}
            </button>
          </div>
        )}
      </div>
      <ExercisePicker open={picker} onClose={() => setPicker(false)} catalog={catalog} title="Esercizi del bonus"
        onPick={items => addExercises(items)} />
    </section>
  );
}

// Avvia un allenamento bonus oggi e restituisce il suo indirizzo.
export function startBonus(data, athleteId, day) {
  const id = newId();
  data.outbox.putWorkout({
    id, athlete_id: athleteId, program_id: null, session_id: null, session_name: "Allenamento bonus", bonus: true,
    performed_on: day, status: "in_progress", notes: "", exercise_notes: { order: [] }, started_at: new Date().toISOString(), finished_at: null,
  });
  data.sync().catch(() => {});
  return `/allenamento/bonus/${id}`;
}
