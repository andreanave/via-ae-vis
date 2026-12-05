import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Check, ChevronRight, Dumbbell, History, Play, SkipForward } from "lucide-react";
import Band from "../../ui/Band.jsx";
import Sheet from "../../ui/Sheet.jsx";
import { useActor } from "../../lib/assist.jsx";
import { formatDay, todayIso } from "../../lib/format.js";
import { newId } from "../../lib/trainingOutbox.js";
import { nextSession } from "../../lib/trainingRotation.js";
import { useTrainingData } from "./useTrainingData.js";
import SyncNotice from "./SyncNotice.jsx";

const restText = s => (!s ? null : s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : `${s}"`);
const exLabel = n => `${n} ${n === 1 ? "esercizio" : "esercizi"}`;
const STATUS = { done: "Completata", skipped: "Saltata", in_progress: "In corso" };

// Allenamento dell'atleta, minimo come Rep Count (vocale Nave 5/12): i Programmi da aprire e far partire,
// il Registro delle sedute fatte. Niente calendario e niente indicazioni generali: quelle stanno sugli esercizi.
export default function TrainingHome() {
  const actor = useActor();
  const navigate = useNavigate();
  const data = useTrainingData(actor.id);
  const [openId, setOpenId] = useState(null);
  const readOnly = actor.assisting;
  const today = todayIso();
  const program = data.program;
  const sessions = program?.sessions || [];

  if (data.loading && !program) return <p className="muted">Caricamento…</p>;

  const workouts = [...(data.workouts || [])].sort((a, b) => (b.performed_on || "").localeCompare(a.performed_on || "") || (b.started_at || "").localeCompare(a.started_at || ""));
  // Seduta lasciata aperta (anche di un altro giorno): si riprende, oppure si chiude iniziandone un'altra.
  const open = workouts.find(w => w.status === "in_progress") || null;
  const suggested = program ? nextSession(sessions, data.workouts, program.id) : null;
  const lastOf = s => workouts.find(w => w.session_id === s.id && w.status === "done");
  const openSession = sessions.find(s => s.id === openId) || null;

  // Più sedute nello stesso giorno: se ne resta una aperta, la chiudo prima di iniziare la nuova.
  // Con serie spuntate decide l'atleta se conta come svolta (scelta di Nave 5/12); senza serie è saltata.
  const openSetsDone = (() => {
    if (!open) return 0;
    const local = Object.values(data.outbox.get(open.id)?.sets || {});
    const remote = (data.sets || []).filter(x => x.workout_id === open.id && !local.some(l => l.id === x.id));
    return [...local, ...remote].filter(x => !x.deleted && x.done_at).length;
  })();
  const closeOpen = status => {
    if (!open) return;
    // Riga completa: se la seduta era aperta su un altro telefono non è nella coda locale.
    const { synthetic: _s, ...row } = open;
    data.outbox.putWorkout({ ...row, status, finished_at: new Date().toISOString() });
  };
  const start = (session, openStatus = "skipped") => {
    closeOpen(openStatus);
    const id = newId();
    data.outbox.putWorkout({
      id, athlete_id: actor.id, program_id: program.id, session_id: session.id, session_name: session.name,
      performed_on: today, status: "in_progress", notes: "", started_at: new Date().toISOString(), finished_at: null,
    });
    data.sync();
    navigate(`/allenamento/seduta/${id}`);
  };

  return (
    <section className="hf-page training-home rc">
      <Band title="Allenamento" />
      <div className="hf-cards">
        <SyncNotice pending={data.pending} offline={data.offline} onSync={() => data.sync().then(data.reload)} />

        {open && (
          <Link to={`/allenamento/seduta/${open.id}`} className="hf-card now-card rc-resume">
            <span className="now-icon" aria-hidden="true"><Dumbbell size={20} strokeWidth={1.75} /></span>
            <span className="now-text"><span className="now-eyebrow">In corso</span><strong>{open.session_name}</strong><small>Tocca per riprendere</small></span>
            <span className="now-go" aria-label="Riprendi"><ArrowRight size={18} strokeWidth={2} aria-hidden="true" /></span>
          </Link>
        )}

        <section aria-labelledby="rc-programs" className="rc-section">
          <h2 id="rc-programs" className="rc-title">Programmi{program?.name && <small>{program.name}</small>}</h2>
          {!program && (
            <div className="hf-card"><p style={{ margin: 0 }}>{data.offline ? "Sei offline e la scheda non è ancora salvata su questo telefono." : "Il tuo coach non ha ancora attivato una scheda."}</p></div>
          )}
          {sessions.length > 0 && (
            <ul className="rc-programs">
              {sessions.map(s => {
                const last = lastOf(s);
                const names = (s.exercises || []).map(e => e.name).filter(Boolean);
                return (
                  <li key={s.id}>
                    <button type="button" className="rc-program" onClick={() => setOpenId(s.id)}>
                      <span className="rc-program-head">
                        <strong>{s.name}</strong>
                        {s.id === suggested?.id && <span className="rc-next">Prossimo</span>}
                      </span>
                      <span className="rc-program-ex">{names.slice(0, 4).join(" · ")}{names.length > 4 ? ` · +${names.length - 4}` : ""}</span>
                      <span className="rc-program-meta">{exLabel(names.length)}{last ? ` · ultima ${formatDay(last.performed_on)}` : " · mai fatta"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="rc-log" className="rc-section">
          <h2 id="rc-log" className="rc-title">Registro</h2>
          {workouts.length === 0 ? (
            <div className="hf-card"><p className="muted" style={{ margin: 0 }}>Le sedute che fai finiscono qui e nel Report.</p></div>
          ) : (
            <ul className="ios-group rc-log">
              {workouts.slice(0, 4).map(w => (
                <li key={w.id}>
                  <Link to={w.status === "in_progress" ? `/allenamento/seduta/${w.id}` : "/allenamento/storico"} className="ios-row">
                    <span className="rc-log-date num"><strong>{Number((w.performed_on || "").slice(8))}</strong><small>{new Date(`${w.performed_on}T12:00:00`).toLocaleDateString("it-IT", { month: "short" })}</small></span>
                    <span className="day-field-label">{w.session_name}<small>{STATUS[w.status] || w.status}</small></span>
                    {w.status === "done" ? <Check size={16} strokeWidth={2.5} aria-hidden="true" className="rc-ok" /> : w.status === "skipped" ? <SkipForward size={16} strokeWidth={1.75} aria-hidden="true" /> : null}
                  </Link>
                </li>
              ))}
              <li>
                <Link to="/allenamento/storico" className="ios-row rc-all">
                  <History size={18} strokeWidth={1.75} aria-hidden="true" />
                  <span className="day-field-label">Tutte le sedute</span>
                  <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />
                </Link>
              </li>
            </ul>
          )}
        </section>
      </div>

      {openSession && (
        <Sheet open onClose={() => setOpenId(null)} title={openSession.name}>
          <div className="stack rc-sheet">
            <ul className="ios-group rc-ex">
              {(openSession.exercises || []).map(e => (
                <li key={e.id} className="ios-row">
                  <span className="day-field-label">{e.name}
                    <small>{[e.sets && `${e.sets} × ${e.reps || "—"}`, e.rir && `RIR ${e.rir}`, restText(e.rest_seconds) && `recupero ${restText(e.rest_seconds)}`].filter(Boolean).join(" · ")}</small>
                  </span>
                </li>
              ))}
            </ul>
            {!readOnly && open?.session_id === openSession.id ? (
              <Link to={`/allenamento/seduta/${open.id}`} className="btn lg block">Riprendi la seduta<ArrowRight size={18} strokeWidth={2} aria-hidden="true" /></Link>
            ) : !readOnly && (
              <>
                {open && openSetsDone > 0 ? (
                  <div className="rc-ask" role="group" aria-label={`${open.session_name} è ancora aperta`}>
                    <p style={{ margin: 0 }}><strong>{open.session_name}</strong> è ancora aperta con {openSetsDone} {openSetsDone === 1 ? "serie fatta" : "serie fatte"}. Come la conto?</p>
                    <button type="button" className="btn lg block" onClick={() => start(openSession, "done")}>
                      <Check size={18} strokeWidth={2} aria-hidden="true" />Svolta, inizia {openSession.name}
                    </button>
                    <button type="button" className="btn secondary lg block" onClick={() => start(openSession, "skipped")}>
                      <SkipForward size={18} strokeWidth={2} aria-hidden="true" />Saltata, inizia {openSession.name}
                    </button>
                    <p className="muted hint" style={{ margin: 0 }}>Solo le sedute svolte contano nel Report. Restano tutte nel registro.</p>
                  </div>
                ) : (
                  <>
                    <button type="button" className="btn lg block" onClick={() => start(openSession, "skipped")}>
                      <Play size={18} strokeWidth={2} aria-hidden="true" />Inizia {openSession.name}
                    </button>
                    {open && <p className="muted hint" style={{ margin: 0 }}>{open.session_name} è ancora aperta senza serie fatte: iniziando questa la segno come saltata.</p>}
                  </>
                )}
              </>
            )}
          </div>
        </Sheet>
      )}
    </section>
  );
}
