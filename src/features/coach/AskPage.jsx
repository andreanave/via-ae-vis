import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowUp, ChevronRight, Sparkles, Trash2 } from "lucide-react";
import Band from "../../ui/Band.jsx";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { aiReadReason, aiToolsStatus, callAi } from "../../lib/aiRead.js";
import { aliasNames, answer, explain, formatValue, loadFor } from "../../lib/askData.js";
import { callName, nameWithNickname, todayIso } from "../../lib/format.js";
import { loadCatalog } from "../training/trainingApi.js";
import { loadGroups, loadLinks } from "./announcementsApi.js";
import { METRICS, QUERY_LIMITS, SECTIONS } from "../../../supabase/functions/_shared/askQuery.js";
import "../../styles/ia-chiedi-2112.css";

const EXAMPLES = [
  "Chi non fa il check-in da almeno 3 giorni?",
  "Come è cambiato il peso di tutti nell'ultimo mese?",
  "Confronta sonno e stress di questa settimana con la scorsa",
  "Serie allenanti per atleta nelle ultime 4 settimane",
];
const NEXT = { panoramica: "", report: "?sezione=report", allenamento: "?sezione=allenamento", nutrizione: "?sezione=nutrizione", chat: "?sezione=chat" };

// Una risposta: come è stata capita la domanda, poi la tabella. Con una voce sola una barra aiuta a confrontare.
function Answer({ turn }) {
  const { query, result } = turn;
  const bars = !result.time && result.columns.length === 1 && METRICS[query.metrics[0]].kind !== "day";
  const top = bars ? Math.max(1, ...result.rows.map(r => Math.abs(r.values[0] ?? 0))) : 1;
  return (
    <>
      <p className="ask-how">{turn.how}</p>
      {result.empty ? <p>Non ci sono dati per questa richiesta.</p> : result.rows.length === 0 ? <p>Nessun atleta corrisponde.</p> : (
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
      )}
    </>
  );
}

// «Chiedi ai dati» (Nave 21/12): una piccola chat dove il coach cerca e confronta i dati dei suoi atleti in modi che
// l'app non ha già pronti. L'IA capisce solo la domanda, con i nomi sostituiti da sigle; i numeri li calcola l'app.
export default function AskPage() {
  const actor = useActor();
  const navigate = useNavigate();
  const [status, setStatus] = useState(null);
  const [ctx, setCtx] = useState(null); // { athletes, groups, catalog }
  const [turns, setTurns] = useState([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const last = useRef(null);

  useEffect(() => {
    let active = true;
    aiToolsStatus().then(s => active && setStatus(s));
    Promise.all([loadLinks(actor.id), loadGroups(actor.id).catch(() => []), loadCatalog(actor.id).catch(() => [])])
      .then(([links, groups, catalog]) => active && setCtx({ athletes: links.map(l => ({ ...l, name: nameWithNickname(l.full_name, l.nickname) })), groups, catalog }))
      .catch(() => active && setCtx({ athletes: [], groups: [], catalog: [], failed: true }));
    return () => { active = false; };
  }, [actor.id]);
  useEffect(() => { last.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [turns]);

  const reply = async question => {
    const today = todayIso();
    const { text: safe, map, ambiguous } = aliasNames(question, ctx.athletes, ctx.groups);
    if (ambiguous.length) {
      const { name, codes } = ambiguous[0];
      const who = codes.map(c => ctx.athletes.find(a => a.id === map[c])?.name || ctx.groups.find(g => g.id === map[c])?.name);
      return { note: `«${name}» può essere ${who.join(" oppure ")}: riscrivi la domanda con nome e cognome.` };
    }
    const previous = turns.findLast(t => t.query)?.query || null;
    const res = await callAi({ task: "query", text: safe, today, previous });
    if (res?.error) return { note: res.reason === "quota" ? "Hai usato tutte le domande di oggi. Domani si riparte." : aiReadReason(res.reason) };
    const query = res.query;
    if (query?.action === "open") {
      const a = ctx.athletes.find(x => x.id === map[query.athletes[0]]);
      return a ? { open: { to: `/atleti/${a.id}${NEXT[query.section]}`, label: `${callName(a.full_name, a.nickname)} · ${SECTIONS[query.section]}` } } : { note: "Non trovo questo atleta tra i tuoi." };
    }
    if (query?.action !== "data") return { note: "Questa domanda non riesco a trasformarla in una ricerca. Posso cercare e confrontare check-in, sedute, carichi, serie e pasti registrati." };
    let who = ctx.athletes;
    const group = query.group && ctx.groups.find(g => g.id === map[query.group]);
    if (query.group && !group) return { note: "Non trovo questo gruppo." };
    if (group) who = who.filter(a => group.links.includes(a.linkId));
    if (query.athletes !== "all") {
      const ids = query.athletes.map(c => map[c]);
      who = who.filter(a => ids.includes(a.id));
    }
    if (!who.length) return { note: "Non trovo questo atleta tra i tuoi." };
    // Nel tempo, tante colonne non si leggono: oltre 6 atleti si chiede di sceglierne meno.
    if (query.by !== "athlete" && who.length > 6) return { note: "Per vedere l'andamento nel tempo scegli fino a 6 atleti, scrivendone i nomi." };
    const data = await loadFor(supabase, query, who.map(a => a.id), today);
    return { query, how: explain(query, who, ctx.athletes.length), result: answer(query, who, data, { catalog: ctx.catalog, today }) };
  };

  const ask = async question => {
    const q = question.trim();
    if (q.length < 3 || busy || !ctx) return;
    setText(""); setBusy(true);
    setTurns(t => [...t, { q, waiting: true }]);
    let done;
    try { done = await reply(q); }
    catch (e) { done = { note: e?.message === "too_many_rows" ? "Sono troppi dati per una volta: scegli un periodo più corto o meno atleti." : "Non riesco a leggere i dati. Controlla la connessione e riprova." }; }
    setTurns(t => [...t.slice(0, -1), { q, ...done }]);
    setBusy(false);
  };

  const off = status && !status.ask_ok;
  return (
    <section className="hf-page ask-page">
      <Band eyebrow="Con l'IA" title="Chiedi ai dati" sub="Cerca e confronta i dati dei tuoi atleti scrivendo una domanda."
        actions={turns.length > 0 && <button type="button" className="btn sm on-band" onClick={() => setTurns([])} disabled={busy}><Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />Svuota</button>} />
      <div className="hf-cards">
        {off && <div className="notice">Le domande ai dati non sono attive per il tuo account.</div>}
        {ctx?.failed && <div className="notice error" role="alert">Non riesco a leggere l'elenco degli atleti. Controlla la connessione e riapri la pagina.</div>}
        {turns.length === 0 && !off && (
          <section className="hf-card" aria-labelledby="ask-ex">
            <h2 id="ask-ex" className="eyebrow-title">Per esempio</h2>
            <div className="ios-group ask-examples">
              {EXAMPLES.map(e => (
                <button key={e} type="button" className="ios-row" disabled={busy || !ctx} onClick={() => ask(e)}>
                  <Sparkles size={16} strokeWidth={1.75} aria-hidden="true" /><span className="ios-label">{e}</span>
                  <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />
                </button>
              ))}
            </div>
            <p className="muted hint">L'IA riceve solo la domanda, con i nomi degli atleti sostituiti da sigle. I numeri li calcola l'app dai dati registrati.</p>
          </section>
        )}
        <ol className="ask-turns" aria-live="polite">
          {turns.map((t, i) => (
            <li key={i} ref={i === turns.length - 1 ? last : null}>
              <p className="ask-q">{t.q}</p>
              <div className="hf-card ask-a">
                {t.waiting && <p className="muted">Cerco…</p>}
                {t.note && <p>{t.note}</p>}
                {t.open && <button type="button" className="btn" onClick={() => navigate(t.open.to)}>Apri {t.open.label}<ChevronRight size={18} strokeWidth={2} aria-hidden="true" /></button>}
                {t.result && <Answer turn={t} />}
              </div>
            </li>
          ))}
        </ol>
        {!off && (
          <form className="ask-form" onSubmit={e => { e.preventDefault(); ask(text); }}>
            <input className="input" value={text} maxLength={QUERY_LIMITS.question} onChange={e => setText(e.target.value)} enterKeyHint="send"
              aria-label="La tua domanda" placeholder={turns.length ? "Continua, ad esempio: e la settimana prima?" : "Scrivi una domanda sui tuoi atleti"} />
            <button type="submit" className="btn ask-send" disabled={busy || !ctx || text.trim().length < 3} aria-label="Chiedi"><ArrowUp size={20} strokeWidth={2} aria-hidden="true" /></button>
          </form>
        )}
      </div>
    </section>
  );
}
