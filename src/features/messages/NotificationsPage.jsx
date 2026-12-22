import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import Band from "../../ui/Band.jsx";
import SwipeRow from "../../ui/SwipeRow.jsx";
import { MailCheck, MailOpen } from "lucide-react";

const when = iso => new Date(iso).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// Elenco delle notifiche: un tocco apre la pagina collegata e segna come letta.
export default function NotificationsPage() {
  const actor = useActor();
  const navigate = useNavigate();
  const [items, setItems] = useState(null);

  const load = () => supabase.from("notifications").select("*").eq("recipient_id", actor.id)
    .order("created_at", { ascending: false }).limit(100).then(({ data }) => setItems(data || []));
  useEffect(() => { load(); }, [actor.id]);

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

  return (
    <section className="hf-page hf-flow">
      <Band back={actor.role === "athlete" ? { to: "/", label: "Indietro", fromAnywhere: true } : undefined} eyebrow={unread ? `${unread} da leggere` : "Tutto letto"} title="Notifiche"
        actions={unread > 0 && !actor.assisting && <button type="button" className="btn sm on-band" onClick={readAll}>Segna come lette</button>} />
      {items === null && <p className="muted">Caricamento…</p>}
      {items?.length === 0 && <div className="hf-card empty-note"><strong>Nessuna notifica</strong><p className="muted">Qui arrivano i messaggi e i cambi di scheda e dieta del coach.</p></div>}
      {items?.length > 0 && (
        <ul className="lines">
          {items.map(n => (
            <li key={n.id} className={`convo swipe-li${n.read_at ? "" : " unread"}`}>
              <SwipeRow disabled={actor.assisting} menuLabel={`Azioni per ${n.title}`} actions={[
                { label: n.read_at ? "Da leggere" : "Letta", icon: n.read_at ? MailOpen : MailCheck, tone: "accent", onSelect: () => toggleRead(n) },
              ]}>
              <button type="button" onClick={() => open(n)}>
                <span aria-hidden="true" className="unread-dot" />
                <span className="convo-text">
                  <span className="convo-name">{n.title}{n.read_at ? "" : <span className="sr-only"> (non letta)</span>}</span>
                  {n.body && <span className={`muted convo-last${n.kind === "notice" ? " full" : ""}`}>{n.body}</span>}
                </span>
                <span className="muted num convo-time">{when(n.created_at)}</span>
              </button>
              </SwipeRow>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
