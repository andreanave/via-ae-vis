import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import Band from "../../ui/Band.jsx";
import { useActor } from "../../lib/assist.jsx";
import { supabase } from "../../lib/supabase.js";
import { postToCoach } from "../../lib/coachPost.js";
import { todayIso } from "../../lib/format.js";
import { upcomingDays } from "../../lib/trainingRotation.js";
import { WEEK_ORDER, weekdaysLabel } from "../../lib/dayMove.js";
import { useTrainingData } from "./useTrainingData.js";
import DayStrip from "./DayStrip.jsx";
import { isAlone, ownsModule } from "../../lib/soloState.js";

const NAMES = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];

// I miei giorni di allenamento (Nave 11/12): se il coach ha messo i giorni sbagliati, l'atleta li corregge
// sui giorni della settimana. Cambia solo i giorni della scheda attiva; il coach lo sa da un post nella chat.
// I singoli spostamenti si fanno dalla striscia "Prossimi giorni".
export default function TrainingDays() {
  const actor = useActor();
  const data = useTrainingData(actor.id);
  const program = data.program;
  const [pick, setPick] = useState(null);
  const [state, setState] = useState("idle");
  useEffect(() => { if (program && pick === null) setPick(program.training_weekdays || []); }, [program, pick]);
  const today = todayIso();
  const current = program?.training_weekdays || [];
  const chosen = pick || current;
  const same = chosen.length === current.length && chosen.every(d => current.includes(d));
  const sessions = program?.sessions || [];
  // Anteprima con i giorni nuovi, senza gli spostamenti a mano.
  const preview = program ? upcomingDays({ from: today, days: 7, program: { ...program, training_weekdays: chosen }, sessions, logs: data.workouts || [], overrides: [] }) : [];
  const toggle = d => { setState("idle"); setPick(chosen.includes(d) ? chosen.filter(x => x !== d) : [...chosen, d]); };

  const save = async e => {
    e.preventDefault();
    if (same || !chosen.length) return;
    setState("saving");
    const { error } = await supabase.rpc("set_my_training_weekdays", { program: program.id, days: chosen });
    if (error) { setState("error"); return; }
    await postToCoach(actor.id, `Ho corretto i miei giorni di allenamento: ${weekdaysLabel(chosen)} (prima: ${weekdaysLabel(current)}).`,
      { type: "training_weekdays", days: chosen }, { module: "training" }).catch(() => {});
    setState("saved");
    data.reload();
  };

  return (
    <section className="hf-page training-days">
      <Band back={{ to: "/allenamento", label: "Allenamento" }} eyebrow="Allenamento" title="I miei giorni" />
      <div className="hf-cards">
        {!program ? (
          <div className="hf-card"><p style={{ margin: 0 }}>{data.loading ? "Caricamento…" : ownsModule("training") ? "Non hai ancora una scheda attiva." : "Il tuo coach non ha ancora attivato una scheda."}</p></div>
        ) : (
          <form className="stack" onSubmit={save}>
            <p className="muted hint" style={{ margin: 0 }}>In quali giorni della settimana ti alleni? {isAlone() ? "Le" : "Se il coach li ha segnati diversi, correggili qui: le"} sedute di {program.name} seguono il loro ordine sui giorni che scegli.</p>
            <div className="ios-group" role="group" aria-label="Giorni di allenamento">
              {WEEK_ORDER.map(d => {
                const on = chosen.includes(d);
                return (
                  <button key={d} type="button" className="ios-row" aria-pressed={on} disabled={actor.assisting} onClick={() => toggle(d)}>
                    <span className={`ios-tick${on ? " on" : ""}`} aria-hidden="true">{on && <Check size={14} strokeWidth={3} />}</span>
                    <span className="ios-label"><strong>{NAMES[d]}</strong><small>{on ? "Allenamento" : "Riposo"}</small></span>
                  </button>
                );
              })}
            </div>
            <p className="muted hint" style={{ margin: 0 }}>
              {chosen.length} {chosen.length === 1 ? "giorno" : "giorni"} a settimana · la scheda ha {sessions.length} {sessions.length === 1 ? "seduta" : "sedute"}
              {sessions.length > chosen.length && chosen.length ? ": quelle che non entrano passano alla settimana dopo." : "."}
            </p>
            {preview.length > 0 && (<>
              <p className="day-sheet-q">Così diventano i prossimi giorni</p>
              <DayStrip days={preview} today={today} label="Anteprima dei prossimi giorni" />
            </>)}
            {state === "error" && <p className="error" role="alert" style={{ margin: 0 }}>Non sono riuscito a salvare: controlla la connessione e riprova.</p>}
            {state === "saved" && <p className="muted" role="status" style={{ margin: 0 }}>Giorni salvati.{isAlone() ? "" : " Il coach lo vede nella chat."}</p>}
            {!actor.assisting && (
              <div className="sticky-actions">
                <button type="submit" className="btn lg block" disabled={same || !chosen.length || state === "saving"}>
                  {state === "saving" ? "Salvo…" : !chosen.length ? "Scegli almeno un giorno" : "Salva i giorni"}</button>
              </div>
            )}
            <p className="muted hint" style={{ margin: 0 }}>Per spostare una sola seduta tocca il giorno nella striscia di Allenamento. Gli spostamenti già fatti restano.</p>
          </form>
        )}
      </div>
    </section>
  );
}
