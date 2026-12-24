import { useEffect, useRef, useState } from "react";

// Data o ora che si salva da sola. Su iPhone la rotella manda un valore a ogni scatto: salvando subito si scriveva
// dieci volte di fila e la riga saltava sotto il dito. Qui si aspetta che la rotella si fermi (o che il campo si chiuda).
// Un valore vuoto (tasto «Ripristina» di iOS) torna a quello di prima. min e max valgono anche dove iOS li ignora.
export default function PickerInput({ value, onCommit, type = "time", min, max, ...rest }) {
  const [draft, setDraft] = useState(null);
  const pending = useRef(null);
  const timer = useRef(null);
  const commit = useRef(onCommit);
  commit.current = onCommit;

  const flush = () => {
    clearTimeout(timer.current);
    const v = pending.current;
    pending.current = null;
    if (v) commit.current(v);
  };
  useEffect(() => () => flush(), []); // eslint-disable-line react-hooks/exhaustive-deps
  // Arrivato il valore salvato, comanda di nuovo quello.
  useEffect(() => { if (!pending.current) setDraft(null); }, [value]);

  return (
    <input {...rest} type={type} min={min} max={max} value={draft ?? value ?? ""}
      onChange={e => {
        let v = e.target.value;
        // Mentre si scrive l'anno su computer passano date come 0002-12-24: non sono ancora una scelta.
        if (type === "date" && v && v < "1900") { setDraft(v); pending.current = null; return; }
        if (v && max && v > max) v = max;
        if (v && min && v < min) v = min;
        setDraft(v);
        clearTimeout(timer.current);
        pending.current = v && v !== value ? v : null;
        if (pending.current) timer.current = setTimeout(flush, 900);
      }}
      onBlur={e => {
        flush();
        // Se il valore non è stato accettato (o il campo è rimasto vuoto) si rivede quello salvato.
        if (draft) setTimeout(() => setDraft(null), 1200); else setDraft(null);
        rest.onBlur?.(e);
      }} />
  );
}
