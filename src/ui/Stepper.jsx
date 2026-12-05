import { Minus, Plus } from "lucide-react";

// Numero con − e + ai lati (come i selettori di iOS), modificabile anche scrivendo.
// stepFn(dir) opzionale: passo variabile (es. grammi: 1 sotto i 20 g, poi 5).
export default function Stepper({ value, onChange, min = 0, max = 999, step = 1, stepFn, label, suffix, disabled, placeholder }) {
  const n = value === "" || value == null ? null : Number(value);
  const set = v => onChange(v === null ? "" : Math.min(max, Math.max(min, v)));
  return (
    <span className="stepper-ios">
      <button type="button" aria-label={`${label}: meno`} disabled={disabled || (n ?? min) <= min} onClick={() => set(stepFn ? stepFn(-1) : (n ?? min + step) - step)}><Minus size={18} strokeWidth={2} aria-hidden="true" /></button>
      <input className="num" inputMode="numeric" aria-label={label} disabled={disabled} placeholder={placeholder} value={n ?? ""}
        onChange={e => { const d = e.target.value.replace(/[^\d]/g, ""); set(d === "" ? null : Number(d)); }} />
      {suffix && <span className="stepper-suffix">{suffix}</span>}
      <button type="button" aria-label={`${label}: più`} disabled={disabled || (n ?? min) >= max} onClick={() => set(stepFn ? stepFn(1) : (n ?? min) + step)}><Plus size={18} strokeWidth={2} aria-hidden="true" /></button>
    </span>
  );
}
