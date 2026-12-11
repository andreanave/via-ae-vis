import { useState } from "react";
import { answerText, answeredCount, dietNotesFrom, shownQuestions } from "../../lib/intake.js";
import { saveDietNotes } from "../nutrition/nutritionApi.js";
import { reopenIntake } from "./setupApi.js";

const when = iso => (iso ? new Date(iso).toLocaleString("it-IT", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : "");

// Le risposte della scheda anamnestica, per il coach. Intolleranze e allergie si riportano nell'alimentazione con un tocco.
export default function IntakeAnswers({ intake, athleteId, actorId, canNutrition, readOnly, onChanged }) {
  const [diet, setDiet] = useState("idle");
  const [reopening, setReopening] = useState(false);
  const notes = dietNotesFrom(intake.form, intake.answers);
  const { answered, total } = answeredCount(intake.form, intake.answers);
  const done = intake.status === "done";

  const applyDiet = async () => {
    setDiet("saving");
    try { await saveDietNotes({ athleteId, actorId, ...notes }); setDiet("saved"); } catch { setDiet("error"); }
  };
  const reopen = async () => {
    setReopening(true);
    try { await reopenIntake(intake.id); onChanged?.(); } finally { setReopening(false); }
  };

  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <p className="muted hint" style={{ margin: 0 }}>
        {done ? `Mandata il ${when(intake.submitted_at)}.` : `Non ancora mandata: l'atleta sta compilando (${answered} risposte su ${total}).`}
      </p>
      {intake.form.sections.map((s, i) => (
        <section key={i} aria-label={s.title}>
          <h3 className="ios-header">{s.title}</h3>
          <dl className="ios-group intake-answers">
            {shownQuestions(s.questions, intake.answers).map(qn => {
              const text = answerText(qn, intake.answers[qn.key]);
              return (
                <div key={qn.key} className="ios-row stacked">
                  <dt className="muted">{qn.label}</dt>
                  <dd>{text || <span className="muted">—</span>}</dd>
                </div>
              );
            })}
          </dl>
        </section>
      ))}
      {!readOnly && (
        <div className="actions">
          {done && notes && canNutrition && (
            <button type="button" className="btn" disabled={diet === "saving" || diet === "saved"} onClick={applyDiet}>
              {diet === "saved" ? "Riportate nelle intolleranze" : diet === "saving" ? "Attendi…" : "Riporta intolleranze e allergie nell'alimentazione"}
            </button>
          )}
          {done && <button type="button" className="btn ghost" disabled={reopening} onClick={reopen}>Riapri per farla correggere</button>}
        </div>
      )}
      {diet === "error" && <p className="error" role="alert">Non riesco a salvare le intolleranze. Riprova.</p>}
    </div>
  );
}
