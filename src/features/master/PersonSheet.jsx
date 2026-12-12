import { useEffect, useState } from "react";
import { ArrowRightLeft, ChevronRight, Eye, Link2Off, RotateCcw } from "lucide-react";
import { MODULE_LABELS, formatDay } from "../../lib/format.js";
import { rpcErrorMessage } from "../../lib/rpcErrors.js";
import { PAUSE_LABEL, ROLE_LABEL, athleteFacts, coachFacts, connectionRows, linksOf, since, studiosOf } from "../../lib/masterConsole.js";
import Sheet from "../../ui/Sheet.jsx";
import Menu from "../../ui/Menu.jsx";
import { endLink, linkAthlete, moveLink, renamePerson, setModules, setRole } from "./masterApi.js";

const MODULES = Object.keys(MODULE_LABELS);
const STATE_LABEL = { ok: "Attivo", idle: "Fermo", off: "No" };

// Una riga "etichetta → valore" dei gruppi in stile iOS.
function Fact({ label, value, tone }) {
  return (
    <li className="ios-row master-fact">
      <span className="ios-label">{label}</span>
      <span className={`ios-value${tone ? ` tone-${tone}` : ""}`}>{value}</span>
    </li>
  );
}

// Scheda di una persona: chi è, con chi lavora e come (pausa, palestra, avvio, dieta, scheda, gruppi),
// se i collegamenti funzionano, e le poche azioni da gestore. Righe raggruppate come le Impostazioni di iOS.
export default function PersonSheet({ person, data, onClose, onAssist, onChanged, onOpen }) {
  const [name, setName] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null); // { text, run }
  const [moving, setMoving] = useState(null); // id del rapporto da spostare
  const [adding, setAdding] = useState({ coach: "", modules: ["training", "checkin"] });

  useEffect(() => {
    setName(person?.full_name || ""); setNotice(""); setConfirm(null); setMoving(null);
    setAdding({ coach: "", modules: ["training", "checkin"] });
  }, [person?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!person || !data) return <Sheet open={false} onClose={onClose} title="" />;

  const x = data.x || {};
  const names = Object.fromEntries(data.people.map(p => [p.id, p.full_name || "Senza nome"]));
  const coaches = data.people.filter(p => p.role === "professional");
  const studioName = id => { const s = data.studios.find(v => v.id === id); return s ? s.brand_name || s.name : ""; };
  const group = linkId => data.groups.find(g => g.care_link_id === linkId);
  const l = linksOf(person.id, data.links);
  const myStudios = studiosOf(person.id, data.members);
  const isAthlete = person.role === "athlete";

  const run = async (fn, ok) => {
    setBusy(true); setNotice(""); setConfirm(null);
    try { await fn(); setNotice(ok); await onChanged(); } catch (err) { setNotice(rpcErrorMessage(err)); }
    setBusy(false);
  };
  const ask = (text, fn, ok) => setConfirm({ text, run: () => run(fn, ok) });
  const toggleModule = (link, m) => {
    const next = link.modules.includes(m) ? link.modules.filter(v => v !== m) : [...link.modules, m];
    if (!next.length) { setNotice("Serve almeno un modulo: per smettere di seguire l'atleta chiudi il rapporto."); return; }
    run(() => setModules(link.id, MODULES.filter(v => next.includes(v))), "Moduli aggiornati.");
  };
  const linkMenu = link => {
    const other = isAthlete ? link.professional_id : link.athlete_id;
    return (
      <Menu label={`Azioni sul rapporto con ${names[other]}`} items={[
        ...(isAthlete ? [{ label: "Passa a un altro coach", icon: ArrowRightLeft, onSelect: () => setMoving(link.id) }] : []),
        { label: "Vedi l'app come " + (names[other] || "questa persona"), icon: Eye, onSelect: () => onAssist(data.people.find(p => p.id === other)) },
        "-",
        { label: "Chiudi il rapporto", icon: Link2Off, danger: true,
          onSelect: () => ask(`Chiudere il rapporto tra ${names[link.professional_id]} e ${names[link.athlete_id]}? Il coach non vedrà più i dati dell'atleta. Lo storico resta e il rapporto si può riattivare.`,
            () => endLink(link.id), "Rapporto chiuso.") },
      ]} />
    );
  };

  // Atleta: un gruppo per ogni coach, con lo stato del rapporto e cosa sta seguendo.
  const athleteLink = link => {
    const g = group(link.id);
    return (
      <div key={link.id} className="master-block">
        <h3 className="ios-header">Con {names[link.professional_id] || "—"}</h3>
        <ul className="ios-group">
          <li className="ios-row master-link-row">
            <button type="button" className="master-row-btn" onClick={() => onOpen(link.professional_id)}>
              <span className="ios-label">
                <span>{names[link.professional_id] || "—"}</span>
                <small>dal {formatDay(link.started_at.slice(0, 10))}{link.studio_id ? ` · ${studioName(link.studio_id)}` : ""}</small>
              </span>
              <ChevronRight className="ios-chevron" size={18} strokeWidth={2} aria-hidden="true" />
            </button>
            {linkMenu(link)}
          </li>
          {athleteFacts(link, x).map(f => <Fact key={f.key} {...f} />)}
          <Fact label="Gruppo Telegram" value={g?.linked_at ? `${g.title || "Collegato"} · dal ${formatDay(g.linked_at.slice(0, 10))}` : "Nessuno"} />
          <li className="ios-row stacked">
            <span className="ios-label">Moduli seguiti</span>
            <div className="ios-chips" role="group" aria-label="Moduli seguiti">
              {MODULES.map(m => (
                <button key={m} type="button" className="chip filter-chip" aria-pressed={link.modules.includes(m)} disabled={busy}
                  onClick={() => toggleModule(link, m)}>{MODULE_LABELS[m]}</button>
              ))}
            </div>
          </li>
          {moving === link.id && (
            <li className="ios-row stacked">
              <label className="field">
                <span>Nuovo coach</span>
                <select className="input" defaultValue="" onChange={e => {
                  const to = e.target.value; if (!to) return;
                  ask(`Passare ${names[link.athlete_id]} da ${names[link.professional_id]} a ${names[to]}? Restano gli stessi moduli. La chat con il coach di prima resta a lui; con il nuovo ne inizia una nuova.`,
                    () => moveLink(link.id, to), `${names[link.athlete_id]} ora è seguito da ${names[to]}.`);
                }}>
                  <option value="">Scegli…</option>
                  {coaches.filter(c => c.id !== link.professional_id).map(c => <option key={c.id} value={c.id}>{c.full_name || "Senza nome"}</option>)}
                </select>
              </label>
              <button type="button" className="btn ghost sm" onClick={() => setMoving(null)}>Annulla</button>
            </li>
          )}
        </ul>
      </div>
    );
  };

  const otherRole = isAthlete ? "professional" : "athlete";
  const conn = connectionRows(data.connections[person.id]);
  return (
    <Sheet open onClose={onClose} title={person.full_name || "Senza nome"} wide>
      <div className="stack master-person">
        <ul className="ios-group">
          <Fact label="Ruolo" value={`${ROLE_LABEL[person.role]}${person.is_master ? " · master" : ""}`} />
          <Fact label="Email" value={person.email || "Non disponibile"} />
          {person.nickname && <Fact label="Soprannome" value={`«${person.nickname}»`} />}
          <Fact label="Ultimo accesso" value={since(person.last_sign_in_at)} tone={person.last_sign_in_at ? undefined : "idle"} />
          {person.created_at && <Fact label="Iscritto" value={`il ${formatDay(person.created_at.slice(0, 10))}`} />}
        </ul>
        <button type="button" className="btn block" onClick={() => onAssist(person)}>
          <Eye size={18} strokeWidth={1.5} aria-hidden="true" />Vedi l'app come {person.nickname || person.full_name || "questa persona"}
        </button>
        <p className="muted hint master-under">Vedi esattamente le sue schermate, in sola lettura: nulla di quello che tocchi viene salvato.</p>

        {confirm && (
          <div className="notice warning master-confirm" role="alertdialog" aria-label="Conferma">
            <p>{confirm.text}</p>
            <div className="actions">
              <button type="button" className="btn sm" onClick={confirm.run} disabled={busy}>Conferma</button>
              <button type="button" className="btn ghost sm" onClick={() => setConfirm(null)}>Annulla</button>
            </div>
          </div>
        )}
        {notice && <div className="notice" role="status">{notice}</div>}

        {isAthlete && (
          <>
            {l.asAthlete.length === 0 && <><h3 className="ios-header">Coach</h3><ul className="ios-group"><Fact label="Nessun coach" value="" tone="idle" /></ul></>}
            {l.asAthlete.map(athleteLink)}
            <h3 className="ios-header">Aggiungi un coach</h3>
            <ul className="ios-group">
              <li className="ios-row stacked">
                <select className="input" aria-label="Coach da aggiungere" value={adding.coach} onChange={e => setAdding({ ...adding, coach: e.target.value })}>
                  <option value="">Scegli…</option>
                  {coaches.filter(c => !l.asAthlete.some(v => v.professional_id === c.id)).map(c => <option key={c.id} value={c.id}>{c.full_name || "Senza nome"}</option>)}
                </select>
                {adding.coach && (
                  <>
                    <div className="ios-chips" role="group" aria-label="Moduli">
                      {MODULES.map(m => (
                        <button key={m} type="button" className="chip filter-chip" aria-pressed={adding.modules.includes(m)}
                          onClick={() => setAdding(a => ({ ...a, modules: a.modules.includes(m) ? a.modules.filter(v => v !== m) : [...a.modules, m] }))}>{MODULE_LABELS[m]}</button>
                      ))}
                    </div>
                    <button type="button" className="btn sm" disabled={busy || !adding.modules.length}
                      onClick={() => run(() => linkAthlete(person.id, adding.coach, MODULES.filter(v => adding.modules.includes(v)),
                        studiosOf(adding.coach, data.members)[0]?.studio_id || null), `Collegato a ${names[adding.coach]}.`)}>Collega</button>
                  </>
                )}
              </li>
            </ul>
          </>
        )}

        {!isAthlete && (
          <>
            <h3 className="ios-header">Atleti seguiti ({l.asCoach.length})</h3>
            <ul className="ios-group">
              {l.asCoach.length === 0 && <Fact label="Nessun atleta" value="" />}
              {l.asCoach.map(link => (
                <li key={link.id} className="ios-row master-link-row">
                  <button type="button" className="master-row-btn" onClick={() => onOpen(link.athlete_id)}>
                    <span className="ios-label">
                      <span>{names[link.athlete_id] || "—"}</span>
                      <small>{[link.pause_state && PAUSE_LABEL[link.pause_state], link.modules.map(m => MODULE_LABELS[m]).join(", ")].filter(Boolean).join(" · ")}</small>
                    </span>
                    <ChevronRight className="ios-chevron" size={18} strokeWidth={2} aria-hidden="true" />
                  </button>
                  {linkMenu(link)}
                </li>
              ))}
            </ul>
            <h3 className="ios-header">Strumenti del coach</h3>
            <ul className="ios-group">
              <Fact label="Studi" value={myStudios.length ? myStudios.map(m => `${studioName(m.studio_id)}${m.role === "owner" ? " (titolare)" : ""}`).join(", ") : "Nessuno"} />
              {coachFacts(person.id, data.links, x).map(f => <Fact key={f.key} {...f} />)}
            </ul>
            <p className="muted hint master-under">Le risposte salvate restano private del coach: qui non si vedono.</p>
          </>
        )}

        {l.ended.length > 0 && (
          <details className="master-ended">
            <summary className="muted">Rapporti chiusi ({l.ended.length})</summary>
            <ul className="ios-group">
              {l.ended.map(v => (
                <li key={v.id} className="ios-row">
                  <span className="ios-label">
                    <span>{names[v.professional_id]} → {names[v.athlete_id]}</span>
                    <small>chiuso {v.ended_at ? `il ${formatDay(v.ended_at.slice(0, 10))}` : ""}</small>
                  </span>
                  <button type="button" className="btn ghost sm" disabled={busy}
                    onClick={() => run(() => linkAthlete(v.athlete_id, v.professional_id, v.modules, v.studio_id), "Rapporto riattivato.")}>
                    <RotateCcw size={16} strokeWidth={1.5} aria-hidden="true" />Riattiva
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}

        <h3 className="ios-header">Collegamenti</h3>
        {conn.length === 0 ? <p className="muted hint master-under">Stato dei collegamenti non disponibile.</p> : (
          <ul className="ios-group">
            {conn.map(r => (
              <li key={r.key} className="ios-row">
                <span className="ios-label"><span>{r.label}</span><small>{r.detail}</small></span>
                <span className={`state-pill ${r.state}`}>{STATE_LABEL[r.state]}</span>
              </li>
            ))}
          </ul>
        )}

        <h3 className="ios-header">Account</h3>
        <ul className="ios-group">
          <li className="ios-row">
            <form className="master-name-form" onSubmit={e => { e.preventDefault(); if (name.trim() && name.trim() !== person.full_name) run(() => renamePerson(person.id, name.trim()), "Nome aggiornato."); }}>
              <label className="ios-label" htmlFor="mp-name">Nome visibile</label>
              <input id="mp-name" className="ios-input" value={name} onChange={e => setName(e.target.value)} />
              {name.trim() && name.trim() !== person.full_name && <button type="submit" className="btn sm" disabled={busy}>Salva</button>}
            </form>
          </li>
          <li>
            <button type="button" className="ios-row accent" disabled={busy} onClick={() => ask(
              otherRole === "professional"
                ? `Rendere ${person.full_name} un coach? Potrà invitare atleti e scrivere schede e piani.`
                : `Rendere ${person.full_name} un atleta? Non potrà più gestire atleti. I rapporti già aperti come coach restano finché non li chiudi.`,
              () => setRole(person.id, otherRole), `Ora è ${ROLE_LABEL[otherRole].toLowerCase()}.`)}>
              Rendi {ROLE_LABEL[otherRole].toLowerCase()}
            </button>
          </li>
        </ul>
      </div>
    </Sheet>
  );
}
