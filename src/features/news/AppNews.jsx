import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { todayIso } from "../../lib/format.js";
import { audienceOf, pendingReleases, readLocalSeen, releasesFor, seenAfter, writeLocalSeen } from "../../lib/appNews.js";
import { loadSeenNews, saveSeenNews } from "./newsApi.js";
import "../../styles/novita-2412.css";

const OPEN_NEWS = "app:novita";
export const openNews = () => window.dispatchEvent(new Event(OPEN_NEWS));

const FIRST = 3;
const LABELS = { atleta: "Atleti", coach: "Coach", master: "Gestione" };
const dayLabel = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });

function Items({ items, onGo }) {
  return (
    <ul className="news-list">
      {items.map(({ icon: Icon, title, text, to }) => {
        const body = (
          <>
            <span className="nt-icon" aria-hidden="true"><Icon size={20} strokeWidth={1.75} /></span>
            <span className="nt-label"><strong>{title}</strong><small>{text}</small></span>
          </>
        );
        return (
          <li key={title}>
            {to && onGo ? <Link to={to} className="news-row" onClick={onGo}>{body}<ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" /></Link>
              : <div className="news-row">{body}</div>}
          </li>
        );
      })}
    </ul>
  );
}

// Finestra con le novità dopo un aggiornamento, una volta per persona; dal profilo si riaprono tutte.
// ready: siamo su una schermata principale e nessun'altra finestra si è aperta in questo avvio.
export default function AppNews({ actor, modules, joined, ready }) {
  const audience = audienceOf(actor);
  const [fresh, setFresh] = useState(null); // aggiornamenti da mostrare
  const [mode, setMode] = useState(null); // "nuove" | "archivio"
  const [more, setMore] = useState(false);
  const [tab, setTab] = useState(audience);
  const seen = useRef(new Set());
  const shown = useRef(false);
  const waiting = audience === "atleta" && !modules; // moduli non ancora letti

  useEffect(() => {
    if (actor.assisting || !actor.id || !joined || waiting) return undefined;
    let active = true;
    const today = todayIso();
    const local = readLocalSeen(actor.id);
    loadSeenNews(actor.id).then(remote => {
      if (!active) return;
      seen.current = new Set([...remote, ...local]);
      // Visto qui ma mai arrivato al database (senza rete): lo si salva adesso.
      const all = seenAfter(seen.current, [], today);
      if (all.some(id => !remote.includes(id))) saveSeenNews(actor.id, all).catch(() => {});
      setFresh(pendingReleases({ audience, modules, seen: seen.current, joined, today }));
    }).catch(() => {}); // senza rete niente finestra: si riprova alla prossima apertura
    return () => { active = false; };
  }, [actor.id, actor.assisting, audience, joined, waiting]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!ready || !fresh?.length || shown.current) return;
    shown.current = true;
    setMore(false); setMode("nuove");
  }, [ready, fresh]);

  useEffect(() => {
    const go = () => { setTab(audience); setMode("archivio"); };
    window.addEventListener(OPEN_NEWS, go);
    return () => window.removeEventListener(OPEN_NEWS, go);
  }, [audience]);

  if (!mode) return null;
  const close = () => {
    setMode(null);
    if (!fresh?.length) return;
    const ids = seenAfter(seen.current, fresh.map(r => r.id), todayIso());
    seen.current = new Set(ids);
    shown.current = true;
    setFresh([]);
    writeLocalSeen(actor.id, ids);
    saveSeenNews(actor.id, ids).catch(() => {});
  };

  if (mode === "archivio") {
    const list = releasesFor(tab, tab === "atleta" ? modules : null);
    return (
      <Sheet open onClose={close} title="Novità dell'app">
        <div className="news">
          {/* Il super amministratore controlla anche cosa leggono coach e atleti. */}
          {audience === "master" && (
            <div className="seg" role="group" aria-label="Novità di">
              {["master", "coach", "atleta"].map(a => <button key={a} type="button" className="seg-btn" aria-pressed={tab === a} onClick={() => setTab(a)}>{LABELS[a]}</button>)}
            </div>
          )}
          {list.map(r => (
            <section key={r.id}><h3 className="news-day">{dayLabel(r.date)}</h3><Items items={r.items} onGo={tab === audience ? close : null} /></section>
          ))}
          {!list.length && <p className="muted">Ancora nessuna novità.</p>}
        </div>
      </Sheet>
    );
  }
  const items = fresh.flatMap(r => r.items);
  const list = more || items.length <= FIRST + 1 ? items : items.slice(0, FIRST);
  return (
    <Sheet open onClose={close} title="Novità nell'app">
      <div className="news">
        <p className="news-lead">Ecco cosa cambia per te.</p>
        <Items items={list} onGo={close} />
        {list.length < items.length && <button type="button" className="btn link" onClick={() => setMore(true)}>Mostra altre {items.length - list.length}</button>}
        <p className="muted small">Le ritrovi nel profilo, alla voce «Novità dell'app».</p>
        <div className="sheet-cta"><button type="button" className="btn block" onClick={close}>Ho capito</button></div>
      </div>
    </Sheet>
  );
}
