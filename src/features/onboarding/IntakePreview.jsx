import { useEffect, useState } from "react";
import Sheet from "../../ui/Sheet.jsx";
import { shownQuestions } from "../../lib/intake.js";
import IntakeField from "./IntakeField.jsx";

// Il questionario come lo vede l'atleta: si può provare a rispondere (le domande legate compaiono), non si salva niente.
export default function IntakePreview({ open, onClose, form }) {
  const [answers, setAnswers] = useState({});
  useEffect(() => { if (open) setAnswers({}); }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title="Come lo vede l'atleta" wide>
      <div className="iq-preview">
        <p className="ios-foot">Prova a rispondere: qui non si salva niente. L'atleta vede una sezione per volta.</p>
        {form.sections.map((s, i) => (
          <section key={i} className="intake-card">
            <h3 className="eyebrow-title">{s.title || `Sezione ${i + 1}`}</h3>
            {s.intro && <p className="intake-intro">{s.intro}</p>}
            {shownQuestions(s.questions.filter(q => q.label.trim()), answers).map(q => <IntakeField key={q.key} question={q} value={answers[q.key]} onChange={v => setAnswers(a => ({ ...a, [q.key]: v }))} />)}
          </section>
        ))}
      </div>
    </Sheet>
  );
}
