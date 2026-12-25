import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabase.js";
import { isAlone } from "../../lib/soloState.js";
import { useActor } from "../../lib/assist.jsx";
import { CATEGORY_ICONS, categoryOf, groupByDay } from "../../lib/notificationKinds.js";
import Band from "../../ui/Band.jsx";
import SwipeRow from "../../ui/SwipeRow.jsx";
import { CheckCheck, MailCheck, MailOpen, Settings } from "lucide-react";

const time = iso => new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });

// Elenco delle notifiche divise per giorno: un tocco apre la pagina collegata e segna come letta.
export default function NotificationsPage() {
  const actor = useActor();
  const navigate = useNavigate();
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);
  const [only, setOnly] = useState(false); // solo da leggere

  const load = () => supabase.from("notifications").select("*").eq("recipient_id", actor.id)
    .order("created_at", { ascending: false }).limit(100)
    .then(({ data, error }) => { setFailed(Boolean(error)); setItems(cur => data || cur || []); });
  useEffect(() => { load(); }, [actor.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = async n => {
    if (!n.read_at && !actor.assisting) await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id);
    // Gli avvisi della piattaforma si leggono qui per intero: non portano a un'altra pagina.
    if (n.kind === "notice") { load(); return; }
    navigate(n.link || "/");
  };
  const readAll = async () => {
    await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("recipient_id", actor.id).is("read_at", null);
    load();
  };
  const toggleRead = async n => {
    const read_at = n.read_at ? null : new Date().toISOString();
    setItems(cur => cur.map(x => (x.id === n.id ? { ...x, read_at } : x)));
    await supabase.from("notifications").update({ read_at }).eq("id", n.id);
  };
  const unread = (items || []).filter(n => !n.read_at).length;
  const days = groupByDay(only ? items.filter(n => !n.read_at) : items);

  return (
    <section className="hf-page hf-flow nt-page">
      <Band back={actor.role === "athlete" ? { to: "/", label: "Indietro", fromAnywhere: true } : undefined} eyebrow={unread ? `${unread} da leggere` : "Tutto letto"} title="Notifiche"
        actions={<Link to="/notifiche/impostazioni" className="btn sm on-band"><Settings size={18} strokeWidth={1.75} aria-hidden="true" />Imposta</Link>} />
      {items?.length > 0 && (
        <div className="nt-tools">
          <div className="seg" role="radiogroup" aria-label="Quali notifiche">
            {[[false, "Tutte"], [true, unread ? `Da leggere (${unread})` : "Da leggere"]].map(([v, label]) => (
              <button key={label} type="button" role="radio" className="seg-btn" aria-checked={only === v} aria-selected={only === v} onClick={() => setOnly(v)}>{label}</button>
            ))}
          </div>
          {unread > 0 && !actor.assisting && <button type="button" className="btn link" onClick={readAll}><CheckCheck size={18} strokeWidth={1.75} aria-hidden="true" />Segna tutte lette</button>}
        </div>
      )}
      {items === null && <p className="muted">Caricamento…</p>}
      {failed && <div className="notice error" role="alert">Non riesco ad aggiornare le notifiche. Controlla la connessione.</div>}
      {items?.length === 0 && !failed && <div className="hf-card empty-note"><strong>Nessuna notifica</strong><p className="muted">{isAlone() ? "Qui arrivano promemoria e avvisi dell'app." : actor.role === "athlete" ? "Qui arrivano i messaggi e i cambi di scheda e dieta del coach." : "Qui arrivano i messaggi, i check-in e le note dei tuoi atleti."}</p></div>}
      {items?.length > 0 && !days.length && <div className="hf-card empty-note"><strong>Hai letto tutto</strong></div>}
      {days.map(day => (
        <section key={day.key} className="nt-day" aria-labelledby={`nt-${day.key}`}>
          <h2 id={`nt-${day.key}`} className="ios-header">{day.label}</h2>
          <ul className="lines nt-list">
            {day.items.map(n => {
              const cat = categoryOf(n);
              const Icon = CATEGORY_ICONS[cat] || CATEGORY_ICONS.altro;
              return (
                <li key={n.id} className={`convo swipe-li${n.read_at ? "" : " unread"}`}>
                  <SwipeRow disabled={actor.assisting} menuLabel={`Azioni per ${n.title}`} actions={[
                    { label: n.read_at ? "Da leggere" : "Letta", icon: n.read_at ? MailOpen : MailCheck, tone: "accent", onSelect: () => toggleRead(n) },
                  ]}>
                    <button type="button" className="nt-item" onClick={() => open(n)}>
                      <span className={`nt-icon c-${cat}`} aria-hidden="true"><Icon size={18} strokeWidth={1.75} /></span>
                      <span className="convo-text">
                        <span className="convo-name">{n.title}{n.read_at ? "" : <span className="sr-only"> (non letta)</span>}</span>
                        {n.body && <span className={`muted convo-last${n.kind === "notice" ? " full" : ""}`}>{n.body}</span>}
                      </span>
                      <span className="nt-when"><span className="muted num">{time(n.created_at)}</span><i className="unread-dot" aria-hidden="true" /></span>
                    </button>
                  </SwipeRow>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </section>
  );
}
