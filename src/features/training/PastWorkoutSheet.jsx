import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, CalendarCheck, Check } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import DayStrip from "./DayStrip.jsx";
import { formatDay, todayIso } from "../../lib/format.js";
import { addDays } from "../../lib/checkinMath.js";
import { newId } from "../../lib/trainingOutbox.js";
import { clearDay } from "../../lib/dayOverrides.js";
import { atTime, keepSets, missedYesterday, pastDays } from "../../lib/lateWorkout.js";

const longDay = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
const clock = iso => (iso ? new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }) : "");

const NO_KEY = (athleteId, day) => `app.missed.${athleteId}.${day}`;

// «Ieri era previsto Upper 1 e non risulta»: in Oggi e in Allenamento, finché l'atleta non risponde.
// «No» lo toglie soltanto: un allenamento non fatto non si recupera per forza (Nave 14/12).
export function MissedYesterday({ athleteId, training, onRegister }) {
  const [answered, setAnswered] = useState(null);
  const today = todayIso();
  const missed = missedYesterday({ today, program: training?.program, sessions: training?.program?.sessions || [], logs: training?.workouts || [], overrides: training?.overrides || [] });
  if (!missed) return null;
  const key = NO_KEY(athleteId, missed.day);
  const saidNo = (() => { try { return localStorage.getItem(key) === "no"; } catch { return false; } })();
  if (saidNo || answered === missed.day) return null;
  const no = () => { try { localStorage.setItem(key, "no"); } catch { /* solo per ora */ } setAnswered(missed.day); };
  return (
    <section className="hf-card missed-card" aria-label="Allenamento di ieri non segnato">
      <span className="now-icon" aria-hidden="true"><CalendarCheck size={20} strokeWidth={1.75} /></span>
      <p><strong>Ieri hai fatto {missed.session.name}?</strong><small className="muted">Era previsto, ma nel registro non c'è.</small></p>
      <div className="missed-actions">
        {onRegister ? <button type="button" className="btn" onClick={onRegister}>Sì, lo registro</button>
          : <Link to="/allenamento?registra=ieri" className="btn">Sì, lo registro</Link>}
        <button type="button" className="btn ghost" onClick={no}>Non l'ho fatto</button>
      </div>
    </section>
  );
}

// Registra una seduta già fatta (Nave 22/12: «nel caso ricapitasse che uno si allena senza segnare»): giorno, seduta
// e orari, poi si compilano le serie nella stessa schermata della palestra, senza timer.
export default function PastWorkoutSheet({ athleteId, data, open, initial, onClose }) {
  const navigate = useNavigate();
  const today = todayIso();
  const { program, workouts, overrides = [] } = data;
  const sessions = useMemo(() => [...program.sessions].sort((a, b) => a.position - b.position), [program]);
  const days = useMemo(() => pastDays({ today, program, sessions, logs: workouts, overrides }), [today, program, sessions, workouts, overrides]);
  const entryOf = d => days.find(x => x.day === d);
  // Si apre su ieri, oppure sull'ultimo giorno in cui manca qualcosa.
  const [day, setDay] = useState(() => (initial === "ieri" ? null : [...days].reverse().find(d => d.kind === "training" && d.day < today)?.day) || addDays(today, -1));
  const [picked, setPicked] = useState(null);
  const sessionId = picked || (entryOf(day)?.kind === "done" ? null : entryOf(day)?.session?.id) || null;
  // Gli orari partono da quelli dell'ultima seduta fatta: sono solo una proposta da correggere.
  const last = useMemo(() => workouts.filter(w => w.status === "done" && w.started_at && w.finished_at)
    .sort((a, b) => b.performed_on.localeCompare(a.performed_on))[0], [workouts]);
  const [from, setFrom] = useState(() => clock(last?.started_at));
  const [to, setTo] = useState(() => clock(last?.finished_at));

  const session = sessions.find(s => s.id === sessionId) || null;
  const already = session && workouts.some(w => w.performed_on === day && w.status === "done" && w.session_id === session.id);
  const wrongOrder = from && to && to <= from;
  const future = from && to && !wrongOrder && Date.parse(atTime(day, to)) > Date.now();
  const problem = already ? `${session.name} è già nel registro di quel giorno.` : wrongOrder ? "La fine deve essere dopo l'inizio." : future ? "La fine è più avanti di adesso." : "";
  const ready = session && from && to && !problem;

  const start = e => {
    e.preventDefault();
    if (!ready) return;
    // Giorno segnato come saltato: la stessa riga diventa la seduta fatta, senza perdere la nota.
    const skipped = workouts.find(w => w.performed_on === day && w.status === "skipped");
    const id = skipped?.id || newId();
    const { synthetic: _s, ...row } = skipped || {};
    data.outbox.putWorkout({
      notes: "", ...row, id, athlete_id: athleteId, program_id: program.id, session_id: session.id, session_name: session.name, performed_on: day,
      status: "in_progress", started_at: atTime(day, from), finished_at: atTime(day, to), exercise_notes: { ...(row.exercise_notes || {}), _late: true },
    });
    if (skipped) keepSets(data.outbox, id, data.sets);
    if (overrides.some(o => o.day === day && o.source === "skip")) clearDay(athleteId, day).catch(() => {});
    data.sync();
    navigate(`/allenamento/seduta/${id}`);
  };

  return (
    <Sheet open onClose={onClose} title="Allenamento già fatto">
      {open ? (
        <div className="stack">
          <p style={{ margin: 0 }}><strong>{open.session_name}</strong> del {formatDay(open.performed_on)} è ancora aperta: chiudila, poi registri quella che manca.</p>
          <Link to={`/allenamento/seduta/${open.id}`} className="btn lg block">Vai alla seduta aperta<ArrowRight size={18} strokeWidth={2} aria-hidden="true" /></Link>
        </div>
      ) : (
        <form className="stack day-sheet past-sheet" onSubmit={start}>
          <div className="past-group">
            <p className="day-sheet-q">Quando ti sei allenato?</p>
            <DayStrip days={days} today={today} selected={day} label="Scegli il giorno" onPick={d => { setDay(d.day); setPicked(null); }} />
          </div>
          <div className="past-group">
            <p className="day-sheet-q">Quale seduta?</p>
            <ul className="ios-group past-sessions" role="radiogroup" aria-label="Seduta fatta">
              {sessions.map(s => (
                <li key={s.id}>
                  <button type="button" role="radio" aria-checked={s.id === sessionId} className="ios-row" onClick={() => setPicked(s.id)}>
                    <span className="day-field-label">{s.name}{entryOf(day)?.kind === "training" && entryOf(day).session?.id === s.id && <small>Prevista quel giorno</small>}</span>
                    {s.id === sessionId && <Check size={18} strokeWidth={2.5} aria-hidden="true" className="rc-ok" />}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="past-group">
            <p className="day-sheet-q">A che ora?</p>
            <div className="gym-times">
              <label className="field"><span className="eyebrow">Inizio</span><input type="time" className="input num" required value={from} onChange={e => setFrom(e.target.value)} /></label>
              <label className="field"><span className="eyebrow">Fine</span><input type="time" className="input num" required value={to} onChange={e => setTo(e.target.value)} /></label>
              {last && <p className="muted hint">Proposti dall'ultima seduta: correggili se servono.</p>}
            </div>
          </div>
          {problem && <p className="error" role="alert" style={{ margin: 0 }}>{problem}</p>}
          <div className="sheet-cta">
            <button type="submit" className="btn lg block" disabled={!ready}>{session ? `Compila ${session.name}` : "Scegli la seduta"}<ArrowRight size={18} strokeWidth={2} aria-hidden="true" /></button>
            <small className="muted day-sheet-foot">Nel registro finisce {longDay(day)}.</small>
          </div>
        </form>
      )}
    </Sheet>
  );
}
