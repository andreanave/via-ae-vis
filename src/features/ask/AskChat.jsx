import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUp, ChevronRight, Sparkles, Trash2 } from "lucide-react";
import Band from "../../ui/Band.jsx";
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

// La piccola chat di «Chiedi», uguale per coach (AskPage) e atleta (AskMePage). reply(domanda, turni) prepara la risposta:
// un oggetto che children sa disegnare, più note (una riga di testo) e query (la richiesta da cui può ripartire la domanda dopo).
export default function AskChat({ band, examples, hint, offText, error = "", ready, reply, placeholder, next, children }) {
  const [status, setStatus] = useState(null);
  const [turns, setTurns] = useState([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const last = useRef(null);
  useEffect(() => {
    let active = true;
    aiToolsStatus().then(s => active && setStatus(s));
    return () => { active = false; };
  }, []);
  useEffect(() => { last.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [turns]);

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
    <section className="hf-page ask-page">
      <Band {...band} actions={turns.length > 0 && <button type="button" className="btn sm on-band" onClick={() => setTurns([])} disabled={busy}><Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />Svuota</button>} />
      <div className="hf-cards">
        {off && <div className="notice">{offText}</div>}
        {error && <div className="notice error" role="alert">{error}</div>}
        {turns.length === 0 && !off && (
          <section className="hf-card" aria-labelledby="ask-ex">
            <h2 id="ask-ex" className="eyebrow-title">Per esempio</h2>
            <div className="ios-group ask-examples">
              {examples.map(e => (
                <button key={e} type="button" className="ios-row" disabled={busy || !ready} onClick={() => ask(e)}>
                  <Sparkles size={16} strokeWidth={1.75} aria-hidden="true" /><span className="ios-label">{e}</span>
                  <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />
                </button>
              ))}
            </div>
            <p className="muted hint">{hint}</p>
          </section>
        )}
        <ol className="ask-turns" aria-live="polite">
          {turns.map((t, i) => (
            <li key={i} ref={i === turns.length - 1 ? last : null}>
              <p className="ask-q">{t.q}</p>
              <div className="hf-card ask-a">
                {t.waiting ? <p className="muted">Cerco…</p> : <>{t.note && <p>{t.note}</p>}{children(t)}</>}
              </div>
            </li>
          ))}
        </ol>
        {!off && (
          <form className="ask-form" onSubmit={e => { e.preventDefault(); ask(text); }}>
            <input className="input" value={text} maxLength={QUERY_LIMITS.question} onChange={e => setText(e.target.value)} enterKeyHint="send"
              aria-label="La tua domanda" placeholder={turns.length ? next : placeholder} />
            <button type="submit" className="btn ask-send" disabled={busy || !ready || text.trim().length < 3} aria-label="Chiedi"><ArrowUp size={20} strokeWidth={2} aria-hidden="true" /></button>
          </form>
        )}
      </div>
    </section>
  );
}
