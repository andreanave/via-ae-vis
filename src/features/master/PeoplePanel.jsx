import { useState } from "react";
import { ChevronRight, Copy, RefreshCw, Search, SlidersHorizontal, Trash2 } from "lucide-react";
import { initials, inviteLink } from "../../lib/format.js";
import { daysUntil } from "../../lib/overview.js";
import { rpcErrorMessage } from "../../lib/rpcErrors.js";
import { PAUSE_LABEL, PEOPLE_FILTERS, ROLE_LABEL, filterPeople, linksOf, since } from "../../lib/masterConsole.js";
import Menu from "../../ui/Menu.jsx";
import FilterMenu from "../../ui/FilterMenu.jsx";

const ROLE_FILTERS = ["all", "athlete", "professional"];
import { renewInvite, revokeInvite } from "./masterApi.js";

// Persone: cerca, filtra e apri la scheda di ciascuno. Sotto, gli inviti ancora da accettare.
export default function PeoplePanel({ data, flags = {}, selfId, filter, onFilter, onOpen, onChanged }) {
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const names = Object.fromEntries(data.people.map(p => [p.id, p.full_name || "Senza nome"]));
  const list = filterPeople(data.people, { query, filter, links: data.links, selfId, flags });
  const situations = PEOPLE_FILTERS.filter(([k]) => !ROLE_FILTERS.includes(k)).map(([value, label]) => ({
    value, label, count: filterPeople(data.people, { filter: value, links: data.links, selfId, flags }).length,
  }));

  const subtitle = p => {
    const l = linksOf(p.id, data.links);
    const paused = l.asAthlete.find(x => x.pause_state);
    const rel = p.role === "athlete"
      ? (l.asAthlete.length ? `con ${l.asAthlete.map(x => names[x.professional_id]).join(", ")}` : "senza coach")
      : `${l.asCoach.length} ${l.asCoach.length === 1 ? "atleta" : "atleti"}`;
    return [ROLE_LABEL[p.role] + (p.is_master ? " · master" : ""), rel, paused && PAUSE_LABEL[paused.pause_state].toLowerCase(), `entrato ${since(p.last_sign_in_at)}`]
      .filter(Boolean).join(" · ");
  };

  const act = async (fn, ok) => {
    setNotice("");
    try { await fn(); setNotice(ok); onChanged(); } catch (err) { setNotice(rpcErrorMessage(err)); }
  };
  const copy = async inv => {
    try { await navigator.clipboard.writeText(inviteLink(inv.token)); setNotice(`Link per ${inv.full_name || inv.email} copiato.`); }
    catch { setNotice("Non riesco a copiare: apri l'invito e copia il link a mano."); }
  };

  return (
    <div className="stack">
      <section className="stack">
      <label className="ios-search">
        <Search size={18} strokeWidth={1.75} aria-hidden="true" />
        <input type="search" placeholder="Cerca per nome, soprannome o email" aria-label="Cerca persone" value={query}
          onChange={e => setQuery(e.target.value)} />
      </label>
      <div className="master-filters">
        <div className="chips" role="group" aria-label="Ruolo">
          {PEOPLE_FILTERS.filter(([k]) => ROLE_FILTERS.includes(k)).map(([key, label]) => (
            <button key={key} type="button" className="chip filter-chip" aria-pressed={filter === key} onClick={() => onFilter(key)}>{label}</button>
          ))}
        </div>
        <FilterMenu label="Situazione" icon={SlidersHorizontal} anyLabel="Qualsiasi situazione"
          value={ROLE_FILTERS.includes(filter) ? "" : filter} onChange={v => onFilter(v || "all")} options={situations} />
      </div>
      {list.length === 0 ? <p className="muted hint">Nessuna persona con questi criteri.</p> : (
        <ul className="lines">
          {list.map(p => (
            <li key={p.id}>
              <button type="button" className="person person-row" onClick={() => onOpen(p.id)}>
                <span className="avatar" aria-hidden="true">{initials(p.full_name) || "·"}</span>
                <span className="person-name">
                  <span>{p.full_name || "Senza nome"}{p.nickname ? <span className="muted"> «{p.nickname}»</span> : null}</span>
                  <span className="muted hint">{subtitle(p)}</span>
                </span>
                <ChevronRight size={18} strokeWidth={1.5} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      </section>
      <section className="stack">
      <div className="section-head"><h2 className="eyebrow">Inviti da accettare</h2></div>
      {notice && <div className="notice" role="status">{notice}</div>}
      {data.invites.length === 0 ? <p className="muted hint">Nessun invito in attesa.</p> : (
        <ul className="lines">
          {data.invites.map(i => {
            const left = daysUntil(i.expires_at);
            return (
              <li key={i.id} className="invite-row">
                <span className="convo-text">
                  <span>{i.full_name || i.email}</span>
                  <span className="muted hint">{i.kind === "professional" ? "Coach" : "Atleta"} · {i.email} · da {names[i.invited_by] || "—"}</span>
                </span>
                <span className={`num due${left <= 0 ? " late" : ""}`}>{left <= 0 ? "Scaduto" : left === 1 ? "Scade domani" : `${left} giorni`}</span>
                <Menu label={`Azioni per l'invito di ${i.full_name || i.email}`} items={[
                  { label: "Copia il link", icon: Copy, onSelect: () => copy(i), disabled: left <= 0, hint: left <= 0 ? "Prima rinnovalo" : undefined },
                  { label: "Rinnova per 7 giorni", icon: RefreshCw, onSelect: () => act(() => renewInvite(i.id), "Invito rinnovato per 7 giorni: lo stesso link torna valido.") },
                  "-",
                  { label: "Togli l'invito", icon: Trash2, danger: true, onSelect: () => act(() => revokeInvite(i.id), "Invito tolto: il link non funziona più.") },
                ]} />
              </li>
            );
          })}
        </ul>
      )}
      </section>
    </div>
  );
}
