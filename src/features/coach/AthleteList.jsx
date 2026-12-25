import { useEffect, useState } from "react";
import Avatar from "../../ui/Avatar.jsx";
import { Link } from "react-router-dom";
import { ArrowDownUp, ChartColumn, CirclePause, Layers, MessageCircle, NotebookPen, Search, UsersRound, Video } from "lucide-react";
import FilterMenu from "../../ui/FilterMenu.jsx";
import Filters from "../../ui/desk/Filters.jsx";
import { useCoachPrefs } from "../../lib/coachPrefs.js";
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

export const ORIGIN_ICONS = { video: Video, chat: MessageCircle, note: NotebookPen, report: ChartColumn };

export const reason = a => a.attention?.reason || (a.pending > 0
  ? `${a.pending} ${a.pending === 1 ? "cosa da fare" : "cose da fare"}`
  : a.modules.map(m => MODULE_LABELS[m]).join(" · "));

export const surname = a => { const parts = (a.full_name || "").trim().split(/\s+/); return (parts.length > 1 ? parts.slice(1).join(" ") : parts[0] || "").toLowerCase(); };
const oldestDays = a => Math.max(a.age?.diet?.days ?? -1, a.age?.program?.days ?? -1);
const byName = (a, b) => (a.full_name || "").localeCompare(b.full_name || "", "it");
const waitKey = a => a.attention?.waitingHours ?? -1;
const checkinKey = a => (!a.modules.includes("checkin") ? -2 : a.attention?.lastCheckinDaysAgo ?? 9999);
export const WAIT_HOURS = 24;
// Ordinamenti (Nave 13/12: «Da guardare prima» non era chiaro, tolto; si parte da «Più notifiche»).
const SORTS = {
  count: { label: "Più notifiche", fn: (a, b) => (b.attention?.count || 0) - (a.attention?.count || 0) || Number(b.attention?.urgent || 0) - Number(a.attention?.urgent || 0) || byName(a, b) },
  // Chi aspetta una risposta in chat da più tempo (Nave 11/12), poi chi ha il check-in più vecchio.
  waiting: { label: "Aspetta risposta da più tempo", fn: (a, b) => waitKey(b) - waitKey(a) || byName(a, b) },
  checkin: { label: "Check-in più vecchio", fn: (a, b) => checkinKey(b) - checkinKey(a) || byName(a, b) },
  name: { label: "Nome", fn: byName },
  surname: { label: "Cognome", fn: (a, b) => surname(a).localeCompare(surname(b), "it") || byName(a, b) },
  recent: { label: "Ultimi arrivati", fn: (a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")) },
  oldest: { label: "Dieta o scheda più vecchia", fn: (a, b) => oldestDays(b) - oldestDays(a) },
};
// Filtri (Nave 13/12): Tutti, Da leggere, Attesa risposta 24 ore, In avvio, Archiviati. «Da seguire» e «Tutto visto»
// tolti. «In pausa» compare solo se qualcuno è in pausa.
const FILTERS = {
  // «Tutti» non comprende gli archiviati (Nave 11/12): stanno nel loro filtro, da riattivare con un tocco.
  all: { label: "Tutti", test: a => a.pauseState !== "archived" },
  unread: { label: "Da leggere", test: a => (a.attention?.count || 0) > 0 },
  waiting: { label: "Attesa risposta 24 ore", test: a => (a.attention?.waitingHours ?? -1) >= WAIT_HOURS },
  setup: { label: "In avvio", test: a => a.inSetup },
  paused: { label: "In pausa", test: a => a.pauseState === "paused", onlyIfAny: true },
  archived: { label: "Archiviati", test: a => a.pauseState === "archived" },
};
// Che cosa segue il coach per l'atleta (Nave 13/12): completo, solo allenamento o solo alimentazione.
// Il check-in non è più un filtro: lo chiedono tutti i coach, e si spegne nel singolo atleta.
const has = (a, m) => a.modules.includes(m);
const MODULES = {
  all: { label: "Tutti", test: () => true },
  full: { label: "Completo (allenamento + alimentazione)", test: a => has(a, "training") && has(a, "nutrition") },
  training: { label: "Solo allenamento", test: a => has(a, "training") && !has(a, "nutrition") },
  nutrition: { label: "Solo alimentazione", test: a => has(a, "nutrition") && !has(a, "training") },
};
const readPref = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const writePref = (k, v) => { try { localStorage.setItem(k, v); } catch { /* */ } };

// Filtri, ordine e ricerca dell'elenco atleti: gli stessi per la tabella da computer e per l'elenco del telefono.
// Le scelte restano su questo dispositivo.
export function useAthleteFilters({ athletes, groups = [], onGroups }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState(() => { const f = readPref("app.coach.filter", "all"); return FILTERS[f] ? f : "all"; });
  const [sort, setSort] = useState(() => { const k = readPref("app.coach.sort", "count"); return SORTS[k] ? k : "count"; });
  const [module, setModule] = useState(() => { const m = readPref("app.coach.module", "all"); return MODULES[m] ? m : "all"; });
  // Gruppi del coach (Nave 11/12): un gruppo scelto restringe l'elenco ai suoi atleti.
  const [group, setGroup] = useState(() => readPref("app.coach.group", "all"));
  const inGroup = groups.find(g => g.id === group);
  const q = query.trim().toLowerCase();
  const byModule = (athletes || []).filter(a => (MODULES[module] || MODULES.all).test(a)
    && (!inGroup || inGroup.links.includes(a.linkId)));
  const counts = Object.fromEntries(Object.entries(FILTERS).map(([k, f]) => [k, byModule.filter(a => f.test(a) && (k === "archived" || a.pauseState !== "archived")).length]));
  const list = byModule.filter(a => (FILTERS[filter] || FILTERS.all).test(a) && (filter === "archived" || a.pauseState !== "archived") && (!q || `${a.full_name || ""} ${a.nickname || ""}`.toLowerCase().includes(q)));
  const visible = [...list].sort((SORTS[sort] || SORTS.count).fn);
  const pickFilter = k => { setFilter(k); writePref("app.coach.filter", k); };
  const pickSort = k => { setSort(k); writePref("app.coach.sort", k); };
  const pickModule = k => { setModule(k); writePref("app.coach.module", k); };
  const pickGroup = k => { if (k === "manage") { onGroups?.(); return; } setGroup(k); writePref("app.coach.group", k); };
  const tabs = Object.entries(FILTERS).filter(([k, f]) => !f.onlyIfAny || k === filter || counts[k] > 0).map(([key, f]) => ({ key, label: f.label, count: counts[key] }));
  const narrowed = filter !== "all" || module !== "all" || Boolean(inGroup);
  const reset = () => { pickFilter("all"); pickModule("all"); pickGroup("all"); };
  return { query, setQuery, q, filter, pickFilter, sort, pickSort, module, pickModule, group: inGroup ? group : "all", pickGroup, tabs, visible, narrowed, reset };
}

// Linguette dell'elenco da computer: solo quelle che si guardano ogni giorno. Gli altri stati stanno nei filtri.
export const DAILY_TABS = ["all", "unread", "waiting"];

// I menu «Segui» e «Gruppo». La scelta vuota porta il nome del menu, così si capisce cosa filtra.
// states: anche lo stato dell'atleta (in avvio, in pausa, archiviati), per chi non lo mostra tra le linguette.
export function AthleteFilterMenus({ f, athletes, groups, onGroups, states = false }) {
  return (
    <Filters onReset={f.reset} items={[
      states && { label: "Stato", icon: CirclePause, value: DAILY_TABS.includes(f.filter) ? "" : f.filter, anyLabel: "Tutti quelli attivi", onChange: v => f.pickFilter(v || "all"),
        options: f.tabs.filter(t => !DAILY_TABS.includes(t.key)).map(t => ({ value: t.key, label: t.label, count: t.count })) },
      { label: "Cosa segui", icon: Layers, value: f.module === "all" ? "" : f.module, anyLabel: "Tutto", onChange: v => f.pickModule(v || "all"),
        options: Object.entries(MODULES).filter(([k]) => k !== "all").map(([k, x]) => ({ value: k, label: x.label, count: (athletes || []).filter(x.test).length })) },
      (groups.length > 0 || onGroups) && { label: "Gruppo", icon: UsersRound, value: f.group === "all" ? "" : f.group, anyLabel: "Tutti i gruppi", onChange: v => f.pickGroup(v || "all"),
        options: [...groups.map(g => ({ value: g.id, label: g.name, count: g.links.length })),
          ...(onGroups ? [...(groups.length ? ["-"] : []), { value: "manage", label: groups.length ? "Modifica i gruppi…" : "Crea un gruppo…", action: true }] : [])] },
    ]} />
  );
}

// Elenco degli atleti del coach per il telefono (design: colonna con ricerca, contatore e badge).
// Su tablet e computer c'è la tabella: AthletesDesk.jsx.
export default function AthleteList({ athletes, current, onInvite, groups = [], onGroups, professionalId }) {
  const [prefs] = useCoachPrefs(professionalId);
  const f = useAthleteFilters({ athletes, groups, onGroups });
  const { query, setQuery, q, filter, visible } = f;
  const ageText = a => ageLine(a.age && { diet: prefs.planAgeDiet ? a.age.diet : null, program: prefs.planAgeProgram ? a.age.program : null });
  return (
    <div className="athlete-list">
      <label className="search-pill">
        <Search size={16} strokeWidth={1.5} aria-hidden="true" />
        <input type="search" placeholder="Cerca per nome o cognome" aria-label="Cerca un atleta" value={query} onChange={e => setQuery(e.target.value)} />
      </label>
      <div className="seg-scroll athlete-filters" role="group" aria-label="Filtra gli atleti">
        {f.tabs.map(t => (
          <button key={t.key} type="button" className="seg-chip" aria-pressed={filter === t.key} onClick={() => f.pickFilter(t.key)}>
            {t.label}<span className="num">{t.count}</span>
          </button>
        ))}
      </div>
      {/* Ordina, Segui e Gruppo come menu a pillola sulla stessa riga (Nave 13/12: «più ordinati»). */}
      <div className="athlete-list-head tools-row">
        <FilterMenu label="Ordina" icon={ArrowDownUp} value={f.sort} onChange={f.pickSort}
          options={Object.entries(SORTS).map(([k, x]) => ({ value: k, label: x.label }))} />
        <AthleteFilterMenus f={f} athletes={athletes} groups={groups} onGroups={onGroups} />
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
                {ageText(a) && (
                  <span className="plan-age-line" title="Da quanto è attivo lo stesso piano alimentare e da quanto la scheda non cambia esercizi">{ageText(a)}</span>
                )}
                {/* Stato a pillola; le novità sono già nei contatori a destra. */}
                {a.inSetup && <span className="status-pill setup">In avvio</span>}
                {a.pauseState && <span className="status-pill paused">{a.pauseState === "archived" ? "Archiviato" : "In pausa"}</span>}
                {(a.attention?.waitingHours ?? -1) >= WAIT_HOURS && <span className="status-pill wait">{waitLabel(a.attention.waitingHours).replace("Aspetta risposta", "Aspetta")}</span>}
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
          {f.narrowed && <> <button type="button" className="btn link" onClick={f.reset}>Mostra tutti</button></>}
        </p>
      )}
    </div>
  );
}
