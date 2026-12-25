import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, CalendarCheck, CalendarDays, CalendarCog, Check, ClipboardList, PlayCircle, Zap, ChevronRight, Dumbbell, History, Moon, Play, RotateCcw, SkipForward, ChartLine, Send } from "lucide-react";
import Band from "../../ui/Band.jsx";
import Sheet from "../../ui/Sheet.jsx";
import { useActor } from "../../lib/assist.jsx";
import { supabase } from "../../lib/supabase.js";
import { formatDay, todayIso } from "../../lib/format.js";
import { newId } from "../../lib/trainingOutbox.js";
import { nextSession, planForDay, upcomingDays } from "../../lib/trainingRotation.js";
import { isShifted } from "../../lib/dayShift.js";
import { clearFrom, clearShift } from "../../lib/dayOverrides.js";
import { postToCoach } from "../../lib/coachPost.js";
import { deleteWorkout } from "./trainingApi.js";
import { useTrainingData } from "./useTrainingData.js";
import { VideoButton } from "./ExerciseVideo.jsx";
import SyncNotice from "./SyncNotice.jsx";
import { ApproachChips, MethodGuideButton, MethodInfoProvider } from "./MethodInfo.jsx";
import { methodsIn } from "../../lib/trainingMethods.js";
import { recLabel } from "../../lib/programEdit.js";
import { writeActiveWorkout } from "../../app/sections.js";
import { keepTogether } from "../../ui/text.js";
import DayStrip from "./DayStrip.jsx";
import DaySheet from "./DaySheet.jsx";
import ChangeNoteCard from "../athlete/ChangeNoteCard.jsx";
import { startBonus } from "./startBonus.js";
import PastWorkoutSheet, { MissedYesterday } from "./PastWorkoutSheet.jsx";
import { closingTime } from "../../lib/lateWorkout.js";
import { ownsModule } from "../../lib/soloState.js";

const exLabel = n => `${n} ${n === 1 ? "esercizio" : "esercizi"}`;
const STATUS = { done: "Completata", skipped: "Saltata", in_progress: "In corso" };

// Allenamento dell'atleta, minimo come Rep Count (vocale Nave 5/12): una sola azione per oggi, i prossimi giorni
// con la seduta prevista dalla rotazione, i Programmi da aprire e il Registro delle sedute fatte.
// "Salto l'allenamento di oggi" e ogni giorno della striscia aprono DaySheet (Nave 11/12): sposta, allenati qui, saltata con nota (anomalia) e sedute che scalano o settimana che slitta.
export default function TrainingHome() {
  const actor = useActor();
  const navigate = useNavigate();
  const data = useTrainingData(actor.id);
  // Seduta aperta o no: l'icona Allenamento della barra riporta nella seduta solo se è ancora aperta.
  useEffect(() => {
    if (data.loading || actor.assisting || !data.workouts) return;
    const o = data.workouts.find(w => w.status === "in_progress");
    const b = (data.bonusWorkouts || []).find(w => w.status === "in_progress");
    writeActiveWorkout(actor.id, o ? `/allenamento/seduta/${o.id}` : b ? `/allenamento/bonus/${b.id}` : null);
  }, [data.loading, data.workouts, data.bonusWorkouts, actor.id, actor.assisting]);
  // Gruppo Telegram per i video al coach (Nave 10/12: per ora i video passano dal gruppo di ogni atleta).
  const [videoGroup, setVideoGroup] = useState(null);
  useEffect(() => {
    supabase.from("care_links").select("telegram_url").eq("athlete_id", actor.id).eq("status", "active")
      .contains("modules", ["training"]).limit(1).maybeSingle().then(({ data: l }) => setVideoGroup(l?.telegram_url || null), () => {});
  }, [actor.id]);
  const [openId, setOpenId] = useState(null);
  const [pickedDay, setPickedDay] = useState(null);
  const [pickedMode, setPickedMode] = useState(null);
  const [dayBusy, setDayBusy] = useState(false);
  const [dayError, setDayError] = useState("");
  const [confirmRestore, setConfirmRestore] = useState(false);
  // Allenamento fatto e non segnato (Nave 22/12): «ieri» oppure un giorno, dal registro o dall'avviso in Oggi.
  const [params, setParams] = useSearchParams();
  const late = params.get("registra");
  const setLate = v => setParams(v ? { registra: v } : {}, { replace: true });
  const readOnly = actor.assisting;
  const today = todayIso();
  const program = data.program;
  const sessions = program?.sessions || [];

  if (data.loading && !program) return <p className="muted">Caricamento…</p>;

  const workouts = [...(data.workouts || [])].sort((a, b) => (b.performed_on || "").localeCompare(a.performed_on || "") || (b.started_at || "").localeCompare(a.started_at || ""));
  // Seduta lasciata aperta (anche di un altro giorno): si riprende, oppure si chiude iniziandone un'altra.
  const open = workouts.find(w => w.status === "in_progress") || null;
  // Registro (Nave 20/12): anche gli allenamenti bonus, che restano fuori da rotazione e proposte ma vanno ritrovati.
  const logged = [...workouts, ...(data.bonusWorkouts || [])].sort((a, b) => (b.performed_on || "").localeCompare(a.performed_on || "") || (b.started_at || "").localeCompare(a.started_at || ""));
  // Allenamento bonus (Nave 19/12): a parte dalla scheda, si apre nei giorni liberi o dopo la seduta del giorno.
  const bonusOpen = (data.bonusWorkouts || []).find(w => w.status === "in_progress") || null;
  const bonusToday = (data.bonusWorkouts || []).filter(w => w.performed_on === today && w.status === "done");
  const goBonus = () => navigate(bonusOpen ? `/allenamento/bonus/${bonusOpen.id}` : startBonus(data, actor.id, today));
  const suggested = program ? nextSession(sessions, data.workouts, program, { day: todayIso(), overrides: data.overrides || [] }) : null;
  const lastOf = s => workouts.find(w => w.session_id === s.id && w.status === "done");
  const openSession = sessions.find(s => s.id === openId) || null;
  const overrides = data.overrides || [];
  const plan = program ? planForDay({ day: today, program, sessions, logs: data.workouts, overrides }) : { kind: "none" };
  const shifted = isShifted(overrides, today);
  const days = program ? upcomingDays({ from: today, days: 7, program, sessions, logs: data.workouts, overrides }) : [];
  const changeDay = async fn => {
    setDayBusy(true); setDayError("");
    try { await fn(); } catch { setDayError("Non sono riuscito a salvare: controlla la connessione e riprova."); } finally { setDayBusy(false); }
  };
  const undoRest = () => changeDay(() => clearShift(actor.id, today));
  // Ripristina la settimana: cosa è cambiato da oggi nei prossimi giorni (spostamenti, salti), e come annullarlo tutto.
  const lastDay = days.length ? days[days.length - 1].day : today;
  const changedRows = overrides.filter(o => o.day >= today && o.day <= lastDay);
  const skippedAhead = (data.workouts || []).filter(w => w.status === "skipped" && w.performed_on >= today && w.performed_on <= lastDay);
  const canRestore = !readOnly && (changedRows.length > 0 || skippedAhead.length > 0);
  const restoreWeek = () => {
    if (!confirmRestore) { setConfirmRestore(true); return; }
    setConfirmRestore(false);
    changeDay(async () => {
      for (const w of skippedAhead) await deleteWorkout(w);
      await clearFrom(actor.id, today, lastDay);
      await data.sync().catch(() => {});
      data.reload?.();
      postToCoach(actor.id, "Ho rimesso la settimana come da scheda: annullati spostamenti e sedute saltate da oggi.", { type: "training_restore", day: today }, { module: "training" }).catch(() => {});
    });
  };

  // Più sedute nello stesso giorno: se ne resta una aperta, la chiudo prima di iniziare la nuova.
  // Con serie spuntate decide l'atleta se conta come svolta (scelta di Nave 5/12); senza serie è saltata.
  const openSets = (() => {
    if (!open) return [];
    const local = Object.values(data.outbox.get(open.id)?.sets || {});
    const remote = (data.sets || []).filter(x => x.workout_id === open.id && !local.some(l => l.id === x.id));
    return [...local, ...remote].filter(x => !x.deleted && x.done_at);
  })();
  const openSetsDone = openSets.length;
  const closeOpen = status => {
    if (!open) return;
    // Riga completa: se la seduta era aperta su un altro telefono non è nella coda locale.
    const { synthetic: _s, ...row } = open;
    data.outbox.putWorkout({ ...row, status, finished_at: closingTime(open, openSets, today) });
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
    <MethodInfoProvider>
    <section className="hf-page training-home rc">
      <Band title="Allenamento" />
      <div className="hf-cards">
        <SyncNotice pending={data.pending} offline={data.offline} failed={data.syncFailed} onSync={() => data.sync().then(data.reload)} />
        <ChangeNoteCard athleteId={actor.id} area="training" />

        {!readOnly && !data.loading && !open && <MissedYesterday athleteId={actor.id} training={data} onRegister={() => setLate("ieri")} />}

        {/* Una sola azione per oggi: riprendi, inizia la seduta prevista, oppure giorno di riposo. */}
        {open ? (
          <Link to={`/allenamento/seduta/${open.id}`} className="hf-card now-card rc-resume">
            <span className="now-icon" aria-hidden="true"><Dumbbell size={20} strokeWidth={1.75} /></span>
            <span className="now-text"><span className="now-eyebrow">In corso</span><strong>{open.session_name}</strong><small>Tocca per riprendere</small></span>
            <span className="now-go" aria-label="Riprendi"><ArrowRight size={18} strokeWidth={2} aria-hidden="true" /></span>
          </Link>
        ) : plan.kind === "training" && plan.session ? (
          <div className="hf-card rc-today">
            <button type="button" className="rc-today-main" onClick={() => setOpenId(plan.session.id)}>
              <span className="now-icon" aria-hidden="true"><Play size={20} strokeWidth={1.75} /></span>
              <span className="now-text"><span className="now-eyebrow">Oggi</span><strong>{plan.session.name}</strong>
                <small>{exLabel((plan.session.exercises || []).length)} · tocca per vedere e iniziare</small></span>
              <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
            </button>
            {!readOnly && <button type="button" className="rc-today-rest" disabled={dayBusy} onClick={() => { setPickedMode("skip"); setPickedDay(today); }}><Moon size={16} strokeWidth={1.75} aria-hidden="true" />Salto l'allenamento di oggi</button>}
          </div>
        ) : plan.kind === "rest" ? (
          <div className="hf-card rc-today is-rest">
            <div className="rc-today-main">
              <span className="now-icon" aria-hidden="true"><Moon size={20} strokeWidth={1.75} /></span>
              <span className="now-text"><span className="now-eyebrow">Oggi</span><strong>Riposo</strong>
                <small>{shifted ? "Hai spostato la settimana di un giorno: anche l'alimentazione segue il giorno di riposo." : plan.session ? `Prossima seduta: ${plan.session.name}` : "Goditi il recupero."}</small></span>
            </div>
            {!readOnly && shifted && <button type="button" className="rc-today-rest" disabled={dayBusy} onClick={undoRest}><RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />Annulla, oggi mi alleno</button>}
            {!readOnly && !shifted && <button type="button" className="rc-today-rest" onClick={() => setPickedDay(today)}><Dumbbell size={16} strokeWidth={1.75} aria-hidden="true" />Oggi mi alleno lo stesso</button>}
            {!readOnly && !bonusOpen && <button type="button" className="rc-today-rest" onClick={goBonus}><Zap size={16} strokeWidth={1.75} aria-hidden="true" />Allenamento bonus, scelgo io gli esercizi</button>}
          </div>
        ) : plan.kind === "skipped" ? (
          <button type="button" className="hf-card now-card rc-resume is-skipped" onClick={() => setPickedDay(today)} disabled={readOnly}>
            <span className="now-icon" aria-hidden="true"><SkipForward size={20} strokeWidth={1.75} /></span>
            <span className="now-text"><span className="now-eyebrow">Oggi saltata</span><strong>{plan.workout.session_name}</strong>
              <small>{plan.workout.notes || "Tocca per vedere o annullare"}</small></span>
            <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        ) : plan.kind === "done" ? (
          <Link to={`/allenamento/registro/${plan.workout.id}`} className="hf-card now-card rc-resume done">
            <span className="now-icon" aria-hidden="true"><Check size={20} strokeWidth={2} /></span>
            <span className="now-text"><span className="now-eyebrow">Oggi fatto</span><strong>{(plan.workouts || [plan.workout]).map(w => w.session_name).join(" + ")}</strong><small>Tocca per rivedere o correggere le serie</small></span>
            <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
          </Link>
        ) : null}
        {bonusOpen ? (
          <Link to={`/allenamento/bonus/${bonusOpen.id}`} className="hf-card now-card rc-resume bonus">
            <span className="now-icon" aria-hidden="true"><Zap size={20} strokeWidth={1.75} /></span>
            <span className="now-text"><span className="now-eyebrow">Bonus in corso</span><strong>Allenamento bonus</strong><small>Tocca per riprendere</small></span>
            <span className="now-go" aria-label="Riprendi"><ArrowRight size={18} strokeWidth={2} aria-hidden="true" /></span>
          </Link>
        ) : !readOnly && plan.kind === "done" ? (
          <button type="button" className="btn ghost sm rc-bonus" onClick={goBonus}><Zap size={16} strokeWidth={1.75} aria-hidden="true" />Aggiungi un allenamento bonus</button>
        ) : null}
        {bonusToday.length > 0 && !bonusOpen && (
          <p className="muted hint rc-bonus-done">Oggi anche {bonusToday.length === 1 ? "un allenamento bonus" : `${bonusToday.length} allenamenti bonus`}: li trovi nel registro, a parte dalla scheda.</p>
        )}
        {dayError && <p className="error" role="alert" style={{ margin: 0 }}>{dayError}</p>}

        {days.length > 0 && (
          <section aria-labelledby="rc-next-days" className="rc-section">
            <h2 id="rc-next-days" className="rc-title">Prossimi giorni</h2>
            <DayStrip days={days} today={today} onPick={readOnly ? null : d => setPickedDay(d.day)} />
            <div className="rc-days-foot">
              {!readOnly && <p className="muted hint rc-days-hint">Tocca un giorno per spostare o saltare la seduta.</p>}
              {canRestore && (
                <button type="button" className={`btn ${confirmRestore ? "secondary" : "link"} sm rc-restore`} disabled={dayBusy} onClick={restoreWeek}
                  onBlur={() => setConfirmRestore(false)}>
                  <RotateCcw size={15} strokeWidth={2} aria-hidden="true" />{confirmRestore ? "Sì, come da scheda" : "Ripristina la settimana"}
                </button>
              )}
            </div>
          </section>
        )}

        <section aria-labelledby="rc-programs" className="rc-section">
          <h2 id="rc-programs" className="rc-title">Programmi{program?.name && <small>{program.name}</small>}</h2>
          {!program && (
            <div className="hf-card"><p style={{ margin: 0 }}>{data.offline ? "Sei offline e la scheda non è ancora salvata su questo telefono." : ownsModule("training") ? "Non hai ancora una scheda attiva: scrivila a mano o caricala da una foto." : "Il tuo coach non ha ancora attivato una scheda."}</p>
              {ownsModule("training") && !readOnly && !data.offline && <Link to="/allenamento/scheda" className="btn block" style={{ marginTop: "0.75rem" }}>Prepara la tua scheda</Link>}</div>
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
                      {/* Compatto (Nave 24/12): l'elenco con un esercizio per riga occupava mezzo schermo a seduta. */}
                      <span className="rc-program-ex">{keepTogether(names.slice(0, 4).join(" · "))}{names.length > 4 ? ` · +${names.length - 4}` : ""}</span>
                      <span className="rc-program-meta">{exLabel(names.length)}{last ? ` · ultima ${formatDay(last.performed_on)}` : " · mai fatta"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {program && <ul className="ios-group rc-guide"><li><MethodGuideButton /></li>
            {ownsModule("training") && !readOnly && <li><Link to="/allenamento/scheda" className="ios-row rc-all"><ClipboardList size={18} strokeWidth={1.75} aria-hidden="true" />
              <span className="day-field-label">La mia scheda<small>Cambiala, caricane una nuova o riprendi le vecchie</small></span>
              <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" /></Link></li>}
            {!readOnly && <li><Link to="/allenamento/giorni" className="ios-row rc-all"><CalendarCog size={18} strokeWidth={1.75} aria-hidden="true" />
              <span className="day-field-label">I miei giorni di allenamento<small>Correggi i giorni della settimana</small></span>
              <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" /></Link></li>}</ul>}
        </section>

        <section aria-labelledby="rc-log" className="rc-section">
          <h2 id="rc-log" className="rc-title">Registro</h2>
          {!readOnly && program && sessions.length > 0 && (
            <ul className="ios-group rc-late"><li><button type="button" className="ios-row rc-all" onClick={() => setLate("giorno")}>
              <CalendarCheck size={18} strokeWidth={1.75} aria-hidden="true" />
              <span className="day-field-label">Allenamento già fatto<small>Registralo se non l'avevi segnato</small></span>
              <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" /></button></li></ul>
          )}
          {logged.length === 0 ? (
            <div className="hf-card"><p className="muted" style={{ margin: 0 }}>Le sedute che fai finiscono qui e nel Report.</p></div>
          ) : (
            <ul className="ios-group rc-log">
              {logged.slice(0, 4).map(w => (
                <li key={w.id}>
                  <Link to={w.status === "skipped" ? "/allenamento/storico" : w.status === "in_progress" ? `/allenamento/${w.bonus ? "bonus" : "seduta"}/${w.id}` : `/allenamento/registro/${w.id}`} className="ios-row">
                    <span className="rc-log-date num"><strong>{Number((w.performed_on || "").slice(8))}</strong><small>{new Date(`${w.performed_on}T12:00:00`).toLocaleDateString("it-IT", { month: "short" })}</small></span>
                    <span className="day-field-label">{w.session_name}<small>{STATUS[w.status] || w.status}{w.bonus ? " · a parte dalla scheda" : ""}</small></span>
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
              <li>
                <Link to="/allenamento/storico?vista=esercizi" className="ios-row rc-all">
                  <ChartLine size={18} strokeWidth={1.75} aria-hidden="true" />
                  <span className="day-field-label">Storico per esercizio</span>
                  <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />
                </Link>
              </li>
              <li>
                <Link to="/allenamento/mese" className="ios-row rc-all">
                  <CalendarDays size={18} strokeWidth={1.75} aria-hidden="true" />
                  <span className="day-field-label">Report del mese</span>
                  <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />
                </Link>
              </li>
              {videoGroup && (
                <li>
                  <a href={videoGroup} target="_blank" rel="noreferrer" className="ios-row rc-all">
                    <Send size={18} strokeWidth={1.75} aria-hidden="true" />
                    <span className="day-field-label">Video al coach<small className="muted"> · gruppo Telegram</small></span>
                    <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />
                  </a>
                </li>
              )}
            </ul>
          )}
        </section>
      </div>

      {late && !readOnly && program && !data.loading && (
        <PastWorkoutSheet athleteId={actor.id} data={data} open={open} initial={late} onClose={() => setLate(null)} />
      )}

      {pickedDay && program && days.find(d => d.day === pickedDay) && (
        <DaySheet entry={days.find(d => d.day === pickedDay)} onClose={() => { setPickedDay(null); setPickedMode(null); }} initialMode={pickedMode} athleteId={actor.id} today={today}
          days={days} program={program} sessions={sessions} logs={data.workouts || []} overrides={overrides}
          outbox={data.outbox} sync={() => data.sync().then(data.reload)} />
      )}

      {openSession && (
        <Sheet open onClose={() => setOpenId(null)} title={openSession.name}>
          <div className="stack rc-sheet">
            <ul className="ios-group rc-ex">
              {(openSession.exercises || []).map(e => {
                const info = (data.catalog || []).find(c => c.id === e.exercise_id);
                return (
                <li key={e.id} className="ios-row">
                  <span className="day-field-label">{e.group_label && <span className="num rc-ex-group">{e.group_label} </span>}{e.name}
                    <small>{[!methodsIn(e.load).length && e.load, e.sets && `${e.sets} × ${e.reps || "—"}`, e.rir && `RIR ${e.rir}`, recLabel(e.rest_seconds)].filter(Boolean).join(" · ")}</small>
                    {/* Metodiche toccabili (Nave 10/12): il nome dell'approccio apre la spiegazione. */}
                    <ApproachChips text={[e.load, e.notes].filter(Boolean).join(" + ")} />
                  </span>
                  {/* Video del coach anche prima di iniziare (Nave 24/12). */}
                  <VideoButton className="rc-ex-video" url={e.video_url || info?.video_url} name={e.name} instructions={info?.instructions} label={`Guarda il video di ${e.name}`}>
                    <PlayCircle size={22} strokeWidth={1.6} aria-hidden="true" />
                  </VideoButton>
                </li>
                );
              })}
            </ul>
            {/* Il pulsante di avvio resta fermo in fondo al foglio (Nave 11/12): niente scorrere fino all'ultimo esercizio. */}
            {!readOnly && <div className="sheet-cta">
            {open?.session_id === openSession.id ? (
              <Link to={`/allenamento/seduta/${open.id}`} className="btn lg block">Riprendi la seduta<ArrowRight size={18} strokeWidth={2} aria-hidden="true" /></Link>
            ) : (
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
            </div>}
          </div>
        </Sheet>
      )}
    </section>
    </MethodInfoProvider>
  );
}
