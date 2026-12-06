import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { connectionRows, since } from "../../lib/masterConsole.js";

const DOT = { ok: "Attivo", idle: "Fermo", off: "—" };

// Collegamenti: salute dell'invio avvisi, poi per ogni persona push, Telegram, calendario e app salute,
// e i gruppi Telegram delle coppie coach-atleta. Solo stati e date: nessun codice né dato di salute.
export default function ConnectionsPanel({ data, selfId, onOpen, onRefresh }) {
  const [refreshing, setRefreshing] = useState(false);
  const s = data.system || {};
  const cron = s.cron;
  const names = Object.fromEntries(data.people.map(p => [p.id, p.full_name || "Senza nome"]));
  const late = (s.alerts_late || 0) + (s.supplements_late || 0) + (s.rest_late || 0);
  const cronText = !cron ? "Non attivo (pg_cron assente o lavoro non programmato)"
    : cron.active === false ? "Programmato ma spento"
    : `Attivo, ogni ${cron.schedule === "10 seconds" ? "10 secondi" : cron.schedule}${cron.last_end ? ` · ultimo giro ${new Date(cron.last_end).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}${cron.last_status && cron.last_status !== "succeeded" ? ` (${cron.last_status})` : ""}` : ""}`;
  const cronOk = cron && cron.active !== false && (!cron.last_status || cron.last_status === "succeeded");

  const people = data.people.filter(p => p.id !== selfId || data.connections[p.id]);
  const activeLinks = data.links.filter(l => l.status === "active");
  const refresh = async () => { setRefreshing(true); await onRefresh(); setRefreshing(false); };

  return (
    <div className="stack">
      <section className="stack" aria-labelledby="cx-system">
        <div className="section-head">
          <h2 id="cx-system" className="eyebrow">Invio degli avvisi</h2>
          <button type="button" className="btn ghost sm" onClick={refresh} disabled={refreshing}>
            <RefreshCw size={16} strokeWidth={1.5} aria-hidden="true" />{refreshing ? "Aggiorno…" : "Aggiorna"}
          </button>
        </div>
        <ul className="lines conn-status">
          <li className="conn-status-row">
            <span className="convo-text"><span>Invio automatico</span><span className="muted hint">{cronText}</span></span>
            <span className={`state-pill ${cronOk ? "ok" : "bad"}`}>{cronOk ? "Ok" : "Da controllare"}</span>
          </li>
          <li className="conn-status-row">
            <span className="convo-text"><span>Coda</span>
              <span className="muted hint">{late ? `${s.alerts_late || 0} avvisi, ${s.supplements_late || 0} integratori e ${s.rest_late || 0} fine recupero in ritardo` : "Nessun avviso in ritardo"}</span></span>
            <span className={`state-pill ${late ? "bad" : "ok"}`}>{late ? late : "Ok"}</span>
          </li>
          <li className="conn-status-row">
            <span className="convo-text"><span>Ultime 24 ore</span>
              <span className="muted hint">{s.alerts_sent_24h || 0} avvisi e {s.supplements_sent_24h || 0} promemoria integratori inviati · {s.health_samples_24h || 0} dati dalle app salute</span></span>
          </li>
          <li className="conn-status-row">
            <span className="convo-text"><span>In totale</span>
              <span className="muted hint">{s.push_devices || 0} dispositivi con le push ({s.push_ok_24h || 0} raggiunti nelle ultime 24 ore) · {s.telegram_users || 0} Telegram personali · {s.telegram_groups || 0} {s.telegram_groups === 1 ? "gruppo" : "gruppi"} · {s.calendar_users || 0} calendari · {s.health_users || 0} app salute</span></span>
          </li>
        </ul>
      </section>

      <section className="stack" aria-labelledby="cx-people">
        <h2 id="cx-people" className="eyebrow">Per persona</h2>
        <div className="table-scroll">
          <table className="conn-table">
            <thead>
              <tr><th scope="col">Persona</th><th scope="col">Push</th><th scope="col">Telegram</th><th scope="col">Calendario</th><th scope="col">Salute</th></tr>
            </thead>
            <tbody>
              {people.map(p => {
                const rows = Object.fromEntries(connectionRows(data.connections[p.id]).map(r => [r.key, r]));
                return (
                  <tr key={p.id}>
                    <th scope="row"><button type="button" className="btn link" onClick={() => onOpen(p.id)}>{p.full_name || "Senza nome"}</button></th>
                    {["push", "telegram", "calendar", "health"].map(k => (
                      <td key={k} title={rows[k]?.detail}><span className={`state-pill ${rows[k]?.state || "off"}`}>{DOT[rows[k]?.state || "off"]}</span></td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="muted hint">"Fermo" vuol dire collegato ma senza attività da qualche giorno: di solito va rifatto il collegamento dal telefono della persona.</p>
      </section>

      <section className="stack" aria-labelledby="cx-groups">
        <h2 id="cx-groups" className="eyebrow">Gruppi Telegram coach-atleta</h2>
        {activeLinks.length === 0 ? <p className="muted hint">Nessuna coppia attiva.</p> : (
          <ul className="lines conn-status">
            {activeLinks.map(l => {
              const g = data.groups.find(x => x.care_link_id === l.id);
              return (
                <li key={l.id} className="conn-status-row">
                  <span className="convo-text">
                    <span>{names[l.professional_id]} · {names[l.athlete_id]}</span>
                    <span className="muted hint">{g?.linked_at ? `${g.title || "Gruppo"} · collegato ${since(g.linked_at)}` : "Nessun gruppo collegato"}</span>
                  </span>
                  <span className={`state-pill ${g?.linked_at ? "ok" : "off"}`}>{g?.linked_at ? "Attivo" : "—"}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
