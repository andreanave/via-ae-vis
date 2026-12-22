import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ChevronRight, Megaphone, Pin, UsersRound } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { useDraft } from "../../lib/useDraft.js";
import { nameWithNickname } from "../../lib/format.js";
import { readLabel, recipients } from "../../lib/announcements.js";
import Band from "../../ui/Band.jsx";
import Sheet from "../../ui/Sheet.jsx";
import GroupsSheet from "./GroupsSheet.jsx";
import { loadAnnouncements, loadGroups, loadLinks, sendAnnouncement } from "./announcementsApi.js";
import "../../styles/comunicati-1112.css";

const when = iso => new Date(iso).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// Comunicati del coach (Nave 11/12): «come se fosse un comunicato importante per tutti quelli sotto allo stesso
// coach». Arriva nella chat privata di ognuno, segnato come Comunicato e fissato in alto; più avanti diventerà
// anche una notifica prioritaria. Sotto: chi l'ha letto.
export default function AnnouncementsPage() {
  const actor = useActor();
  const readOnly = actor.assisting;
  const [links, setLinks] = useState(null);
  const [groups, setGroups] = useState([]);
  const [sent, setSent] = useState(null);
  const [body, setBody] = useDraft(`comunicato.${actor.id}`);
  const [target, setTarget] = useState({ kind: "all" });
  const [pin, setPin] = useState(true);
  const [state, setState] = useState(""); // "" | sending | ok:N | error
  const [sheet, setSheet] = useState(null); // null | "groups" | "pick" | { readers: announcement }
  const [picked, setPicked] = useState([]);

  const reloadGroups = useCallback(() => loadGroups(actor.id).then(setGroups).catch(() => {}), [actor.id]);
  const reloadSent = useCallback(() => loadAnnouncements(actor.id).then(setSent).catch(() => setSent([])), [actor.id]);
  useEffect(() => {
    loadLinks(actor.id).then(setLinks).catch(() => setLinks([]));
    reloadGroups(); reloadSent();
  }, [actor.id, reloadGroups, reloadSent]);

  const to = useMemo(() => (links ? recipients(target, links, groups) : null), [target, links, groups]);
  const count = to === null ? links?.length || 0 : to.length;
  const nameOf = useMemo(() => Object.fromEntries((links || []).map(l => [l.linkId, nameWithNickname(l.full_name, l.nickname) || "Atleta"])), [links]);
  const sendLabel = target.kind === "all" ? "Manda a tutti"
    : target.kind === "group" ? `Manda a «${groups.find(g => g.id === target.id)?.name || "gruppo"}»`
      : "Manda agli atleti scelti";

  const send = async e => {
    e.preventDefault();
    if (!body.trim() || !count || readOnly) return;
    setState("sending");
    try {
      const n = await sendAnnouncement(body.trim(), to, pin);
      setBody(""); setState(`ok:${n}`);
      reloadSent();
    } catch { setState("error"); }
  };

  return (
    <section className="hf-page announcements">
      <Band eyebrow="Per i tuoi atleti" title="Comunicati"
        sub="Un messaggio importante che arriva nella chat privata di ognuno, fissato in alto e in cima alla sua Home."
        actions={!readOnly && <button type="button" className="btn sm on-band" onClick={() => setSheet("groups")}><UsersRound strokeWidth={1.5} aria-hidden="true" />Gruppi</button>} />
      <div className="hf-cards ann-layout">
        {!readOnly && (
          <form className="hf-card ann-compose" onSubmit={send}>
            <label htmlFor="ann-body" className="eyebrow">Nuovo comunicato</label>
            <textarea id="ann-body" className="input" rows={4} maxLength={4000} placeholder="Es. Sabato 20 la palestra è chiusa: la seduta del sabato si sposta a domenica."
              value={body} onChange={e => { setBody(e.target.value); if (state.startsWith("ok")) setState(""); }} />
            <div className="ann-targets" role="radiogroup" aria-label="A chi mandarlo">
              <button type="button" role="radio" className="chip" aria-checked={target.kind === "all"} onClick={() => setTarget({ kind: "all" })}>
                Tutti <span className="num">{links?.length ?? ""}</span></button>
              {groups.map(g => (
                <button key={g.id} type="button" role="radio" className="chip" aria-checked={target.kind === "group" && target.id === g.id}
                  onClick={() => setTarget({ kind: "group", id: g.id })}>{g.name} <span className="num">{g.links.length}</span></button>
              ))}
              <button type="button" role="radio" className="chip" aria-checked={target.kind === "pick"}
                onClick={() => { setPicked(target.kind === "pick" ? target.ids : []); setSheet("pick"); }}>
                {target.kind === "pick" ? `Scelti ${target.ids.length}` : "Scegli…"}</button>
            </div>
            <label className="ann-pin">
              <Pin size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>Fissalo in alto nella chat e nella Home</span>
              <input type="checkbox" role="switch" className="ios-switch" checked={pin} onChange={e => setPin(e.target.checked)} />
            </label>
            {state === "error" && <div className="notice error" role="alert">Non riesco a mandarlo. Controlla la connessione e riprova.</div>}
            {state.startsWith("ok:") && <div className="notice" role="status"><Check size={16} strokeWidth={2} aria-hidden="true" /> Mandato a {state.slice(3) === "1" ? "1 atleta" : `${state.slice(3)} atleti`}.</div>}
            <button type="submit" className="btn block" disabled={!body.trim() || !count || state === "sending"}>
              <Megaphone size={18} strokeWidth={1.75} aria-hidden="true" />
              {state === "sending" ? "Invio…" : `${sendLabel} · ${count}`}
            </button>
          </form>
        )}

        <section aria-labelledby="ann-sent">
          <h2 id="ann-sent" className="ios-header">Mandati</h2>
          {sent === null && <p className="muted">Caricamento…</p>}
          {sent?.length === 0 && <p className="muted">Nessun comunicato mandato finora.</p>}
          {sent?.length > 0 && (
            <ul className="ios-group ann-list">
              {sent.map(a => (
                <li key={a.id}>
                  <button type="button" className="ios-row" onClick={() => setSheet({ readers: a })}>
                    <span className="ios-label">
                      <span className="ann-body">{a.body}</span>
                      <small>{when(a.created_at)} · {a.pinned ? "fissato · " : ""}{readLabel(a)}</small>
                    </span>
                    <span className="ann-meter num" aria-hidden="true">{a.read.length}/{a.total}</span>
                    <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <Sheet open={sheet === "pick"} onClose={() => setSheet(null)} title="A chi mandarlo">
        <div className="ios-form">
          <ul className="ios-group">
            {(links || []).map(l => (
              <li key={l.linkId}>
                <label className="ios-row">
                  <span className="ios-label">{nameOf[l.linkId]}</span>
                  <input type="checkbox" className="ios-switch" checked={picked.includes(l.linkId)}
                    onChange={() => setPicked(p => (p.includes(l.linkId) ? p.filter(x => x !== l.linkId) : [...p, l.linkId]))} />
                </label>
              </li>
            ))}
          </ul>
          <div className="sheet-cta">
            <button type="button" className="btn block" disabled={!picked.length} onClick={() => { setTarget({ kind: "pick", ids: picked }); setSheet(null); }}>
              Scegli {picked.length === 1 ? "1 atleta" : `${picked.length} atleti`}
            </button>
          </div>
        </div>
      </Sheet>

      <Sheet open={Boolean(sheet?.readers)} onClose={() => setSheet(null)} title="Chi l'ha letto">
        {sheet?.readers && (
          <div className="ios-form">
            <p className="ann-quote pre">{sheet.readers.body}</p>
            <h3 className="ios-header">Letto · {sheet.readers.read.length}</h3>
            {sheet.readers.read.length > 0 ? (
              <ul className="ios-group">
                {[...sheet.readers.read].sort((a, b) => a.at.localeCompare(b.at)).map(r => (
                  <li key={r.linkId} className="ios-row"><span className="ios-label">{nameOf[r.linkId] || "Atleta non più seguito"}</span><span className="muted num">{when(r.at)}</span></li>
                ))}
              </ul>
            ) : <p className="muted" style={{ margin: "0 0.5rem" }}>Ancora nessuno.</p>}
            <h3 className="ios-header">Non ancora letto · {sheet.readers.unread.length}</h3>
            {sheet.readers.unread.length > 0 ? (
              <ul className="ios-group">
                {sheet.readers.unread.map(r => (
                  <li key={r.linkId} className="ios-row"><span className="ios-label">{nameOf[r.linkId] || "Atleta non più seguito"}</span></li>
                ))}
              </ul>
            ) : <p className="muted" style={{ margin: "0 0.5rem" }}>L'hanno letto tutti.</p>}
          </div>
        )}
      </Sheet>

      <GroupsSheet open={sheet === "groups"} onClose={() => setSheet(null)} professionalId={actor.id} links={links || []} groups={groups}
        onChanged={reloadGroups} readOnly={readOnly} />
    </section>
  );
}
