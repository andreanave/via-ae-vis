import { useState } from "react";
import { cleanNumber, numberText, parseNumber } from "../lib/numberText.js";

// Numero scritto a mano. type="number" su iPhone scarta la virgola italiana («12,5» diventava vuoto) e non lascia
// cancellare tutto senza ritrovarsi uno 0 davanti: qui il testo resta com'è finché si scrive.
// onChange riceve il numero, oppure null se il campo è vuoto.
export default function NumberField({ value, onChange, decimal = false, max, className = "input num", onFocus, onBlur, ...rest }) {
  const [text, setText] = useState(null);
  return (
    <input {...rest} type="text" inputMode={decimal ? "decimal" : "numeric"} autoComplete="off" className={className}
      value={text ?? numberText(value)}
      onFocus={e => { setText(numberText(value)); e.target.select?.(); onFocus?.(e); }}
      onChange={e => {
        let t = cleanNumber(e.target.value, decimal);
        let n = parseNumber(t);
        if (n !== null && max !== undefined && n > max) { n = max; t = numberText(max); }
        setText(t);
        onChange(n);
      }}
      onBlur={e => { setText(null); onBlur?.(e); }} />
  );
}
