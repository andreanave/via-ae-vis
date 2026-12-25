import { useId } from "react";

// Righe delle impostazioni, uguali in tutta la pagina «Il mio metodo».
export function SwitchRow({ label, hint, checked, onChange, disabled }) {
  const id = useId();
  return (
    <li className="ios-row">
      <label className="ios-label" htmlFor={id}>{label}{hint && <small>{hint}</small>}</label>
      <input id={id} type="checkbox" role="switch" className="ios-switch" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
    </li>
  );
}

// Il testo resta com'è mentre si scrive («2,» prima di «2,5»); limiti e valori vuoti si sistemano al salvataggio.
export function NumberRow({ label, hint, value, unit, prefix, placeholder, onChange, disabled }) {
  const id = useId();
  const empty = value === null || value === undefined || value === "";
  return (
    <li className="ios-row">
      <label className="ios-label" htmlFor={id}>{label}{hint && <small>{hint}</small>}</label>
      <span className="pm-num">
        {prefix && <span className="muted" aria-hidden="true">{prefix}</span>}
        <input id={id} className="ios-input num" inputMode="decimal" autoComplete="off" value={empty ? "" : String(value).replace(".", ",")}
          placeholder={placeholder} disabled={disabled} onChange={e => onChange(e.target.value.replace(/[^\d.,]/g, "").replace(",", "."))} />
        {unit && !(empty && placeholder) && <span className="muted">{unit}</span>}
      </span>
    </li>
  );
}

export function Choice({ label, value, options, onChange, disabled }) {
  return (
    <div className="seg pm-seg" role="radiogroup" aria-label={label}>
      {options.map(([k, text]) => (
        <button key={k} type="button" role="radio" className="seg-btn" aria-checked={value === k} aria-selected={value === k} disabled={disabled} onClick={() => onChange(k)}>{text}</button>
      ))}
    </div>
  );
}

// Scelta dentro un gruppo di righe: nome e spiegazione, poi le opzioni (sotto, se non c'è spazio accanto).
export function ChoiceRow({ label, hint, wide = false, ...choice }) {
  return (
    <li className={`ios-row pm-choice${wide ? " wide" : ""}`}>
      <span className="ios-label">{label}{hint && <small>{hint}</small>}</span>
      <Choice label={label} {...choice} />
    </li>
  );
}

export function Block({ title, foot, changed, onReset, children }) {
  return (
    <section className="pm-block">
      <div className="pm-head">
        <h3 className="ios-header">{title}</h3>
        {changed && onReset && <button type="button" className="btn link" onClick={onReset}>Torna com'era</button>}
      </div>
      {foot && <p className="ios-foot">{foot}</p>}
      {children}
    </section>
  );
}
