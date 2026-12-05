import { useEffect, useState } from "react";
import { ArrowRightLeft, Eye, Link2Off, RotateCcw } from "lucide-react";
import { MODULE_LABELS, formatDay } from "../../lib/format.js";
import { rpcErrorMessage } from "../../lib/rpcErrors.js";
import { ROLE_LABEL, linksOf, since, studiosOf } from "../../lib/masterConsole.js";
import Sheet from "../../ui/Sheet.jsx";
import Menu from "../../ui/Menu.jsx";
import ConnectionStatus from "./ConnectionStatus.jsx";
import { endLink, linkAthlete, moveLink, renamePerson, setModules, setRole } from "./masterApi.js";

const MODULES = Object.keys(MODULE_LABELS);

// Scheda di una persona: chi è, con chi lavora, se i collegamenti funzionano, e le poche azioni da gestore.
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

  const names = Object.fromEntries(data.people.map(p => [p.id, p.full_name || "Senza nome"]));
  const coaches = data.people.filter(p => p.role === "professional");
  const studioName = id => { const s = data.studios.find(x => x.id === id); return s ? s.brand_name || s.name : ""; };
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
    const next = link.modules.includes(m) ? link.modules.filter(x => x !== m) : [...link.modules, m];
    if (!next.length) { setNotice("Serve almeno un modulo: per smettere di seguire l'atleta chiudi il rapporto."); return; }
    run(() => setModules(link.id, MODULES.filter(x => next.includes(x))), "Moduli aggiornati.");
  };

  const linkRow = link => {
    const other = isAthlete ? link.professional_id : link.athlete_id;
    const g = group(link.id);
    return (
      <li key={link.id} className="master-link">
        <div className="master-link-head">
          <button type="button" className="btn link" onClick={() => onOpen(other)}>{names[other] || "—"}</button>
          <span className="muted hint">dal {formatDay(link.started_at.slice(0, 10))}{link.studio_id ? ` · ${studioName(link.studio_id)}` : ""}</span>
          <Menu label={`Azioni sul rapporto con ${names[other]}`} items={[
            ...(isAthlete ? [{ label: "Passa a un altro coach", icon: ArrowRightLeft, onSelect: () => setMoving(link.id) }] : []),
            { label: "Vedi l'app come " + (names[other] || "lui"), icon: Eye, onSelect: () => onAssist(data.people.find(p => p.id === other)) },
            "-",
            { label: "Chiudi il rapporto", icon: Link2Off, danger: true,
              onSelect: () => ask(`Chiudere il rapporto tra ${names[link.professional_id]} e ${names[link.athlete_id]}? Il coach non vedrà più i dati dell'atleta. Lo storico resta e il rapporto si può riattivare.`,
                () => endLink(link.id), "Rapporto chiuso.") },
          ]} />
        </div>
        <div className="chips" role="group" aria-label="Moduli seguiti">
          {MODULES.map(m => (
            <button key={m} type="button" className="chip filter-chip" aria-pressed={link.modules.includes(m)} disabled={busy}
              onClick={() => toggleModule(link, m)}>{MODULE_LABELS[m]}</button>
          ))}
        </div>
        <span className="muted hint">Gruppo Telegram: {g?.linked_at ? `${g.title || "collegato"} · dal ${formatDay(g.linked_at.slice(0, 10))}` : "nessuno"}</span>
        {moving === link.id && (
          <div className="master-inline">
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
          </div>
        )}
      </li>
    );
  };

  const otherRole = isAthlete ? "professional" : "athlete";
  return (
    <Sheet open onClose={onClose} title={person.full_name || "Senza nome"} wide>
      <div className="stack master-person">
        <p className="muted">
          {ROLE_LABEL[person.role]}{person.is_master ? " · master" : ""} · {person.email || "email non disponibile"}<br />
          Ultimo accesso {since(person.last_sign_in_at)}{person.created_at ? ` · iscritto il ${formatDay(person.created_at.slice(0, 10))}` : ""}
        </p>
        <button type="button" className="btn" onClick={() => onAssist(person)}>
          <Eye size={18} strokeWidth={1.5} aria-hidden="true" />Vedi l'app come {person.full_name || "questa persona"}
        </button>
        <p className="muted hint">Vedi esattamente le sue schermate, in sola lettura: nulla di quello che tocchi viene salvato.</p>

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

        <section className="stack">
          <h3 className="eyebrow">{isAthlete ? "Coach" : "Atleti seguiti"}</h3>
          {(isAthlete ? l.asAthlete : l.asCoach).length === 0
            ? <p className="muted hint">{isAthlete ? "Nessun coach." : "Nessun atleta."}</p>
            : <ul className="lines">{(isAthlete ? l.asAthlete : l.asCoach).map(linkRow)}</ul>}
          {isAthlete && (
            <div className="master-inline">
              <label className="field">
                <span>Aggiungi un coach</span>
                <select className="input" value={adding.coach} onChange={e => setAdding({ ...adding, coach: e.target.value })}>
                  <option value="">Scegli…</option>
                  {coaches.filter(c => !l.asAthlete.some(x => x.professional_id === c.id)).map(c => <option key={c.id} value={c.id}>{c.full_name || "Senza nome"}</option>)}
                </select>
              </label>
              {adding.coach && (
                <>
                  <div className="chips" role="group" aria-label="Moduli">
                    {MODULES.map(m => (
                      <button key={m} type="button" className="chip filter-chip" aria-pressed={adding.modules.includes(m)}
                        onClick={() => setAdding(a => ({ ...a, modules: a.modules.includes(m) ? a.modules.filter(x => x !== m) : [...a.modules, m] }))}>{MODULE_LABELS[m]}</button>
                    ))}
                  </div>
                  <button type="button" className="btn sm" disabled={busy || !adding.modules.length}
                    onClick={() => run(() => linkAthlete(person.id, adding.coach, MODULES.filter(x => adding.modules.includes(x)),
                      studiosOf(adding.coach, data.members)[0]?.studio_id || null), `Collegato a ${names[adding.coach]}.`)}>Collega</button>
                </>
              )}
            </div>
          )}
          {!isAthlete && (
            <p className="muted hint">Studi: {myStudios.length ? myStudios.map(m => `${studioName(m.studio_id)}${m.role === "owner" ? " (titolare)" : ""}`).join(", ") : "nessuno"}</p>
          )}
          {l.ended.length > 0 && (
            <details className="master-ended">
              <summary className="muted">Rapporti chiusi ({l.ended.length})</summary>
              <ul className="lines">
                {l.ended.map(x => (
                  <li key={x.id} className="invite-row">
                    <span className="convo-text">
                      <span>{names[x.professional_id]} → {names[x.athlete_id]}</span>
                      <span className="muted hint">chiuso {x.ended_at ? `il ${formatDay(x.ended_at.slice(0, 10))}` : ""}</span>
                    </span>
                    <button type="button" className="btn ghost sm" disabled={busy}
                      onClick={() => run(() => linkAthlete(x.athlete_id, x.professional_id, x.modules, x.studio_id), "Rapporto riattivato.")}>
                      <RotateCcw size={16} strokeWidth={1.5} aria-hidden="true" />Riattiva
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>

        <section className="stack">
          <h3 className="eyebrow">Collegamenti</h3>
          <ConnectionStatus connection={data.connections[person.id]} />
        </section>

        <section className="stack">
          <h3 className="eyebrow">Account</h3>
          <form className="master-inline" onSubmit={e => { e.preventDefault(); if (name.trim() && name.trim() !== person.full_name) run(() => renamePerson(person.id, name.trim()), "Nome aggiornato."); }}>
            <label className="field">
              <span>Nome visibile</span>
              <input className="input" value={name} onChange={e => setName(e.target.value)} />
            </label>
            <button type="submit" className="btn ghost sm" disabled={busy || !name.trim() || name.trim() === person.full_name}>Salva</button>
          </form>
          <button type="button" className="btn ghost sm" disabled={busy} onClick={() => ask(
            otherRole === "professional"
              ? `Rendere ${person.full_name} un coach? Potrà invitare atleti e scrivere schede e piani.`
              : `Rendere ${person.full_name} un atleta? Non potrà più gestire atleti. I rapporti già aperti come coach restano finché non li chiudi.`,
            () => setRole(person.id, otherRole), `Ora è ${ROLE_LABEL[otherRole].toLowerCase()}.`)}>
            Rendi {ROLE_LABEL[otherRole].toLowerCase()}
          </button>
        </section>
      </div>
    </Sheet>
  );
}
