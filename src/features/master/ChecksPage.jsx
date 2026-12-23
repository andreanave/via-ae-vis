import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { checkRows } from "../../lib/masterConsole.js";
import { Confirm, Notice, Panel, useAction } from "./parts.jsx";
import { fixCheck } from "./masterApi.js";

const GROUPS = [["Da sistemare", ["high", "mid"]], ["Da tenere d'occhio", ["low"]]];

// Controlli: le incoerenze che la piattaforma trova da sola. Se la soluzione è una sola c'è il pulsante,
// altrimenti si apre la scheda dove decidere.
export default function ChecksPage({ data, onChanged }) {
  const navigate = useNavigate();
  const { busy, notice, setNotice, run } = useAction(onChanged);
  const [asking, setAsking] = useState(null); // id della riga
  if (!data.checks) return <div className="notice warning" role="status">I controlli non rispondono. Riprova tra poco con «Ricontrolla».</div>;
  const rows = checkRows(data.checks, data);
  const fix = r => { setAsking(null); run(() => fixCheck(r.kind, r.fixId), `Fatto: ${r.title.toLowerCase()}, sistemato.`); };

  return (
    <>
      <Notice notice={notice} />
      {rows.length === 0 && <Panel><p className="gx-fine"><CheckCircle2 size={18} strokeWidth={1.75} aria-hidden="true" />Tutto torna: accessi, coach, studi, inviti e registrazioni.</p></Panel>}
      {GROUPS.map(([title, levels]) => {
        const list = rows.filter(r => levels.includes(r.level));
        if (!list.length) return null;
        return (
          <Panel key={title} title={title} aside={<span className="muted num">{list.length}</span>}>
            <ul className="gx-list">
              {list.map(r => (
                <li key={r.id} className="gx-check-row">
                  <div className={`gx-row still ${r.level}`}>
                    {r.level === "low" ? <Info size={18} strokeWidth={1.75} aria-hidden="true" /> : <AlertTriangle size={18} strokeWidth={1.75} aria-hidden="true" />}
                    <span><strong>{r.title}{r.who && `: ${r.who}`}</strong><small>{r.text}</small></span>
                    <span className="gx-acts">
                      {r.to && <button type="button" className="btn ghost sm" onClick={() => navigate(`/gestione/${r.to}`)}>{r.open}</button>}
                      {r.fix && <button type="button" className="btn secondary sm" disabled={busy} onClick={() => { if (r.ask) { setNotice(null); setAsking(r.id); } else fix(r); }}>{r.fix}</button>}
                    </span>
                  </div>
                  {asking === r.id && <Confirm yes={r.fix} busy={busy} onYes={() => fix(r)} onNo={() => setAsking(null)}>{r.ask}</Confirm>}
                </li>
              ))}
            </ul>
          </Panel>
        );
      })}
    </>
  );
}
