import { useState } from "react";
import { BookOpen, X } from "lucide-react";
import { BRISTOL_NONE, BRISTOL_TYPES, bristolList } from "../../lib/checkinFields.js";
import BristolIcon from "../../ui/BristolIcon.jsx";
import Sheet from "../../ui/Sheet.jsx";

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
          onClick={e => { if (!set) onChange(Number(e.target.value)); }}
          // Sul telefono il tocco sul punto di mezzo (dove sta già il cursore) non genera né change né click.
          onPointerUp={e => { if (!set && !readOnly) onChange(Number(e.currentTarget.value)); }} />
        <div className="scale-ends muted"><span>{field.min} · {field.lowLabel}</span><span>{field.max} · {field.highLabel}</span></div>
        {set && !readOnly && <button type="button" className="btn link scale-clear" onClick={() => onChange("")}>Togli la risposta</button>}
      </div>
    );
  }
  if (field.type === "bristol") return <BristolInput id={id} value={value} onChange={onChange} readOnly={readOnly} describedBy={describedBy} />;
  if (field.type === "choice") {
    return (
      <div className="chips" role="radiogroup" aria-labelledby={`${id}-label`}>
        {Object.entries(field.options).map(([k, label]) => (
          <button key={k} type="button" role="radio" className="chip" aria-checked={value === k} aria-pressed={value === k} disabled={readOnly}
            onClick={() => onChange(value === k ? "" : k)}>{label}</button>
        ))}
      </div>
    );
  }
  if (field.format === "duration") return <DurationInput id={id} value={value} onChange={onChange} readOnly={readOnly} invalid={invalid} describedBy={describedBy} />;
  if (field.type === "text") {
    return (
      <textarea id={id} className="input" rows={3} readOnly={readOnly} placeholder={field.placeholder} aria-invalid={invalid || undefined} aria-describedby={describedBy}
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
      <input id={id} className="input num" inputMode="decimal" autoComplete="off" readOnly={readOnly} placeholder="—"
        aria-invalid={invalid || undefined} aria-describedby={describedBy}
        value={typeof value === "number" ? String(value).replace(".", ",") : value ?? ""} onChange={e => onChange(e.target.value)} />
      {field.unit && <span className="muted unit">{field.unit}</span>}
      {fine && <button type="button" className="step-btn" aria-label={`Più ${String(field.step).replace(".", ",")} ${field.unit || ""}`}
        disabled={empty && STEP_START[field.key] === undefined} onClick={() => stepBy(1)}>+</button>}
    </div>
  );
}

// Ore e minuti in due campi; il valore salvato resta in ore decimali (7 h 30 min = 7,5).
function DurationInput({ id, value, onChange, readOnly, invalid, describedBy }) {
  const n = parseNumber(value);
  const has = n !== "" && !Number.isNaN(n);
  let h = has ? Math.floor(n) : ""; let m = has ? Math.round((n - Math.floor(n)) * 60) : "";
  if (m === 60) { h += 1; m = 0; }
  const emit = (hh, mm) => {
    if (hh === "" && mm === "") { onChange(""); return; }
    const total = (Number(hh) || 0) + (Number(mm) || 0) / 60;
    onChange(Math.round(total * 100) / 100);
  };
  const step = dir => { const base = has ? n : 7; emit(Math.max(0, Math.min(24, base + dir * 0.25)), ""); };
  const clean = t => t.replace(/[^0-9]/g, "").slice(0, 2);
  return (
    <div className="num-field stepper duration">
      {!readOnly && <button type="button" className="step-btn" aria-label="Meno 15 minuti" onClick={() => step(-1)}>−</button>}
      <input id={id} className="input num" inputMode="numeric" autoComplete="off" readOnly={readOnly} aria-label="Ore" placeholder="0"
        aria-invalid={invalid || undefined} aria-describedby={describedBy} value={h}
        onChange={e => emit(clean(e.target.value), m)} />
      <span className="muted unit">h</span>
      <input className="input num" inputMode="numeric" autoComplete="off" readOnly={readOnly} aria-label="Minuti" placeholder="00" value={m}
        onChange={e => { const t = clean(e.target.value); emit(h, t === "" ? "" : Math.min(59, Number(t))); }} />
      <span className="muted unit">min</span>
      {!readOnly && <button type="button" className="step-btn" aria-label="Più 15 minuti" onClick={() => step(1)}>+</button>}
    </div>
  );
}

// Bristol: ogni tocco aggiunge un'evacuazione; "Nessuna evacuazione" è una risposta, diversa dal non rispondere.
function BristolInput({ id, value, onChange, readOnly, describedBy }) {
  const [guide, setGuide] = useState(false);
  const list = bristolList(value);
  const none = value === BRISTOL_NONE;
  const add = n => onChange([...list, n]);
  const remove = i => { const next = list.filter((_, j) => j !== i); onChange(next.length ? next : ""); };
  return (
    <div className="bristol" aria-describedby={describedBy}>
      {list.length > 0 && (
        <ul className="bristol-episodes" aria-label="Evacuazioni segnate">
          {list.map((n, i) => (
            <li key={i}>
              <BristolIcon type={n} size={36} />
              <span><strong className="num">Tipo {n}</strong><small className="muted">{BRISTOL_TYPES[n]}</small></span>
              {!readOnly && <button type="button" className="icon-btn" aria-label={`Togli l'evacuazione ${i + 1}`} onClick={() => remove(i)}><X size={18} strokeWidth={1.5} /></button>}
            </li>
          ))}
        </ul>
      )}
      {!readOnly && (
        <>
          <span className="muted hint" id={`${id}-how`}>{list.length ? "Un'altra? Tocca il tipo." : "Tocca il tipo per ogni evacuazione di oggi."}</span>
          <div className="seg-scale bristol-pick" role="group" aria-labelledby={`${id}-label`}>
            {[1, 2, 3, 4, 5, 6, 7].map(n => (
              <button key={n} type="button" title={BRISTOL_TYPES[n]} aria-label={`Tipo ${n}: ${BRISTOL_TYPES[n]}`} onClick={() => add(n)}>
                <BristolIcon type={n} size={30} /><span className="num">{n}</span>
              </button>
            ))}
          </div>
          <div className="bristol-foot">
            <button type="button" className="chip" aria-pressed={none} onClick={() => onChange(none ? "" : BRISTOL_NONE)}>Nessuna evacuazione</button>
            <button type="button" className="btn link" onClick={() => setGuide(true)}><BookOpen size={16} strokeWidth={1.5} aria-hidden="true" />Guida ai tipi</button>
          </div>
        </>
      )}
      {readOnly && none && <span className="muted">Nessuna evacuazione</span>}
      <Sheet open={guide} onClose={() => setGuide(false)} title="Scala di Bristol">
        <p className="muted" style={{ marginTop: 0 }}>Scegli il disegno che somiglia di più. 3 e 4 sono i tipi ideali; 1-2 indicano stitichezza, 6-7 feci troppo molli.</p>
        <ul className="bristol-guide">
          {[1, 2, 3, 4, 5, 6, 7].map(n => (
            <li key={n}>
              <BristolIcon type={n} size={64} />
              <span><strong className="num">Tipo {n}</strong><small className="muted">{BRISTOL_TYPES[n]}</small></span>
            </li>
          ))}
        </ul>
      </Sheet>
    </div>
  );
}
