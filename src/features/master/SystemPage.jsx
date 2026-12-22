import { BUCKET_LABEL, JOB_LABEL, connectionRows, scheduleText, since, sizeText, usageRows } from "../../lib/masterConsole.js";
import DataTable from "../../ui/desk/DataTable.jsx";
import { Facts, Panel, PersonCell, Pill, nameMap } from "./parts.jsx";

const STATE = { ok: "Attivo", idle: "Fermo", off: "No" };

// Stato del sistema: invio degli avvisi, lavori automatici, spazio usato e collegamenti di ogni persona.
// Solo stati, date e misure: nessun codice né dato di salute.
export default function SystemPage({ data, selfId, onOpen }) {
  const s = data.system || {};
  const names = nameMap(data.people);
  const late = (s.alerts_late || 0) + (s.supplements_late || 0) + (s.rest_late || 0);
  const cronOk = s.cron && s.cron.active !== false && (!s.cron.last_status || s.cron.last_status === "succeeded");
  const jobs = data.usage?.jobs || [];
  const files = data.usage?.files || [];
  const people = data.people.filter(p => !p.is_demo && !p.suspended_at && (p.id !== selfId || data.connections[p.id])).map(p => ({
    id: p.id, p, by: Object.fromEntries(connectionRows(data.connections[p.id]).map(r => [r.key, r])),
  }));
  const pairs = data.links.filter(l => l.status === "active" && !data.people.find(p => p.id === l.athlete_id)?.is_demo);
  const linked = pairs.filter(l => data.groups.some(g => g.care_link_id === l.id && g.linked_at));
  const cell = (r, k) => { const c = r.by[k]; return <Pill tone={c?.state || "off"} title={c?.detail}>{STATE[c?.state || "off"]}</Pill>; };

  return (
    <>
      <div className="gx-two even">
        <Panel title="Notifiche" id="sy-alerts" aside={<Pill tone={cronOk && !late ? "ok" : "bad"}>{cronOk && !late ? "Tutto bene" : "Da controllare"}</Pill>}>
          <Facts rows={[
            { label: "Invio automatico", value: !s.cron ? "Non attivo" : s.cron.active === false ? "Spento" : `Attivo${s.cron.last_end ? `, ultimo giro alle ${new Date(s.cron.last_end).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}` : ""}`, tone: cronOk ? undefined : "bad" },
            { label: "In ritardo", value: late ? `${s.alerts_late || 0} avvisi, ${s.supplements_late || 0} integratori, ${s.rest_late || 0} fine recupero` : "Niente", tone: late ? "bad" : undefined },
            { label: "Mandati nelle ultime 24 ore", value: `${s.alerts_sent_24h || 0} avvisi, ${s.supplements_sent_24h || 0} integratori` },
            { label: "Telefoni e computer iscritti", value: `${s.push_devices || 0}, raggiunti ${s.push_ok_24h || 0} nelle ultime 24 ore` },
            { label: "Telegram", value: `${s.telegram_users || 0} personali, ${s.telegram_groups || 0} ${s.telegram_groups === 1 ? "gruppo" : "gruppi"}` },
            { label: "Calendari collegati", value: s.calendar_users || 0 },
          ]} />
        </Panel>
        <Panel title="Spazio" id="sy-space">
          {!data.usage ? <p className="muted">Dato non disponibile.</p> : (
            <>
              {usageRows(data.usage).map(r => (
                <div key={r.key} className="gx-meter">
                  <span>{r.label}<strong className="num">{sizeText(r.used)} su {sizeText(r.max)}</strong></span>
                  <div role="meter" aria-label={r.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(r.share * 100))} className={r.share >= 0.9 ? "bad" : r.share >= 0.7 ? "idle" : ""}><i style={{ width: `${Math.min(100, Math.max(1, r.share * 100))}%` }} /></div>
                </div>
              ))}
              <Facts rows={files.map(f => ({ label: BUCKET_LABEL[f.bucket] || f.bucket, value: `${sizeText(Number(f.bytes))}, ${f.files} file` }))} />
              <p className="muted gx-tight">I limiti sono quelli del piano gratuito di Supabase.</p>
            </>
          )}
        </Panel>
      </div>
      {jobs.length > 0 && (
        <Panel title="Lavori automatici" id="sy-jobs" className="flush">
          <DataTable label="Lavori automatici" rows={jobs} rowKey={j => j.name}
            columns={[
              { key: "name", label: "Lavoro", render: j => <strong>{JOB_LABEL[j.name] || j.name}</strong> },
              { key: "when", label: "Quando", render: j => scheduleText(j.schedule) },
              { key: "last", label: "Ultima volta", render: j => (j.last_end ? new Date(j.last_end).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "Non ancora") },
              { key: "state", label: "Stato", render: j => jobPill(j) },
            ]}
            renderCard={j => <div className="gx-card"><span className="gx-cell"><strong>{JOB_LABEL[j.name] || j.name}</strong><small>{scheduleText(j.schedule)}</small></span>{jobPill(j)}</div>} />
        </Panel>
      )}
      <Panel title="Collegamenti di ogni persona" id="sy-people" className="flush">
        <DataTable label="Collegamenti" rows={people} onOpen={r => onOpen(r.id)} defaultSort={{ key: "name", dir: "asc" }}
          columns={[
            { key: "name", label: "Persona", sort: r => r.p.full_name, render: r => <PersonCell person={r.p} /> },
            ...[["push", "Notifiche push"], ["telegram", "Telegram"], ["calendar", "Calendario"]].map(([k, label]) => ({ key: k, label, sort: r => r.by[k]?.state || "off", render: r => cell(r, k) })),
          ]}
          renderCard={r => <button type="button" className="gx-card col" onClick={() => onOpen(r.id)}><PersonCell person={r.p} /><span className="gx-mini">{[["push", "Push"], ["telegram", "Telegram"], ["calendar", "Calendario"]].map(([k, t]) => <span key={k}>{t} {cell(r, k)}</span>)}</span></button>} />
      </Panel>
      <p className="muted gx-tight">«Fermo» vuol dire collegato ma senza attività da qualche giorno: di solito basta rifare il collegamento dal telefono della persona.</p>
      <details className="gx-more boxed">
        <summary>Gruppi Telegram di coach e atleta ({linked.length} su {pairs.length})</summary>
        <ul className="gx-list">
          {pairs.map(l => {
            const g = data.groups.find(x => x.care_link_id === l.id && x.linked_at);
            return <li key={l.id} className="gx-row still"><span>{names[l.professional_id]} e {names[l.athlete_id]}<small>{g ? `${g.title || "Gruppo"}, collegato ${since(g.linked_at)}` : "Nessun gruppo"}</small></span><Pill tone={g ? "ok" : "off"}>{g ? "Attivo" : "No"}</Pill></li>;
          })}
        </ul>
      </details>
    </>
  );
}
const jobPill = j => (j.active === false ? <Pill tone="bad">Spento</Pill> : j.last_status && j.last_status !== "succeeded" ? <Pill tone="bad">Non riuscito</Pill> : <Pill tone="ok">Attivo</Pill>);
