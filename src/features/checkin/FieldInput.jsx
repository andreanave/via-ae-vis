import { useState } from "react";
import { BookOpen, Check, X } from "lucide-react";
import { BRISTOL_NONE, BRISTOL_TYPES, bristolList, formatClock, parseClock } from "../../lib/checkinFields.js";
import BristolIcon from "../../ui/BristolIcon.jsx";
import Sheet from "../../ui/Sheet.jsx";

// Converte "72,4" in 72.4. Restituisce "" per un campo vuoto (diverso da zero).
export const parseNumber = text => {
  const t = String(text ?? "").trim().replace(/\s/g, "").replace(",", ".");
  if (t === "") return "";
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

// Da dove partono i pulsanti − e + quando il campo è vuoto e non c'è un valore dei giorni scorsi.
const STEP_START = { sleep_hours: 7 };
const show = n => String(n).replace(".", ",");

// Un campo di check-in, con controlli grandi per il telefono.
// suggest: ultimo valore registrato (numeri); si vede in grigio e i pulsanti − e + partono da lì.
export default function FieldInput({ field, value, onChange, id, invalid, describedBy, readOnly, suggest = null }) {
  if (field.type === "scale") {
    // Un tasto per voto (24/12): prima era un cursore, difficile da centrare col pollice e senza numeri in vista.
    const set = value !== "" && value !== undefined && value !== null;
    const marks = Array.from({ length: field.max - field.min + 1 }, (_, i) => field.min + i);
    const whole = set && Number.isInteger(Number(value));
    return (
      <div className={`scale-pick${invalid ? " invalid" : ""}`}>
        {set && !whole && <p className="scale-avg num"><strong>{show(Math.round(value * 10) / 10)}</strong> / {field.max}</p>}
        <div id={id} tabIndex={-1} className="scale-keys" style={{ "--cols": marks.length > 5 ? marks.length / 2 : marks.length }} role="radiogroup"
          aria-labelledby={`${id}-label`} aria-describedby={describedBy} aria-invalid={invalid || undefined}>
          {marks.map(n => {
            const on = whole && Number(value) === n;
            return (
              <button key={n} type="button" role="radio" className="num" aria-checked={on} disabled={readOnly}
                aria-label={`${n} su ${field.max}${n === field.min ? `, ${field.lowLabel}` : n === field.max ? `, ${field.highLabel}` : ""}`}
                onClick={() => onChange(on ? "" : n)}>{n}</button>
            );
          })}
        </div>
        <div className="scale-ends muted" aria-hidden="true"><span>{field.min} · {field.lowLabel}</span><span>{field.max} · {field.highLabel}</span></div>
      </div>
    );
  }
  if (field.type === "bristol") return <BristolInput id={id} value={value} onChange={onChange} readOnly={readOnly} describedBy={describedBy} />;
  if (field.type === "choice") {
    // Le risposte tolte dal coach si vedono solo se sono quella scelta.
    const keys = Object.keys(field.options).filter(k => !field.offered || field.offered.includes(k) || k === value);
    const short = keys.length <= 3 && keys.every(k => field.options[k].length <= 14);
    return (
      <div id={id} tabIndex={-1} className={`choice-pick${short ? " short" : ""}`} role="radiogroup" aria-labelledby={`${id}-label`} aria-invalid={invalid || undefined}>
        {keys.map(k => (
          <button key={k} type="button" role="radio" aria-checked={value === k} disabled={readOnly} onClick={() => onChange(value === k ? "" : k)}>
            <span>{field.options[k]}</span>{value === k && !short && <Check size={18} strokeWidth={2.4} aria-hidden="true" />}
          </button>
        ))}
        {keys.length === 0 && <p className="muted hint">Nessuna risposta tra cui scegliere.</p>}
      </div>
    );
  }
  if (field.format === "clock") {
    const n = parseNumber(value);
    return (
      <div className="num-field clock">
        <input id={id} type="time" className="input num" readOnly={readOnly} aria-invalid={invalid || undefined} aria-describedby={describedBy} aria-labelledby={`${id}-label`}
          value={n === "" || Number.isNaN(n) ? "" : formatClock(n)} onChange={e => onChange(parseClock(e.target.value))} />
      </div>
    );
  }
  if (field.format === "duration") return <DurationInput suggest={suggest ?? STEP_START[field.key] ?? null} id={id} value={value} onChange={onChange} readOnly={readOnly} invalid={invalid} describedBy={describedBy} />;
  if (field.type === "text") {
    return (
      <textarea id={id} className="input" rows={3} readOnly={readOnly} placeholder={field.placeholder} autoComplete="off" autoCapitalize="sentences" spellCheck="true" aria-invalid={invalid || undefined} aria-describedby={describedBy}
        style={{ width: "100%", padding: "0.75rem", resize: "vertical" }}
        value={value ?? ""} onChange={e => onChange(e.target.value)} />
    );
  }
  // Pulsanti − e + per correggere senza tastiera: misure fini (peso) e numeri creati dal coach.
  const bump = field.bump || field.step;
  const whole = !(field.step < 1);
  const buttons = !readOnly && (field.step < 1 || field.custom);
  const current = parseNumber(value);
  const empty = current === "" || Number.isNaN(current);
  const start = suggest ?? STEP_START[field.key] ?? (field.custom ? 0 : null);
  const stepBy = dir => {
    if (empty && start === null) return;
    // Primo tocco su un campo vuoto: conferma l'ultimo valore, se c'è, poi si aggiusta.
    const n = empty && suggest !== null ? suggest : Math.round(((empty ? start : current) + dir * bump) * 100) / 100;
    onChange(show(Math.min(field.max ?? Infinity, Math.max(field.min ?? -Infinity, n))));
  };
  // Numeri interi (passi): solo cifre, così «7.500» non diventa 7,5.
  const typed = t => onChange(whole ? t.replace(/\D/g, "") : t.replace(/[^\d.,]/g, ""));
  const step = (dir, sign, name) => (
    <button type="button" className="step-btn" aria-label={empty && suggest !== null ? `Parti da ${show(suggest)} ${field.unit || ""}` : `${name} ${show(bump)} ${field.unit || ""}`}
      disabled={empty && start === null} onClick={() => stepBy(dir)}>{sign}</button>
  );
  return (
    <div className={`num-field${buttons ? " stepper" : ""}`}>
      {buttons && step(-1, "−", "Meno")}
      <span className="num-value">
        <input id={id} className="input num" inputMode={whole ? "numeric" : "decimal"} enterKeyHint="done" autoComplete="off" readOnly={readOnly}
          placeholder={suggest !== null ? (whole ? Number(suggest).toLocaleString("it-IT", { useGrouping: false }) : show(suggest)) : "0"}
          aria-invalid={invalid || undefined} aria-describedby={describedBy} aria-labelledby={`${id}-label`}
          size={Math.max(3, String(value ?? "").length, suggest !== null ? show(suggest).length : 1)}
          value={typeof value === "number" ? show(value) : value ?? ""} onChange={e => typed(e.target.value)} />
        {field.unit && <span className="muted unit">{field.unit}</span>}
      </span>
      {buttons && step(1, "+", "Più")}
    </div>
  );
}

// Ore e minuti in due campi; il valore salvato resta in ore decimali (7 h 30 min = 7,5).
function DurationInput({ id, value, onChange, readOnly, invalid, describedBy, suggest }) {
  const n = parseNumber(value);
  const has = n !== "" && !Number.isNaN(n);
  let h = has ? Math.floor(n) : ""; let m = has ? Math.round((n - Math.floor(n)) * 60) : "";
  if (m === 60) { h += 1; m = 0; }
  const emit = (hh, mm) => {
    if (hh === "" && mm === "") { onChange(""); return; }
    const total = (Number(hh) || 0) + (Number(mm) || 0) / 60;
    onChange(Math.round(total * 100) / 100);
  };
  const step = dir => { if (!has && suggest !== null) { emit(suggest, ""); return; } emit(Math.max(0, Math.min(24, (has ? n : 0) + dir * 0.25)), ""); };
  const ghost = suggest === null ? ["0", "00"] : [String(Math.floor(suggest)), String(Math.round((suggest % 1) * 60)).padStart(2, "0")];
  const clean = t => t.replace(/[^0-9]/g, "").slice(0, 2);
  return (
    <div className="num-field stepper duration">
      {!readOnly && <button type="button" className="step-btn" aria-label="Meno 15 minuti" onClick={() => step(-1)}>−</button>}
      <span className="num-value">
      <input id={id} className="input num" inputMode="numeric" autoComplete="off" readOnly={readOnly} aria-label="Ore" placeholder={ghost[0]}
        aria-invalid={invalid || undefined} aria-describedby={describedBy} value={h}
        onChange={e => emit(clean(e.target.value), m)} />
      <span className="muted unit">h</span>
      <input className="input num" inputMode="numeric" autoComplete="off" readOnly={readOnly} aria-label="Minuti" placeholder={ghost[1]} value={m}
        onChange={e => { const t = clean(e.target.value); emit(h, t === "" ? "" : Math.min(59, Number(t))); }} />
      <span className="muted unit">min</span>
      </span>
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
