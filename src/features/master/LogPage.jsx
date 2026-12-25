import { useEffect, useMemo, useState } from "react";
import { ChevronRight, SlidersHorizontal } from "lucide-react";
import { LOG_GROUPS, logText } from "../../lib/masterConsole.js";
import FilterMenu from "../../ui/FilterMenu.jsx";
import { Panel } from "./parts.jsx";
import { LOG_PAGE, loadLog } from "./masterApi.js";

const dayOf = iso => new Date(iso).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
const time = iso => new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });

// Registro: cosa è stato fatto dalla Gestione, giorno per giorno. Si scrive da solo e non si può modificare.
export default function LogPage({ onOpen, data }) {
  const [group, setGroup] = useState("all");
  const [rows, setRows] = useState(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const actions = LOG_GROUPS.find(([k]) => k === group)[2];
  const known = useMemo(() => new Set(data.people.map(p => p.id)), [data.people]);

  useEffect(() => {
    let active = true;
    setRows(null); setError("");
    loadLog({ actions }).then(r => { if (active) { setRows(r); setMore(r.length === LOG_PAGE); } })
      .catch(() => { if (active) { setRows([]); setError("Non riesco a leggere il registro. Riprova tra poco."); } });
    return () => { active = false; };
  }, [group]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadMore = () => loadLog({ actions, before: rows[rows.length - 1].id })
    .then(r => { setRows([...rows, ...r]); setMore(r.length === LOG_PAGE); }).catch(() => setError("Non riesco a leggere il registro. Riprova tra poco."));

  const days = [];
  for (const r of rows || []) {
    const d = dayOf(r.at);
    if (days[days.length - 1]?.d !== d) days.push({ d, rows: [] });
    days[days.length - 1].rows.push(r);
  }
  return (
    <>
      <div className="desk-tools">
        <FilterMenu label="Quali operazioni" icon={SlidersHorizontal} anyLabel="Tutte le operazioni" value={group === "all" ? "" : group} onChange={v => setGroup(v || "all")}
          options={LOG_GROUPS.filter(([k]) => k !== "all").map(([value, label]) => ({ value, label }))} />
      </div>
      {error && <div className="notice error" role="alert">{error}</div>}
      {rows === null && <p className="muted">Caricamento…</p>}
      {rows?.length === 0 && !error && <p className="muted dt-empty">Nessuna operazione{group === "all" ? " ancora registrata" : " di questo tipo"}.</p>}
      {days.map(({ d, rows: list }) => (
        <Panel key={d} title={d} className="gx-day">
          <ul className="gx-list">
            {list.map(r => (
              <li key={r.id} className={known.has(r.target_id) ? undefined : "gx-row still"}>
                {known.has(r.target_id) ? (
                  <button type="button" className="gx-row" onClick={() => onOpen(r.target_id)}>
                    <time className="muted num">{time(r.at)}</time><span>{logText(r)}</span><ChevronRight size={17} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                ) : <><time className="muted num">{time(r.at)}</time><span>{logText(r)}</span></>}
              </li>
            ))}
          </ul>
        </Panel>
      ))}
      {more && <button type="button" className="btn secondary gx-start" onClick={loadMore}>Mostra le precedenti</button>}
    </>
  );
}
