import { useEffect, useState } from "react";
import Avatar from "../../ui/Avatar.jsx";
import { Link } from "react-router-dom";
import { ChartColumn, MessageCircle, NotebookPen, Search, Video } from "lucide-react";
import { initials, nameWithNickname } from "../../lib/format.js";
import { supabase } from "../../lib/supabase.js";
import { MODULE_LABELS } from "../../lib/format.js";
import { loadAttention, waitLabel } from "../../lib/attention.js";
import { ageLine, loadPlanAges } from "../../lib/planAge.js";
import "../../styles/comunicati-1112.css";

// Atleti seguiti dal professionista, con il numero di cose che lo aspettano (promemoria aperti).
export function useCoachAthletes(professionalId) {
  const [athletes, setAthletes] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    Promise.all([
      supabase
        .from("care_links")
        .select("id, modules, setup_done_at, pause_state, athlete:profiles!care_links_athlete_id_fkey(*)")
        .eq("professional_id", professionalId)
        .eq("status", "active"),
      supabase.from("coach_open_tasks").select("athlete_id, open_count").eq("professional_id", professionalId),
    ]).then(([links, tasks]) => {
      if (!active) return;
      if (links.error) { setError("Non riesco a caricare gli atleti."); setAthletes([]); return; }
      const counts = Object.fromEntries((tasks.data || []).map(t => [t.athlete_id, t.open_count]));
      const list = (links.data || [])
        .filter(r => r.athlete)
        .map(r => ({ ...r.athlete, linkId: r.id, modules: r.modules || [], inSetup: !r.setup_done_at, pauseState: r.pause_state || null, pending: counts[r.athlete.id] || 0 }));
      const byName = (a, b) => (a.full_name || "").localeCompare(b.full_name || "", "it");
      setAthletes([...list].sort((a, b) => b.pending - a.pending || byName(a, b)));
      // Motivo dell'attenzione e contatore (messaggi e note da leggere): arriva subito dopo l'elenco.
      loadAttention(professionalId, list).then(att => {
        if (!active) return;
        // In pausa o archiviato: il check-in mancante non lo fa salire in cima (Nave 11/12).
        setAthletes(cur => (cur || list).map(a => ({ ...a, attention: a.pauseState && att[a.id] ? { ...att[a.id], urgent: att[a.id].count > 0 } : att[a.id] }))
          .sort((a, b) => (b.attention?.count || 0) - (a.attention?.count || 0)
            || Number(b.attention?.urgent || 0) - Number(a.attention?.urgent || 0) || byName(a, b)));
      }).catch(() => {});
      // Da quanto dura la dieta e da quanto la scheda non cambia esercizi (Nave 11/12).
      loadPlanAges(list).then(ages => {
        if (active) setAthletes(cur => (cur || list).map(a => ({ ...a, age: ages[a.id] })));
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
const oldestDays = a => Math.max(a.age?.diet?.days ?? -1, a.age?.program?.days ?? -1);
const byName = (a, b) => (a.full_name || "").localeCompare(b.full_name || "", "it");
const waitKey = a => a.attention?.waitingHours ?? -1;
const checkinKey = a => (!a.modules.includes("checkin") ? -2 : a.attention?.lastCheckinDaysAgo ?? 9999);
const WAIT_HOURS = 24;
const SORTS = {
  priority: { label: "Da guardare prima", fn: null },
  name: { label: "Nome", fn: (a, b) => (a.full_name || "").localeCompare(b.full_name || "", "it") },
  recent: { label: "Ultimi arrivati", fn: (a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")) },
  surname: { label: "Cognome", fn: (a, b) => surname(a).localeCompare(surname(b), "it") || (a.full_name || "").localeCompare(b.full_name || "", "it") },
  // Chi aspetta una risposta in chat da più tempo (Nave 11/12), poi chi ha il check-in più vecchio.
  waiting: { label: "Aspetta risposta da più tempo", fn: (a, b) => waitKey(b) - waitKey(a) || byName(a, b) },
  checkin: { label: "Check-in più vecchio", fn: (a, b) => checkinKey(b) - checkinKey(a) || byName(a, b) },
  count: { label: "Più notifiche", fn: (a, b) => (b.attention?.count || 0) - (a.attention?.count || 0) },
  oldest: { label: "Dieta o scheda più vecchia", fn: (a, b) => oldestDays(b) - oldestDays(a) },
};
const FILTERS = {
  // «Tutti» non comprende gli archiviati (Nave 11/12): stanno nel loro filtro, da riattivare con un tocco.
  all: { label: "Tutti", test: a => a.pauseState !== "archived" },
  unread: { label: "Da leggere", test: a => (a.attention?.count || 0) > 0 },
  urgent: { label: "Da seguire", test: a => Boolean(a.attention?.urgent) },
  waiting: { label: "Aspettano risposta da 24 ore", test: a => (a.attention?.waitingHours ?? -1) >= WAIT_HOURS },
  setup: { label: "In avvio", test: a => a.inSetup },
  paused: { label: "In pausa", test: a => a.pauseState === "paused" },
  archived: { label: "Archiviati", test: a => a.pauseState === "archived" },
  quiet: { label: "Tutto visto", test: a => a.attention && !(a.attention.count > 0) && !(a.attention.origins?.length > 0) },
};
// Che cosa segue il professionista per l'atleta (10/12): utile quando lo studio ha atleti solo dieta o solo allenamento.
const MODULES = { all: "Tutto", training: "Allenamento", nutrition: "Alimentazione", checkin: "Check-in" };
const readPref = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const writePref = (k, v) => { try { localStorage.setItem(k, v); } catch { /* */ } };

// Elenco degli atleti del coach (design: colonna con ricerca, contatore e badge), con filtri e ordinamento
// pensati per quando gli atleti sono tanti. Le scelte restano su questo dispositivo.
export default function AthleteList({ athletes, current, onInvite, groups = [], onGroups }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState(() => readPref("app.coach.filter", "all"));
  const [sort, setSort] = useState(() => readPref("app.coach.sort", "priority"));
  const [module, setModule] = useState(() => readPref("app.coach.module", "all"));
  // Gruppi del coach (Nave 11/12): un gruppo scelto restringe l'elenco ai suoi atleti.
  const [group, setGroup] = useState(() => readPref("app.coach.group", "all"));
  const inGroup = groups.find(g => g.id === group);
  const q = query.trim().toLowerCase();
  const byModule = (athletes || []).filter(a => (module === "all" || !MODULES[module] || a.modules.includes(module))
    && (!inGroup || inGroup.links.includes(a.linkId)));
  const counts = Object.fromEntries(Object.entries(FILTERS).map(([k, f]) => [k, byModule.filter(a => f.test(a) && (k === "archived" || a.pauseState !== "archived")).length]));
  const list = byModule.filter(a => (FILTERS[filter] || FILTERS.all).test(a) && (filter === "archived" || a.pauseState !== "archived") && (!q || `${a.full_name || ""} ${a.nickname || ""}`.toLowerCase().includes(q)));
  const visible = SORTS[sort]?.fn ? [...list].sort(SORTS[sort].fn) : list;
  const pickFilter = k => { setFilter(k); writePref("app.coach.filter", k); };
  const pickSort = k => { setSort(k); writePref("app.coach.sort", k); };
  const pickModule = k => { setModule(k); writePref("app.coach.module", k); };
  const pickGroup = k => { if (k === "manage") { onGroups?.(); return; } setGroup(k); writePref("app.coach.group", k); };
  return (
    <div className="athlete-list">
      <label className="search-pill">
        <Search size={16} strokeWidth={1.5} aria-hidden="true" />
        <input type="search" placeholder="Cerca per nome o cognome" aria-label="Cerca un atleta" value={query} onChange={e => setQuery(e.target.value)} />
      </label>
      <div className="chips athlete-filters" role="group" aria-label="Filtra gli atleti">
        {Object.entries(FILTERS).filter(([k]) => k === "all" || k === filter || counts[k] > 0).map(([k, f]) => (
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
        <label className="sort-select">
          <span className="eyebrow">Segui</span>
          <select value={module} onChange={e => pickModule(e.target.value)} aria-label="Mostra gli atleti per cosa segui">
            {Object.entries(MODULES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        {(groups.length > 0 || onGroups) && (
          <label className="sort-select">
            <span className="eyebrow">Gruppo</span>
            <select value={inGroup ? group : "all"} onChange={e => pickGroup(e.target.value)} aria-label="Mostra gli atleti di un gruppo">
              <option value="all">Tutti</option>
              {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
              {onGroups && <option value="manage">{groups.length ? "Modifica i gruppi…" : "Crea un gruppo…"}</option>}
            </select>
          </label>
        )}
        {onInvite && <button type="button" className="btn link" onClick={onInvite}>Invita</button>}
      </div>
      {athletes === null && <p className="muted">Caricamento…</p>}
      <ul className="athlete-items">
        {visible.map(a => (
          <li key={a.id}>
            <Link to={`/atleti/${a.id}`} aria-current={current === a.id ? "page" : undefined}>
              <Avatar id={a.id} path={a.avatar_path ?? undefined} name={a.full_name} className="avatar sm" />
              <span className="athlete-item-text">
                <span className="athlete-item-name">{nameWithNickname(a.full_name, a.nickname) || "Atleta"}</span>
                <span className="muted">{reason(a)}</span>
                {ageLine(a.age) && (
                  <span className="plan-age-line" title="Da quanto è attivo lo stesso piano alimentare e da quanto la scheda non cambia esercizi">{ageLine(a.age)}</span>
                )}
                {/* Stile HubFit: stato a pillola, "Da rivedere" se c'è qualcosa di nuovo. */}
                {a.inSetup && <span className="status-pill setup">In avvio</span>}
                {a.pauseState && <span className="status-pill paused">{a.pauseState === "archived" ? "Archiviato" : "In pausa"}</span>}
                {(a.attention?.waitingHours ?? -1) >= WAIT_HOURS && <span className="status-pill wait">{waitLabel(a.attention.waitingHours)}</span>}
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
          {(filter !== "all" || module !== "all" || inGroup) && <> <button type="button" className="btn link" onClick={() => { pickFilter("all"); pickModule("all"); pickGroup("all"); }}>Mostra tutti</button></>}
        </p>
      )}
    </div>
  );
}
