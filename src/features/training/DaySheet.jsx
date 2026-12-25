import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarClock, Check, Dumbbell, RotateCcw, SkipForward } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import DayStrip from "./DayStrip.jsx";
import { upcomingDays } from "../../lib/trainingRotation.js";
import { dayLabel, moveRows, skippedLog, skipRows, trainHereRows, withRows } from "../../lib/dayMove.js";
import { clearDay, clearShift, saveOverrides } from "../../lib/dayOverrides.js";
import { postToCoach } from "../../lib/coachPost.js";
import { newId } from "../../lib/trainingOutbox.js";
import { deleteWorkout } from "./trainingApi.js";
import { isAlone } from "../../lib/soloState.js";

const longDay = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

// Pannello di un giorno della striscia "Prossimi giorni" (Nave 11/12): spostare la seduta su un giorno di riposo,
// allenarsi in un giorno di riposo, oppure segnare la seduta come saltata (anomalia) con una nota per il coach
// e far scalare le sedute dopo. Le sedute seguono l'ordine della scheda: l'anteprima mostra la settimana com'è dopo.
export default function DaySheet({ entry, onClose, initialMode = null, athleteId, today, days, program, sessions, logs, overrides, outbox, sync }) {
  const isTraining = entry.kind === "training";
  const isRest = entry.kind === "rest";
  const [mode, setMode] = useState(isTraining ? (initialMode || "move") : "train");
  const [target, setTarget] = useState(null);
  const [slide, setSlide] = useState("drop");
  const [note, setNote] = useState("");
  const [state, setState] = useState("idle");
  // Nota facoltativa chiusa di base (Nave 12/12: "graficamente molto complesso"): si apre solo se serve.
  const [noteOpen, setNoteOpen] = useState(false);
  const day = entry.day;
  const row = overrides.find(o => o.day === day);
  const skippedOne = logs.find(l => l.performed_on === day && l.status === "skipped");

  // Righe da salvare per la scelta fatta, e come diventa la settimana.
  const rows = mode === "move" ? (target ? moveRows({ athleteId, from: day, to: target }) : null)
    : mode === "train" ? (target ? trainHereRows({ athleteId, day, from: target === "extra" ? null : target }) : null)
    : mode === "skip" ? skipRows({ athleteId, day, mode: slide, weekdays: program.training_weekdays, overrides }) : null;
  const skipLog = mode === "skip" ? skippedLog({ id: "anteprima", athleteId, programId: program.id, day, session: entry.session, note }) : null;
  const preview = rows ? upcomingDays({ from: today, days: days.length, program, sessions, logs: skipLog ? [...logs, skipLog] : logs, overrides: withRows(overrides, rows) }) : null;
  const changed = preview ? preview.filter((p, i) => p.kind !== days[i]?.kind || p.session?.id !== days[i]?.session?.id).map(p => p.day) : [];
  const needsNote = mode === "skip";
  const canSave = rows && (!needsNote || note.trim()) && state !== "saving";

  const tell = (text, context) => postToCoach(athleteId, note.trim() ? `${text}\nNota: ${note.trim()}` : text, context, { module: "training" }).catch(() => {});
  const run = async fn => {
    setState("saving");
    try { await fn(); setState("idle"); onClose(); } catch { setState("error"); }
  };
  const save = e => {
    e.preventDefault();
    if (!canSave) return;
    run(async () => {
      await saveOverrides(rows);
      const name = entry.session?.name || "la seduta";
      if (mode === "move") await tell(`Ho spostato ${name} da ${dayLabel(day)} a ${dayLabel(target)}.`, { type: "training_move", day, to: target });
      else if (mode === "train") await tell(target === "extra" ? `Mi alleno anche ${dayLabel(day)}: seduta in più.` : `Mi alleno ${dayLabel(day)} invece di ${dayLabel(target)}.`, { type: "training_move", day, from: target });
      else {
        outbox.putWorkout(skippedLog({ id: newId(), athleteId, programId: program.id, day, session: entry.session, note }));
        await sync().catch(() => {});
        await tell(`Ho saltato ${name} di ${dayLabel(day)}. ${slide === "shift" ? "La settimana slitta di un giorno." : slide === "drop" ? "Non la recupero: la settimana resta com'è." : "La recupero: le sedute scalano sui prossimi giorni di allenamento."}`, { type: "training_skip", day });
      }
    });
  };
  const undoSkip = () => run(async () => {
    if (skippedOne) await deleteWorkout(skippedOne);
    if (row?.source === "shift") await clearShift(athleteId, day); else if (row) await clearDay(athleteId, day);
    await sync().catch(() => {});
  });
  const backToPlan = () => run(() => clearDay(athleteId, day));

  const pickable = mode === "move" ? d => d.day !== day && d.kind === "rest" : d => d.day !== day && d.kind === "training";
  const title = `${cap(longDay(day))}`;

  return (
    <Sheet open onClose={onClose} title={title}>
      <form className="stack day-sheet" onSubmit={save}>
        <p className="day-sheet-what">
          {entry.kind === "training" ? <><Dumbbell size={16} strokeWidth={1.75} aria-hidden="true" /><strong>{entry.session?.name}</strong></>
            : entry.kind === "done" ? <><Check size={16} strokeWidth={2.5} aria-hidden="true" /><strong>{entry.session?.name || "Seduta"} fatta</strong></>
            : entry.kind === "skipped" ? <><SkipForward size={16} strokeWidth={1.75} aria-hidden="true" /><strong>{skippedOne?.session_name || "Seduta"} saltata</strong></>
            : <strong>Riposo</strong>}
          {row?.source === "manual" && <small> · cambiato da te</small>}
          {row?.source === "shift" && <small> · settimana spostata</small>}
        </p>

        {entry.kind === "done" && (
          <Link to={`/allenamento/registro/${logs.find(l => l.performed_on === day && l.status === "done")?.id}`} className="btn secondary lg block">Rivedi la seduta<ArrowRight size={18} strokeWidth={2} aria-hidden="true" /></Link>
        )}

        {entry.kind === "skipped" && (<>
          {skippedOne?.notes && <p className="day-sheet-note">{skippedOne.notes}</p>}
          <button type="button" className="btn secondary lg block" disabled={state === "saving"} onClick={undoSkip}>
            <RotateCcw size={18} strokeWidth={2} aria-hidden="true" />Annulla il salto</button>
          <p className="muted hint" style={{ margin: 0 }}>Il giorno torna di allenamento e la seduta esce dal registro.</p>
        </>)}

        {isTraining && (
          <div className="seg day-sheet-seg" role="radiogroup" aria-label="Cosa vuoi fare">
            {[["move", "Sposta"], ["skip", "Saltata"]].map(([k, l]) => (
              <button key={k} type="button" role="radio" className="seg-btn" aria-checked={mode === k} aria-selected={mode === k}
                onClick={() => { setMode(k); setTarget(null); }}>{l}</button>
            ))}
          </div>
        )}

        {(mode === "move" && isTraining) || (mode === "train" && isRest) ? (<>
          <p className="day-sheet-q">{mode === "move" ? `Su quale giorno la sposti?` : "Al posto di quale giorno ti alleni?"}</p>
          {/* Una striscia sola: scegli il giorno e vedi subito come diventa la settimana (i giorni che cambiano hanno il bordo). */}
          <DayStrip days={preview || days} today={today} selected={target === "extra" ? null : target} mark={changed} label="Scegli il giorno"
            disabled={d => !pickable(days.find(x => x.day === d.day) || d)} onPick={d => setTarget(d.day)} />
          {mode === "train" && (
            <div className="chips"><button type="button" className="chip" aria-pressed={target === "extra"} onClick={() => setTarget("extra")}>Seduta in più</button></div>
          )}
          {mode === "move" && !days.some(pickable) && <p className="muted hint" style={{ margin: 0 }}>Nei prossimi giorni non c'è un riposo libero: puoi segnarla come saltata.</p>}
        </>) : null}

        {mode === "skip" && isTraining && (<>
          <div className="seg day-sheet-seg day-sheet-slide" role="radiogroup" aria-label="Le sedute dopo">
            {[["drop", "Non recupero"], ["slide", "Recupero"], ["shift", "Slitta tutto"]].map(([k, l]) => (
              <button key={k} type="button" role="radio" className="seg-btn" aria-checked={slide === k} aria-selected={slide === k} onClick={() => setSlide(k)}>{l}</button>
            ))}
          </div>
          <p className="muted hint day-sheet-sub">{slide === "drop" ? "Il giorno diventa riposo e la settimana resta com'è: gli altri giorni fanno la loro seduta."
            : slide === "slide" ? `${entry.session?.name || "La seduta"} passa al prossimo giorno di allenamento: i giorni restano quelli, le sedute scalano.`
            : "Ogni giorno fa quello che avrebbe fatto il giorno prima."}</p>
          {preview && <DayStrip days={preview} today={today} mark={changed} label="Anteprima della settimana" />}
        </>)}

        {(isTraining || isRest) && (<>
          {needsNote || noteOpen || note ? (
            <label className="field day-sheet-note-field">
              <span>{needsNote ? "Cosa è successo" : isAlone() ? "Nota" : "Nota per il coach"}{!needsNote && <small className="muted"> · facoltativa</small>}</span>
              <textarea rows={2} required={needsNote} value={note} autoFocus={noteOpen && !needsNote} onChange={e => setNote(e.target.value)}
                placeholder={needsNote ? "Es. febbre, palestra chiusa, turno di lavoro" : "Es. sabato lavoro"} />
            </label>
          ) : (
            <button type="button" className="btn link sm day-sheet-addnote" onClick={() => setNoteOpen(true)}>{isAlone() ? "+ Nota" : "+ Nota per il coach"}</button>
          )}
          {state === "error" && <p className="error" role="alert" style={{ margin: 0 }}>Non sono riuscito a salvare: controlla la connessione e riprova.</p>}
          <div className="sheet-cta">
            <button type="submit" className="btn lg block" disabled={!canSave}>
              {state === "saving" ? "Salvo…" : mode === "skip" ? "Segna come saltata" : mode === "move" ? (target ? `Sposta a ${dayLabel(target)}` : "Scegli il giorno")
                : target === "extra" ? "Aggiungi la seduta" : target ? `Mi alleno ${day === today ? "oggi" : dayLabel(day)}` : "Scegli il giorno"}
            </button>
            <small className="muted day-sheet-foot">{isAlone() ? (mode === "skip" ? "Resta nel registro come saltata, con la nota." : "Puoi sempre tornare indietro.") : mode === "skip" ? "Resta nel registro come saltata e la nota arriva al coach." : "Il coach lo vede in chat. Puoi sempre tornare indietro."}</small>
          </div>
        </>)}

        {row?.source === "manual" && entry.kind !== "skipped" && (
          <button type="button" className="btn ghost block" disabled={state === "saving"} onClick={backToPlan}>Torna come da scheda</button>
        )}
      </form>
    </Sheet>
  );
}
