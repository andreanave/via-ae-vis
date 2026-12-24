import { cleanCode } from "../../lib/mfa.js";

// Le sei cifre dell'app dei codici: tastiera numerica e proposta automatica del telefono.
export default function CodeField({ id, label = "Codice a 6 cifre", value, onChange, hint, autoFocus }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} className="input num" inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus={autoFocus}
        aria-describedby={hint ? `${id}-hint` : undefined} value={value} onChange={e => onChange(cleanCode(e.target.value))} />
      {hint && <span id={`${id}-hint`} className="muted hint">{hint}</span>}
    </div>
  );
}
