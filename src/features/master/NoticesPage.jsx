import { useEffect, useState } from "react";
import { audienceText } from "../../lib/masterConsole.js";
import { Confirm, Notice, Panel, useAction } from "./parts.jsx";
import { loadNotices, sendNotice } from "./masterApi.js";

const TO = [["all", "Tutti"], ["professional", "Solo i coach"], ["athlete", "Solo gli atleti"]];
const when = iso => new Date(iso).toLocaleString("it-IT", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

// Avvisi della piattaforma: arrivano nelle notifiche dell'app (e su telefono o Telegram a chi li ha attivi).
export default function NoticesPage({ data, selfId }) {
  const [list, setList] = useState(null);
  const [form, setForm] = useState({ title: "", body: "", audience: "all" });
  const [asking, setAsking] = useState(false);
  const load = () => loadNotices().then(setList).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  const { busy, notice, run } = useAction(load);
  const people = data.people.filter(p => p.id !== selfId && !p.is_master && !p.is_demo && !p.suspended_at && (form.audience === "all" || p.role === form.audience)).length;
  const ready = form.title.trim() && form.body.trim();
  const send = async () => {
    setAsking(false);
    const n = await run(() => sendNotice(form), out => `Avviso mandato a ${out} ${out === 1 ? "persona" : "persone"}.`);
    if (n !== undefined) setForm({ title: "", body: "", audience: form.audience });
  };
  return (
    <div className="gx-two even">
      <Panel title="Nuovo avviso" id="nt-new">
        <form className="gx-form" onSubmit={e => { e.preventDefault(); if (ready) setAsking(true); }}>
          <Notice notice={notice} />
          <div className="field"><span id="nt-to">A chi</span>
            <div className="gx-chips" role="group" aria-labelledby="nt-to">
              {TO.map(([k, t]) => <button key={k} type="button" className="chip" aria-pressed={form.audience === k} onClick={() => setForm({ ...form, audience: k })}>{t}</button>)}
            </div>
          </div>
          <label className="field"><span>Titolo</span><input className="input" maxLength={80} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} /></label>
          <label className="field"><span>Testo</span><textarea className="input" rows={6} maxLength={1000} value={form.body} onChange={e => setForm({ ...form, body: e.target.value })} /></label>
          {asking
            ? <Confirm yes="Manda" busy={busy} onYes={send} onNo={() => setAsking(false)}>Mandare l'avviso a {people} {people === 1 ? "persona" : "persone"}? Dopo l'invio non si può ritirare.</Confirm>
            : <button className="btn gx-start" disabled={!ready || busy || !people}>{busy ? "Mando…" : `Manda a ${people} ${people === 1 ? "persona" : "persone"}`}</button>}
        </form>
      </Panel>
      <Panel title="Già mandati" id="nt-old">
        {list === null ? <p className="muted">Caricamento…</p> : list.length === 0 ? <p className="muted">Ancora nessun avviso.</p> : (
          <ul className="gx-list">
            {list.map(n => (
              <li key={n.id} className="gx-note">
                <strong>{n.title}</strong><p>{n.body}</p>
                <small className="muted">{when(n.created_at)}, a {audienceText(n.audience)}. Letto da {n.reads} su {n.recipients}.</small>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
