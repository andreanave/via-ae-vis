import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import Avatar from "../../ui/Avatar.jsx";
import { rpcErrorMessage } from "../../lib/rpcErrors.js";

// Pezzi comuni alle pagine della Gestione.

// Esegue un'azione, dice com'è andata e rilegge i dati. Restituisce il risultato, o undefined se non è riuscita.
export function useAction(after) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null); // { tone, text }
  const run = async (fn, ok) => {
    setBusy(true); setNotice(null);
    let out;
    try {
      out = (await fn()) ?? true;
      await after?.();
      if (ok) setNotice({ tone: "success", text: typeof ok === "function" ? ok(out) : ok });
    } catch (err) { setNotice({ tone: "error", text: rpcErrorMessage(err) }); out = undefined; }
    setBusy(false);
    return out;
  };
  return { busy, notice, setNotice, run };
}

export function Notice({ notice }) {
  const box = useRef(null);
  // Il pulsante può stare in fondo a una scheda lunga: la risposta deve comunque vedersi.
  useEffect(() => { if (notice) box.current?.scrollIntoView({ block: "nearest" }); }, [notice]);
  if (!notice) return null;
  return <div ref={box} className={`notice ${notice.tone || ""}`} role={notice.tone === "error" ? "alert" : "status"}>{notice.text}</div>;
}

// Riquadro con titolo e, a destra, un'azione o un conteggio.
export function Panel({ title, aside, children, className = "", id }) {
  return (
    <section className={`gx-panel ${className}`.trim()} aria-labelledby={id}>
      {title && <div className="gx-panel-head"><h2 id={id}>{title}</h2>{aside}</div>}
      {children}
    </section>
  );
}

// Righe «etichetta, valore».
export function Facts({ rows }) {
  return (
    <dl className="gx-facts">
      {rows.filter(Boolean).map(r => (
        <div key={r.key || r.label}><dt>{r.label}</dt><dd className={r.tone ? `tone-${r.tone}` : undefined}>{r.value}</dd></div>
      ))}
    </dl>
  );
}

export function PersonCell({ person, sub, name }) {
  return (
    <span className="dt-person">
      <Avatar id={person.id} name={person.full_name} />
      <span>
        <strong>{name || person.full_name || "Senza nome"}{person.nickname && person.nickname !== person.full_name ? <span className="muted"> «{person.nickname}»</span> : null}</strong>
        {sub && <small>{sub}</small>}
      </span>
    </span>
  );
}

export const Pill = ({ tone = "off", children, title }) => <span className={`state-pill ${tone}`} title={title}>{children}</span>;

// Conferma dentro la pagina, vicino al pulsante che l'ha chiesta.
export function Confirm({ children, yes = "Conferma", busy, onYes, onNo, danger }) {
  return (
    <div className="notice warning gx-confirm" role="alertdialog" aria-label="Conferma">
      <div>{children}</div>
      <div className="actions">
        <button type="button" className={`btn sm${danger ? " gx-danger" : ""}`} onClick={onYes} disabled={busy}>{busy ? "Attendi…" : yes}</button>
        <button type="button" className="btn ghost sm" onClick={onNo}>Annulla</button>
      </div>
    </div>
  );
}

export function CopyButton({ text, children = "Copia", className = "btn secondary sm" }) {
  const [state, setState] = useState("");
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setState("ok"); } catch { setState("no"); }
    setTimeout(() => setState(""), 2500);
  };
  return (
    <button type="button" className={className} onClick={copy}>
      {state === "ok" ? <Check size={16} strokeWidth={2} aria-hidden="true" /> : <Copy size={16} strokeWidth={1.75} aria-hidden="true" />}
      <span aria-live="polite">{state === "ok" ? "Copiato" : state === "no" ? "Copia non riuscita" : children}</span>
    </button>
  );
}

// Linguette con il numero, sopra le tabelle. options: [[valore, etichetta, numero]]
export function Tabs({ label, value, onChange, options }) {
  return (
    <div className="desk-tabs" role="group" aria-label={label}>
      {options.map(([k, text, n]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}>{text}{n !== undefined && <span className="num">{n}</span>}</button>
      ))}
    </div>
  );
}

export const nameMap = people => Object.fromEntries(people.map(p => [p.id, p.full_name || "Senza nome"]));

// Le linguette di Persone: gli inviti da accettare stanno accanto a chi c'è già.
export function PeopleTabs({ value, counts, onChange }) {
  return <Tabs label="Chi mostrare" value={value} onChange={onChange}
    options={[["all", "Tutti", counts.all], ["athlete", "Atleti", counts.athlete], ["professional", "Coach", counts.professional], ["invites", "Inviti", counts.invites]]} />;
}
