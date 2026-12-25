import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUp, ChevronLeft, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import { useBack } from "../../lib/backNav.js";
import { aiToolsStatus } from "../../lib/aiRead.js";
import { formatValue } from "../../lib/askData.js";
import { METRICS, QUERY_LIMITS } from "../../../supabase/functions/_shared/askQuery.js";
import "../../styles/ia-chiedi-2112.css";

// Tabella dei dati. Con una voce sola una barra aiuta a confrontare.
export function DataTable({ query, result }) {
  const bars = !result.time && result.columns.length === 1 && METRICS[query.metrics[0]].kind !== "day";
  const top = bars ? Math.max(1, ...result.rows.map(r => Math.abs(r.values[0] ?? 0))) : 1;
  if (result.empty) return <p>Non ci sono dati per questa richiesta.</p>;
  if (!result.rows.length) return <p>Nessun atleta corrisponde.</p>;
  return (
    <div className="table-scroll">
      <table className="ask-table">
        <thead>
          {result.columns.some(c => c.group) && (
            <tr><td />{result.columns.map((c, i) => (c.group ? <th key={i} scope="colgroup" colSpan={3}>{c.group}</th> : !c.change && !result.columns[i - 1]?.group ? <td key={i} /> : null))}</tr>
          )}
          <tr><th scope="col">{result.time ? "Periodo" : "Atleta"}</th>{result.columns.map((c, i) => <th key={i} scope="col">{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {result.rows.map((r, i) => (
            <tr key={r.athleteId || i}>
              <th scope="row">{r.athleteId ? <Link to={`/atleti/${r.athleteId}`}>{r.label}</Link> : r.label}</th>
              {r.values.map((v, k) => (
                <td key={k} className="num">
                  {formatValue(v, result.columns[k], query)}
                  {bars && <span className="ask-bar" aria-hidden="true"><span style={{ width: `${(Math.abs(v ?? 0) / top) * 100}%` }} /></span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Come è stata capita la domanda, in cima alla risposta: prima la voce cercata, sotto periodo, persone e filtri.
export function AnswerHead({ how }) {
  if (!how) return null;
  const [title, ...rest] = how.split(" · ");
  return <p className="ask-how"><strong>{title}</strong>{rest.length > 0 && <small>{rest.join(" · ")}</small>}</p>;
}

// La piccola chat di «Chiedi», uguale per coach (AskPage) e atleta (AskMePage), con la stessa cornice della chat vera
// (conversazioni.css). reply(domanda, turni) prepara la risposta: un oggetto che children sa disegnare, più note (una riga
// di testo) e query (la richiesta da cui può ripartire la domanda dopo). examples: [{ q, icon }].
export default function AskChat({ title, sub, intro, examples, hint, offText, error = "", ready, reply, placeholder, next, children }) {
  const [status, setStatus] = useState(null);
  const [turns, setTurns] = useState([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const log = useRef(null);
  const last = useRef(null);
  const field = useRef(null);
  const goBack = useBack("/", true);
  useEffect(() => {
    let active = true;
    aiToolsStatus().then(s => active && setStatus(s));
    return () => { active = false; };
  }, []);
  // Scorre solo la conversazione: la domanda appena fatta va in cima, così la risposta si legge dall'inizio.
  useEffect(() => {
    if (!log.current || !last.current) return;
    const top = last.current.getBoundingClientRect().top - log.current.getBoundingClientRect().top + log.current.scrollTop - 12;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    log.current.scrollTo({ top, behavior: still ? "auto" : "smooth" });
  }, [turns]);
  // Il campo cresce con il testo, fino a circa quattro righe.
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 100)}px`;
  }, [text]);

  const canAsk = ready && !busy && text.trim().length >= 3;
  const ask = async question => {
    const q = question.trim();
    if (q.length < 3 || busy || !ready) return;
    setText(""); setBusy(true);
    setTurns(t => [...t, { q, waiting: true }]);
    let done;
    try { done = await reply(q, turns); }
    catch (e) { done = { note: e?.message === "too_many_rows" ? "Sono troppi dati per una volta: scegli un periodo più corto." : "Non riesco a leggere i dati. Controlla la connessione e riprova." }; }
    setTurns(t => [...t.slice(0, -1), { q, ...done }]);
    setBusy(false);
  };

  const off = status && !status.ask_ok;
  return (
    <section className="chat chat-v3 hf-page chat-page ask-page">
      <div className="chat-top">
        <header className="chat-head chat-head-v4">
          <Link to="/" className="chat-head-btn chat-head-back" onClick={goBack} aria-label="Indietro"><ChevronLeft size={24} strokeWidth={2} aria-hidden="true" /></Link>
          <div className="chat-head-who">
            <span className="chat-head-avatar" aria-hidden="true"><Sparkles size={20} strokeWidth={1.75} /></span>
            <h1 className="chat-head-name"><span>{title}</span><small>{sub}</small></h1>
          </div>
          {turns.length > 0 && <button type="button" className="chat-head-btn" onClick={() => setTurns([])} disabled={busy} aria-label="Svuota la conversazione" title="Svuota"><Trash2 size={20} strokeWidth={1.75} aria-hidden="true" /></button>}
        </header>
      </div>
      {off && <div className="notice">{offText}</div>}
      {error && <div className="notice error" role="alert">{error}</div>}
      <div className="cv-stage">
        <div className="chat-log" ref={log}>
          {turns.length === 0 && !off && (
            <section className="ask-start" aria-labelledby="ask-ex">
              <h2 id="ask-ex">{intro}</h2>
              <ul className="ask-examples">
                {examples.map(({ q, icon: Icon }) => (
                  <li key={q}><button type="button" disabled={busy || !ready} onClick={() => ask(q)}><Icon size={20} strokeWidth={1.75} aria-hidden="true" /><span>{q}</span></button></li>
                ))}
              </ul>
              <p className="ask-privacy"><ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" /><span>{hint}</span></p>
            </section>
          )}
          <ol className="ask-turns" aria-live="polite">
            {turns.map((t, i) => (
              <li key={i} ref={i === turns.length - 1 ? last : null}>
                <p className="cv-bub mine ask-q">{t.q}</p>
                {t.waiting ? <p className="cv-bub ask-wait"><span className="sr-only">Cerco la risposta</span><i /><i /><i /></p>
                  : <div className="ask-a">{t.note && <p>{t.note}</p>}{children(t)}</div>}
              </li>
            ))}
          </ol>
        </div>
      </div>
      {!off && (
        <form className="chat-composer ask-form" onSubmit={e => { e.preventDefault(); ask(text); }}>
          <div className="cc-box">
            <textarea ref={field} rows={1} value={text} maxLength={QUERY_LIMITS.question} enterKeyHint="send" aria-label="La tua domanda"
              placeholder={turns.length ? next : placeholder} onChange={e => setText(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(text); } }} />
          </div>
          <button type="submit" className="cc-round send" disabled={!canAsk} aria-label="Chiedi"><ArrowUp strokeWidth={2} aria-hidden="true" /></button>
        </form>
      )}
    </section>
  );
}
