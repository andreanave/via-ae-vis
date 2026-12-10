import { useId } from "react";
import "../../styles/orari-prep-1012.css";

// Domande con i giorni della settimana: una riga di 7 tasti con le sigle, mai a capo (Nave 10/12).
const WEEK = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"];

// Una domanda della scheda anamnestica, con il campo adatto al suo tipo.
export default function IntakeField({ question: q, value, onChange, readOnly = false }) {
  const id = useId();
  const label = <>{q.label}{q.required && <span className="intake-req" aria-hidden="true"> *</span>}</>;
  const hint = q.hint ? <p className="hint intake-hint">{q.hint}</p> : null;

  if (q.type === "choice" || q.type === "multi" || q.type === "yesno" || q.type === "scale") {
    const options = q.type === "yesno" ? [["yes", "Sì"], ["no", "No"]]
      : q.type === "scale" ? [1, 2, 3, 4, 5].map(n => [n, String(n)])
      : (q.options || []).map(o => [o, o]);
    const multi = q.type === "multi";
    const week = options.length === 7 && options.every(([v]) => WEEK.includes(v));
    const current = multi ? (Array.isArray(value) ? value : []) : value;
    const pick = v => {
      if (readOnly) return;
      if (multi) onChange(current.includes(v) ? current.filter(x => x !== v) : [...current, v]);
      else onChange(current === v ? null : v);
    };
    return (
      <fieldset className="intake-field">
        <legend>{label}</legend>
        {hint}
        {q.type === "scale" && <p className="hint intake-scale-hint">1 = per niente · 5 = moltissimo</p>}
        <div className={`intake-chips${q.type === "scale" ? " scale" : ""}${week ? " week" : ""}`} role={multi ? "group" : "radiogroup"} aria-label={q.label}>
          {options.map(([v, text]) => {
            const on = multi ? current.includes(v) : current === v;
            return (
              <button key={String(v)} type="button" className="intake-chip" disabled={readOnly}
                role={multi ? "checkbox" : "radio"} aria-checked={on} aria-label={week ? text : undefined} onClick={() => pick(v)}>{week ? text.slice(0, 3) : text}</button>
            );
          })}
        </div>
      </fieldset>
    );
  }

  return (
    <div className="intake-field">
      <label htmlFor={id}>{label}</label>
      {hint}
      {q.type === "long" ? (
        <textarea id={id} className="input" rows={3} value={value || ""} readOnly={readOnly} maxLength={2000}
          onChange={e => onChange(e.target.value)} />
      ) : (
        <div className="intake-input">
          <input id={id} className={`input${q.type === "number" || q.type === "time" ? " num" : ""}`} value={value ?? ""} readOnly={readOnly}
            type={q.type === "date" ? "date" : q.type === "time" ? "time" : "text"} inputMode={q.type === "number" ? "decimal" : undefined} maxLength={300}
            onChange={e => onChange(e.target.value)} />
          {q.unit && <span className="intake-unit">{q.unit}</span>}
        </div>
      )}
    </div>
  );
}
