import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChartColumn, MessageCircle, NotebookPen, Search, Video } from "lucide-react";
import { initials, nameWithNickname } from "../../lib/format.js";
import { supabase } from "../../lib/supabase.js";
import { MODULE_LABELS } from "../../lib/format.js";
import { loadAttention } from "../../lib/attention.js";

// Atleti seguiti dal professionista, con il numero di cose che lo aspettano (promemoria aperti).
export function useCoachAthletes(professionalId) {
  const [athletes, setAthletes] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    Promise.all([
      supabase
        .from("care_links")
        .select("modules, setup_done_at, athlete:profiles!care_links_athlete_id_fkey(*)")
        .eq("professional_id", professionalId)
        .eq("status", "active"),
      supabase.from("coach_open_tasks").select("athlete_id, open_count").eq("professional_id", professionalId),
    ]).then(([links, tasks]) => {
      if (!active) return;
      if (links.error) { setError("Non riesco a caricare gli atleti."); setAthletes([]); return; }
      const counts = Object.fromEntries((tasks.data || []).map(t => [t.athlete_id, t.open_count]));
      const list = (links.data || [])
        .filter(r => r.athlete)
        .map(r => ({ ...r.athlete, modules: r.modules || [], inSetup: !r.setup_done_at, pending: counts[r.athlete.id] || 0 }));
      const byName = (a, b) => (a.full_name || "").localeCompare(b.full_name || "", "it");
      setAthletes([...list].sort((a, b) => b.pending - a.pending || byName(a, b)));
      // Motivo dell'attenzione e contatore (messaggi e note da leggere): arriva subito dopo l'elenco.
      loadAttention(professionalId, list).then(att => {
        if (!active) return;
        setAthletes(list.map(a => ({ ...a, attention: att[a.id] }))
          .sort((a, b) => (b.attention?.count || 0) - (a.attention?.count || 0)
            || Number(b.attention?.urgent || 0) - Number(a.attention?.urgent || 0) || byName(a, b)));
      }).catch(() => {});
    });
    return () => { active = false; };
  }, [professionalId]);
  return { athletes, error };
}

const ORIGIN_ICONS = { video: Video, chat: MessageCircle, note: NotebookPen, report: ChartColumn };

const reason = a => a.attention?.reason || (a.pending > 0
  ? `${a.pending} ${a.pending === 1 ? "cosa da fare" : "cose da fare"}`
  : a.modules.map(m => MODULE_LABELS[m]).join(" · "));

const surname = a => { const parts = (a.full_name || "").trim().split(/\s+/); return (parts.length > 1 ? parts.slice(1).join(" ") : parts[0] || "").toLowerCase(); };
const SORTS = {
  priority: { label: "Da guardare prima", fn: null },
  name: { label: "Nome", fn: (a, b) => (a.full_name || "").localeCompare(b.full_name || "", "it") },
  surname: { label: "Cognome", fn: (a, b) => surname(a).localeCompare(surname(b), "it") || (a.full_name || "").localeCompare(b.full_name || "", "it") },
  count: { label: "Più notifiche", fn: (a, b) => (b.attention?.count || 0) - (a.attention?.count || 0) },
};
const FILTERS = {
  all: { label: "Tutti", test: () => true },
  unread: { label: "Da leggere", test: a => (a.attention?.count || 0) > 0 },
  urgent: { label: "Da seguire", test: a => Boolean(a.attention?.urgent) },
};
const readPref = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const writePref = (k, v) => { try { localStorage.setItem(k, v); } catch { /* */ } };

// Elenco degli atleti del coach (design: colonna con ricerca, contatore e badge), con filtri e ordinamento
// pensati per quando gli atleti sono tanti. Le scelte restano su questo dispositivo.
export default function AthleteList({ athletes, current, onInvite }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState(() => readPref("app.coach.filter", "all"));
  const [sort, setSort] = useState(() => readPref("app.coach.sort", "priority"));
  const q = query.trim().toLowerCase();
  const counts = Object.fromEntries(Object.entries(FILTERS).map(([k, f]) => [k, (athletes || []).filter(f.test).length]));
  const list = (athletes || []).filter(a => (FILTERS[filter] || FILTERS.all).test(a) && (!q || `${a.full_name || ""} ${a.nickname || ""}`.toLowerCase().includes(q)));
  const visible = SORTS[sort]?.fn ? [...list].sort(SORTS[sort].fn) : list;
  const pickFilter = k => { setFilter(k); writePref("app.coach.filter", k); };
  const pickSort = k => { setSort(k); writePref("app.coach.sort", k); };
  return (
    <div className="athlete-list">
      <label className="search-pill">
        <Search size={16} strokeWidth={1.5} aria-hidden="true" />
        <input type="search" placeholder="Cerca per nome o cognome" aria-label="Cerca un atleta" value={query} onChange={e => setQuery(e.target.value)} />
      </label>
      <div className="chips" role="group" aria-label="Filtra gli atleti">
        {Object.entries(FILTERS).map(([k, f]) => (
          <button key={k} type="button" className="chip" aria-pressed={filter === k} onClick={() => pickFilter(k)}>
            {f.label} <span className="num">{counts[k]}</span>
          </button>
        ))}
      </div>
      <div className="athlete-list-head">
        <label className="sort-select">
          <span className="eyebrow">Ordina</span>
          <select value={sort} onChange={e => pickSort(e.target.value)} aria-label="Ordina gli atleti">
            {Object.entries(SORTS).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}
          </select>
        </label>
        {onInvite && <button type="button" className="btn link" onClick={onInvite}>Invita</button>}
      </div>
      {athletes === null && <p className="muted">Caricamento…</p>}
      <ul className="athlete-items">
        {visible.map(a => (
          <li key={a.id}>
            <Link to={`/atleti/${a.id}`} aria-current={current === a.id ? "page" : undefined}>
              <span className="avatar sm" aria-hidden="true">{initials(a.full_name) || "·"}</span>
              <span className="athlete-item-text">
                <span className="athlete-item-name">{nameWithNickname(a.full_name, a.nickname) || "Atleta"}</span>
                <span className="muted">{reason(a)}</span>
                {/* Stile HubFit: stato a pillola, "Da rivedere" se c'è qualcosa di nuovo. */}
                {a.inSetup && <span className="status-pill setup">In avvio</span>}
                {a.attention && (a.attention.count > 0 || a.attention.origins?.length > 0
                  ? <span className="status-pill todo">Da rivedere</span>
                  : <span className="status-pill ok">Tutto visto</span>)}
              </span>
              {a.attention?.origins?.length > 0 && (
                <span className="origin-badges">
                  {a.attention.origins.map(o => {
                    const Icon = ORIGIN_ICONS[o.key];
                    return (
                      <span key={o.key} className={`origin-badge ${o.key}`} title={o.label} aria-label={`${o.label}: ${o.count}`}>
                        <Icon size={14} strokeWidth={1.75} aria-hidden="true" />{o.key !== "report" && <span className="num">{o.count}</span>}
                      </span>
                    );
                  })}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
      {athletes && visible.length === 0 && (
        <p className="muted hint">{q ? "Nessun atleta con questo nome." : "Nessun atleta in questo filtro."}
          {filter !== "all" && <> <button type="button" className="btn link" onClick={() => pickFilter("all")}>Mostra tutti</button></>}
        </p>
      )}
    </div>
  );
}
