import { BRISTOL_TYPES } from "../../lib/checkinFields.js";

// Converte "72,4" in 72.4. Restituisce "" per un campo vuoto (diverso da zero).
export const parseNumber = text => {
  const t = String(text ?? "").trim().replace(/\s/g, "").replace(",", ".");
  if (t === "") return "";
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

// Da dove partono i pulsanti − e + quando il campo è vuoto (il peso no: va scritto la prima volta).
const STEP_START = { sleep_hours: 7 };

// Un campo di check-in, con controlli grandi per il telefono.
export default function FieldInput({ field, value, onChange, id, invalid, describedBy, readOnly }) {
  if (field.type === "scale") {
    // Cursore come nel design system: una riga sola, valore grande, estremi spiegati sotto.
    const set = value !== "" && value !== undefined && value !== null;
    const mid = Math.round((field.min + field.max) / 2);
    const pct = set ? ((value - field.min) / (field.max - field.min)) * 100 : 50;
    return (
      <div className={`scale${set ? "" : " unset"}${invalid ? " invalid" : ""}`}>
        <div className="scale-value num" aria-hidden="true">
          {set ? <><strong>{value}</strong> / {field.max}</> : <span className="muted">Trascina o tocca la linea</span>}
        </div>
        <input id={id} type="range" className="scale-range" min={field.min} max={field.max} step={1}
          value={set ? value : mid} disabled={readOnly} style={{ "--pct": `${pct}%` }}
          aria-labelledby={`${id}-label`} aria-describedby={describedBy} aria-invalid={invalid || undefined}
          aria-valuetext={set ? `${value} su ${field.max}` : "non indicato"}
          onChange={e => onChange(Number(e.target.value))}
          onClick={e => { if (!set) onChange(Number(e.target.value)); }} />
        <div className="scale-ends muted"><span>{field.min} · {field.lowLabel}</span><span>{field.max} · {field.highLabel}</span></div>
        {set && !readOnly && <button type="button" className="btn link scale-clear" onClick={() => onChange("")}>Togli la risposta</button>}
      </div>
    );
  }
  if (field.type === "bristol") {
    const options = [];
    for (let n = field.min; n <= field.max; n += 1) options.push(n);
    return (
      <div role="radiogroup" aria-labelledby={`${id}-label`} aria-describedby={describedBy} aria-invalid={invalid || undefined}>
        <div className="seg-scale" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
          {options.map(n => (
            <button key={n} type="button" role="radio" aria-checked={value === n} disabled={readOnly}
              title={BRISTOL_TYPES[n]} onClick={() => onChange(value === n ? "" : n)}>
              {n}
            </button>
          ))}
        </div>
        {value !== "" && value !== undefined && value !== null && (
          <div className="muted" style={{ fontSize: "0.9rem", marginTop: 4 }}>Tipo {value}: {BRISTOL_TYPES[value]}</div>
        )}
      </div>
    );
  }
  if (field.type === "text") {
    return (
      <textarea id={id} className="input" rows={3} readOnly={readOnly} aria-invalid={invalid || undefined} aria-describedby={describedBy}
        style={{ width: "100%", padding: "0.75rem", resize: "vertical" }}
        value={value ?? ""} onChange={e => onChange(e.target.value)} />
    );
  }
  // Misure fini (peso, ore di sonno): pulsanti − e + per correggere senza tastiera.
  const fine = field.step && field.step < 1 && !readOnly;
  const current = parseNumber(value);
  const stepBy = dir => {
    const base = current === "" || Number.isNaN(current) ? STEP_START[field.key] : current;
    if (base === undefined) return;
    const n = Math.min(field.max ?? Infinity, Math.max(field.min ?? -Infinity, Math.round((base + dir * field.step) * 100) / 100));
    onChange(String(n).replace(".", ","));
  };
  const empty = current === "" || Number.isNaN(current);
  return (
    <div className={`num-field${fine ? " stepper" : ""}`}>
      {fine && <button type="button" className="step-btn" aria-label={`Meno ${String(field.step).replace(".", ",")} ${field.unit || ""}`}
        disabled={empty && STEP_START[field.key] === undefined} onClick={() => stepBy(-1)}>−</button>}
      <input id={id} className="input num" inputMode="decimal" autoComplete="off" readOnly={readOnly}
        aria-invalid={invalid || undefined} aria-describedby={describedBy}
        value={typeof value === "number" ? String(value).replace(".", ",") : value ?? ""} onChange={e => onChange(e.target.value)} />
      {fine && <button type="button" className="step-btn" aria-label={`Più ${String(field.step).replace(".", ",")} ${field.unit || ""}`}
        disabled={empty && STEP_START[field.key] === undefined} onClick={() => stepBy(1)}>+</button>}
      {field.unit && <span className="muted unit">{field.unit}</span>}
    </div>
  );
}
