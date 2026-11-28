import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { formatDay, todayIso } from "../../lib/format.js";
import { newId } from "../../lib/trainingOutbox.js";
import { isTrainingDay, nextSession, planForDay, upcomingDays } from "../../lib/trainingRotation.js";
import { useTrainingData } from "./useTrainingData.js";
import SyncNotice from "./SyncNotice.jsx";
import { ArrowRight, Check, ChevronLeft, ChevronRight, SkipForward } from "lucide-react";

// Allenamento dell'atleta: seduta di oggi, calendario dei prossimi giorni, spostamenti.
export default function TrainingHome() {
  const actor = useActor();
  const navigate = useNavigate();
  const data = useTrainingData(actor.id);
  const [choice, setChoice] = useState("");
  const [calendarError, setCalendarError] = useState("");
  const [overrides, setOverrides] = useState(null);
  const readOnly = actor.assisting;
  const today = todayIso();
  const program = data.program;
  const sessions = program?.sessions || [];
  const ov = overrides || data.overrides || [];

  if (data.loading && !program) return <p className="muted">Caricamento…</p>;
  if (!program) {
    return (
      <section className="page narrow">
        <Link to="/" className="back"><ChevronLeft size={18} strokeWidth={1.5} aria-hidden="true" />Home</Link>
        <h1>Allenamento</h1>
        <div className="notice">{data.offline ? "Sei offline e la scheda non è ancora salvata su questo telefono." : "Il tuo coach non ha ancora attivato una scheda."}</div>
      </section>
    );
  }

  const plan = planForDay({ day: today, program, sessions, logs: data.workouts, overrides: ov });
  const days = upcomingDays({ from: today, days: 14, program, sessions, logs: data.workouts, overrides: ov });

  const start = (session, status = "in_progress") => {
    const id = newId();
    const now = new Date().toISOString();
    data.outbox.putWorkout({
      id, athlete_id: actor.id, program_id: program.id, session_id: session.id, session_name: session.name,
      performed_on: today, status, notes: "", started_at: now, finished_at: status === "skipped" ? now : null,
    });
    data.sync();
    if (status === "in_progress") navigate(`/allenamento/seduta/${id}`);
    else data.setPending(data.outbox.pendingCount());
  };

  // Giorno di allenamento o di riposo: lo decide l'atleta con una scelta esplicita, non un tocco che inverte.
  const setDay = async (day, kind) => {
    setCalendarError("");
    if (isTrainingDay(day, program.training_weekdays, ov) === (kind === "training")) return;
    const planned = program.training_weekdays.includes(new Date(`${day}T12:00:00`).getDay());
    const next = ov.filter(o => o.day !== day);
    const res = (kind === "training") === planned
      ? await supabase.from("schedule_overrides").delete().eq("athlete_id", actor.id).eq("day", day)
      : await supabase.from("schedule_overrides").upsert({ athlete_id: actor.id, day, kind }, { onConflict: "athlete_id,day" });
    if (res.error) { setCalendarError("Per cambiare il calendario serve la connessione."); return; }
    setOverrides((kind === "training") === planned ? next : [...next, { day, kind }]);
  };

  const todayLogs = data.workouts.filter(w => w.performed_on === today);
  const finished = todayLogs.filter(w => w.status === "done" || w.status === "skipped");
  const open = todayLogs.find(w => w.status === "in_progress");
  const suggested = plan.session || nextSession(sessions, data.workouts, program.id);
  const chosen = sessions.find(s => s.id === choice) || suggested || sessions[0];
  const anyDone = finished.some(w => w.status === "done");
  const startLabel = anyDone ? "Inizia un'altra seduta" : plan.kind === "rest" ? "Allenati oggi" : "Inizia la seduta";
  const exCount = s => (s.exercises || []).length;

  return (
    <section className="page narrow training-home">
      <Link to="/" className="back"><ChevronLeft size={18} strokeWidth={1.5} aria-hidden="true" />Home</Link>
      <div className="page-head">
        <span className="eyebrow">{program.name}</span>
        <h1>Allenamento</h1>
      </div>
      <SyncNotice pending={data.pending} offline={data.offline} onSync={() => data.sync().then(data.reload)} />

      <section className="now" aria-labelledby="today-title">
        <div className="now-head">
          <span className="eyebrow" id="today-title">Oggi · {formatDay(today)}</span>
          {!anyDone && !open && <span className="muted hint">{plan.kind === "rest" ? "Giorno di riposo" : plan.kind === "skipped" ? "Seduta saltata" : "Giorno di allenamento"}</span>}
        </div>

        {finished.length > 0 && (
          <ul className="today-done">
            {finished.map(w => (
              <li key={w.id}>
                {w.status === "done" ? <Check size={18} strokeWidth={1.5} aria-hidden="true" /> : <SkipForward size={18} strokeWidth={1.5} aria-hidden="true" />}
                <span>{w.session_name}</span>
                <span className="muted">{w.status === "done" ? "fatta" : "saltata"}</span>
              </li>
            ))}
          </ul>
        )}

        {open ? (
          <>
            <h2>{open.session_name} in corso</h2>
            <Link className="btn lg block" to={`/allenamento/seduta/${open.id}`}>Riprendi la seduta<ArrowRight size={20} strokeWidth={1.5} aria-hidden="true" /></Link>
          </>
        ) : !readOnly && sessions.length > 0 && (
          <>
            <fieldset className="plain session-pick">
              <legend>{anyDone ? "Vuoi fare un'altra seduta? Scegli quale" : "Scegli la seduta"}</legend>
              {sessions.map(s => (
                <button key={s.id} type="button" className="session-option" aria-pressed={chosen?.id === s.id} onClick={() => setChoice(s.id)}>
                  <span className="session-name">{s.name}</span>
                  <span className="muted">{exCount(s)} {exCount(s) === 1 ? "esercizio" : "esercizi"}{s.id === suggested?.id ? " · prossima nella scheda" : ""}</span>
                </button>
              ))}
            </fieldset>
            <button className="btn lg block" type="button" onClick={() => start(chosen)}>
              {startLabel}<ArrowRight size={20} strokeWidth={1.5} aria-hidden="true" />
            </button>
            {plan.kind === "training" && !finished.length && (
              <button className="btn link" type="button" onClick={() => start(chosen, "skipped")}>Salta oggi, la seduta passa al prossimo allenamento</button>
            )}
          </>
        )}
      </section>

      {program.notes && <div className="coach-note"><h2 className="eyebrow">Indicazioni del coach</h2><p className="pre">{program.notes}</p></div>}

      <section className="stack" aria-labelledby="week-title">
        <h2 className="eyebrow" id="week-title">Prossimi giorni</h2>
        <p className="muted hint">Per ogni giorno scegli tu se allenarti o riposare. La seduta la scegli il giorno stesso.</p>
        {calendarError && <div className="notice error" role="alert">{calendarError}</div>}
        <ul className="lines plan-days">
          {days.slice(1, 8).map(d => {
            const training = d.kind === "training";
            return (
              <li key={d.day}>
                <span className="plan-day-text">
                  <span className="day-name">{formatDay(d.day)}</span>
                  <span className="muted">{training ? `Prevista: ${d.session?.name || "seduta"}` : d.kind === "rest" ? "Riposo" : d.kind === "done" ? "Fatta" : "Saltata"}</span>
                </span>
                {(d.kind === "training" || d.kind === "rest") && (
                  <span className="seg mini" role="group" aria-label={`${formatDay(d.day)}: allenamento o riposo`}>
                    <button type="button" className="seg-btn" aria-pressed={training} disabled={readOnly} onClick={() => setDay(d.day, "training")}>Allenamento</button>
                    <button type="button" className="seg-btn" aria-pressed={!training} disabled={readOnly} onClick={() => setDay(d.day, "rest")}>Riposo</button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <Link to="/allenamento/storico" className="row-link">Le mie sedute<ChevronRight size={20} strokeWidth={1.5} aria-hidden="true" /></Link>
    </section>
  );
}
