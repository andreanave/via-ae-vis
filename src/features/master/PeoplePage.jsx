import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Building2, ChevronRight, Search, SlidersHorizontal } from "lucide-react";
import { PAUSE_LABEL, PEOPLE_FILTERS, ROLE_LABEL, filterPeople, linksOf, seenAt, setupProgress, since, studiosOf } from "../../lib/masterConsole.js";
import FilterMenu from "../../ui/FilterMenu.jsx";
import DataTable from "../../ui/desk/DataTable.jsx";
import SplitView from "../../ui/desk/SplitView.jsx";
import PersonDetail from "./PersonDetail.jsx";
import { PeopleTabs, PersonCell, Pill, nameMap } from "./parts.jsx";

const ROLES = ["all", "athlete", "professional"];

// Una persona in una parola: sospesa, di prova, in pausa, avvio da finire, attiva.
function status(p, row) {
  if (p.suspended_at) return ["bad", "Sospeso"];
  if (p.is_demo) return ["off", "Di prova"];
  if (p.role !== "athlete") return p.is_master ? ["off", "Master"] : ["ok", "Attivo"];
  if (!row.links.length) return p.solo ? ["ok", "Autonomo"] : ["idle", "Senza coach"];
  const paused = row.links.find(l => l.pause_state);
  if (paused) return ["off", PAUSE_LABEL[paused.pause_state]];
  if (row.setup?.next) return ["idle", `Avvio ${row.setup.count} di 5`];
  return ["ok", "Attivo"];
}

// Persone: tabella con ricerca e filtri, e accanto la scheda di chi si sceglie (/gestione/persone/:id).
export default function PeoplePage(props) {
  const { data, flags, selfId, item, onAssist, onOpen } = props;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [studio, setStudio] = useState(""); // id, oppure "none"
  const asked = params.get("filtro");
  const filter = PEOPLE_FILTERS.some(([k]) => k === asked) ? asked : "all";
  const search = filter === "all" ? "" : `?filtro=${filter}`;
  const setFilter = f => navigate(`/gestione/persone${item ? `/${item}` : ""}${f === "all" ? "" : `?filtro=${f}`}`, { replace: true });
  const names = useMemo(() => nameMap(data.people), [data.people]);

  const placesOf = p => [...new Set(p.role === "athlete" ? linksOf(p.id, data.links).asAthlete.map(x => x.studio_id) : studiosOf(p.id, data.members).map(m => m.studio_id))].filter(Boolean);
  const people = studio ? data.people.filter(p => (studio === "none" ? !placesOf(p).length : placesOf(p).includes(studio))) : data.people;
  // Avvio da finire: tutti quelli aperti, anche se iniziati da poco (in Panoramica compaiono dopo tre giorni).
  const setupOf = p => {
    if (p.role !== "athlete") return null;
    const all = linksOf(p.id, data.links).asAthlete.map(l => ({ l, s: setupProgress(l, p, data.x) }));
    return (all.find(x => x.s.next && !x.l.pause_state) || all[0])?.s || null;
  };
  const inSetup = p => !p.is_demo && !p.suspended_at && linksOf(p.id, data.links).asAthlete.some(l => !l.pause_state) && Boolean(setupOf(p)?.next);
  const pick = (f, q = "") => (f === "setup"
    ? filterPeople(people, { query: q, links: data.links, selfId, flags }).filter(inSetup)
    : filterPeople(people, { query: q, filter: f, links: data.links, selfId, flags }));
  const count = f => pick(f).length;
  const situations = PEOPLE_FILTERS.filter(([k]) => !ROLES.includes(k)).map(([value, label]) => ({ value, label, count: count(value) }));
  const studioName = id => { const s = data.studios.find(x => x.id === id); return s ? s.brand_name || s.name : ""; };
  const rows = pick(filter, query).map(p => {
    const l = linksOf(p.id, data.links);
    const links = p.role === "athlete" ? l.asAthlete : l.asCoach;
    const row = {
      id: p.id, p, links,
      with: p.role === "athlete" ? links.map(x => names[x.professional_id]).join(", ") : `${links.length} ${links.length === 1 ? "atleta" : "atleti"}`,
      studio: placesOf(p).map(studioName).filter(Boolean).join(", "),
      setup: setupOf(p),
    };
    row.status = status(p, row);
    return row;
  });
  const person = item ? data.people.find(p => p.id === item) : null;
  const close = () => navigate(`/gestione/persone${search}`);
  const open = id => navigate(`/gestione/persone/${id}${search}`);

  return (
    <SplitView open={Boolean(person)} title={person?.full_name || "Persona"} onClose={close} width={460} wide
      detail={person && <PersonDetail key={person.id} {...props} person={person} onOpen={onOpen} onAssist={onAssist} onClose={close} />}>
      <div className="desk-tools">
        <label className="search-pill">
          <Search size={18} strokeWidth={1.75} aria-hidden="true" />
          <input type="search" placeholder="Nome, soprannome o e-mail" aria-label="Cerca persone" value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        <FilterMenu label="Situazione" icon={SlidersHorizontal} anyLabel="Qualsiasi situazione"
          value={ROLES.includes(filter) ? "" : filter} onChange={v => setFilter(v || "all")} options={situations} />
        {data.studios.length > 1 && <FilterMenu label="Studio" icon={Building2} anyLabel="Tutti gli studi" value={studio} onChange={v => setStudio(v || "")}
          options={[...data.studios.map(s => ({ value: s.id, label: s.brand_name || s.name })), { value: "none", label: "Senza studio" }]} />}
      </div>
      <PeopleTabs value={filter} onChange={v => (v === "invites" ? navigate("/gestione/inviti", { replace: true }) : setFilter(v))}
        counts={{ all: count("all"), athlete: count("athlete"), professional: count("professional"), invites: data.invites.length }} />
      <DataTable label="Persone" rows={rows} activeKey={person?.id} onOpen={r => open(r.id)} defaultSort={{ key: "name", dir: "asc" }}
        empty={query ? `Nessuno corrisponde a «${query}».` : "Nessuna persona in questa situazione."}
        columns={[
          { key: "name", label: "Persona", sort: r => r.p.full_name, render: r => <PersonCell person={r.p} sub={r.p.email} /> },
          { key: "with", label: "Lavora con", sort: r => r.with, render: r => <>{r.with || <span className="muted">Nessuno</span>}{r.studio && <small className="gx-under">{r.studio}</small>}</> },
          { key: "seen", label: "Nell'app", first: "desc", sort: r => seenAt(r.p), render: r => since(seenAt(r.p)) },
          ...(filter === "setup" ? [{ key: "wait", label: "Adesso", sort: r => r.setup?.waiting || "", render: r => r.setup?.waiting || "" }] : []),
          ...(person || filter === "setup" ? [] : [{ key: "days", label: "Giorni attivi su 14", align: "right", first: "desc", from: "desk", sort: r => (r.p.role === "athlete" ? r.p.active_days_14 ?? null : null), render: r => (r.p.role === "athlete" ? r.p.active_days_14 ?? "–" : "") }]),
          { key: "status", label: "Stato", sort: r => r.status[1], render: r => <Pill tone={r.status[0]}>{r.status[1]}</Pill> },
        ]}
        renderCard={r => (
          <button type="button" className="gx-card" onClick={() => open(r.id)}>
            <PersonCell person={r.p} sub={[r.p.role === "athlete" ? (r.with ? `con ${r.with}` : ROLE_LABEL.athlete) : `${ROLE_LABEL[r.p.role]}, ${r.with}`, filter === "setup" && r.setup?.waiting].filter(Boolean).join(" · ")} />
            <Pill tone={r.status[0]}>{r.status[1]}</Pill>
            <ChevronRight size={17} strokeWidth={1.75} aria-hidden="true" />
          </button>
        )} />
    </SplitView>
  );
}
