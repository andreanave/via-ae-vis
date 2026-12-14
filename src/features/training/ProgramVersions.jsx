import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { exerciseSummary } from "../../lib/programEdit.js";
import { withDiffs } from "../../lib/programHistory.js";
import { loadProgramVersions } from "./trainingApi.js";

// Storico modifiche della scheda (Nave 14/12): ogni salvataggio del coach, dal più recente, con cosa è cambiato
// e quando. Toccando «Com'era» si vede la scheda intera di quella versione.
const when = iso => new Date(iso).toLocaleString("it-IT", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const KIND = { added: "Aggiunto", removed: "Tolto", replaced: "Sostituito", moved: "Riordinato", renamed: "Rinominata", changed: "" };

function Change({ c }) {
  return <li><span className="muted">{c.label}:</span> <s className="pv-old">{c.from}</s> <span aria-hidden="true">→</span><span className="sr-only">diventa</span> <strong>{c.to}</strong></li>;
}

function Item({ it }) {
  if (it.kind === "replaced") {
    return (
      <li className="pv-item">
        <span className="pv-kind replaced">{KIND.replaced}</span> <s className="pv-old">{it.from}</s> → <strong>{it.to}</strong>
        {it.changes.length > 0 && <ul className="pv-changes">{it.changes.map((c, i) => <Change key={i} c={c} />)}</ul>}
      </li>
    );
  }
  if (it.kind === "renamed") return <li className="pv-item"><span className="pv-kind">{KIND.renamed}</span> {it.from} → <strong>{it.to}</strong></li>;
  if (it.kind === "moved") return <li className="pv-item"><span className="pv-kind">{KIND.moved}</span> <span className="muted">{it.to}</span></li>;
  if (it.kind === "added" || it.kind === "removed") {
    return <li className="pv-item"><span className={`pv-kind ${it.kind}`}>{KIND[it.kind]}</span> <strong>{it.name}</strong>{it.detail && <small className="muted"> · {it.detail}</small>}</li>;
  }
  return (
    <li className="pv-item">
      <strong>{it.name}</strong>
      <ul className="pv-changes">{it.changes.map((c, i) => <Change key={i} c={c} />)}</ul>
    </li>
  );
}

function Snapshot({ snap }) {
  return (
    <div className="pv-snapshot">
      {snap.sessions.map(s => (
        <div key={s.id}>
          <h4>{s.name}</h4>
          <ol>
            {s.exercises.map(e => <li key={e.id}><strong>{e.group_label ? `${e.group_label} · ` : ""}{e.name}</strong><small className="muted">{exerciseSummary(e)}</small></li>)}
          </ol>
        </div>
      ))}
    </div>
  );
}

export default function ProgramVersions({ open, programId, onClose }) {
  const [versions, setVersions] = useState(undefined);
  const [shownId, setShownId] = useState(null);
  useEffect(() => {
    if (!open || !programId) return;
    let active = true;
    setVersions(undefined);
    loadProgramVersions(programId).then(v => active && setVersions(withDiffs(v).reverse()), () => active && setVersions(null));
    return () => { active = false; };
  }, [open, programId]);

  return (
    <Sheet open={open} onClose={onClose} title="Storico modifiche" wide>
      <p className="muted pv-intro">Ogni volta che salvi la scheda resta qui com'era: cosa è cambiato e quando, anche le piccole variazioni.</p>
      {versions === undefined && <p className="muted">Caricamento…</p>}
      {versions === null && <div className="notice error">Non riesco a leggere lo storico. Riprova.</div>}
      {versions?.length === 0 && <p className="muted">Nessuna versione salvata: lo storico parte dal prossimo salvataggio.</p>}
      {versions?.length > 0 && (
        <ol className="pv-list">
          {versions.map(v => {
            const first = v.diff.first;
            return (
              <li key={v.id} className="pv-version">
                <div className="pv-head">
                  <span className="pv-when">{when(v.saved_at)}</span>
                  <strong>{first ? "Prima versione" : v.count ? `${v.count} ${v.count === 1 ? "modifica" : "modifiche"}` : "Nessuna differenza"}</strong>
                  {(v.note || v.author?.full_name) && <small className="muted">{[v.note, v.author?.full_name && `salvata da ${v.author.full_name}`].filter(Boolean).join(" · ")}</small>}
                </div>
                {v.diff.program.length > 0 && <ul className="pv-changes">{v.diff.program.map((c, i) => <Change key={i} c={c} />)}</ul>}
                {v.diff.sessions.map(s => (
                  <div key={s.name} className="pv-session">
                    <span className="ios-sub">{s.name}</span>
                    <ul className="pv-items">{s.items.map((it, i) => <Item key={i} it={it} />)}</ul>
                  </div>
                ))}
                <button type="button" className="btn link" aria-expanded={shownId === v.id} onClick={() => setShownId(shownId === v.id ? null : v.id)}>
                  {shownId === v.id ? "Nascondi la scheda" : "Com'era la scheda"}<ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" className={shownId === v.id ? "rot" : ""} />
                </button>
                {shownId === v.id && <Snapshot snap={v.snapshot} />}
              </li>
            );
          })}
        </ol>
      )}
    </Sheet>
  );
}
