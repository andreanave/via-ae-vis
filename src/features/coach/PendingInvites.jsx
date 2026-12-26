import { useState } from "react";
import { Copy, RefreshCw, Trash2 } from "lucide-react";
import Menu from "../../ui/Menu.jsx";
import { inviteLink } from "../../lib/format.js";
import { daysUntil } from "../../lib/overview.js";
import { rpcErrorMessage } from "../../lib/rpcErrors.js";
import { removeInvite, renewAthleteInvite } from "./invitesApi.js";

const left = iso => { const d = daysUntil(iso); return d <= 0 ? "Scaduto" : d === 1 ? "Scade domani" : `Ancora ${d} giorni`; };

// Inviti non ancora accettati: si ricopia il link, si rinnova o si toglie.
export default function PendingInvites({ invites, coaches, onChanged }) {
  const [msg, setMsg] = useState(null); // { ok, text }
  if (!invites.length) return null;
  const run = async (fn, text) => { try { await fn(); setMsg({ ok: true, text }); onChanged(); } catch (err) { setMsg({ text: rpcErrorMessage(err) }); } };
  const coachOf = i => (coaches.length > 1 ? coaches.find(c => c.id === i.invited_by)?.full_name : "");
  return (
    <section className="invite-pending" aria-labelledby="inv-pending">
      <h3 id="inv-pending">Inviti in attesa</h3>
      {msg && <p className={msg.ok ? "muted" : "error"} role="status">{msg.text}</p>}
      <ul className="ios-group">
        {invites.map(i => {
          const name = i.full_name || i.email || "Link senza nome";
          return (
            <li key={i.id} className="ios-row">
              <span className="ios-label">{name}<small>{[i.open ? "Link aperto" : i.full_name && i.email, coachOf(i), left(i.expires_at)].filter(Boolean).join(" · ")}</small></span>
              <Menu label={`Azioni per l'invito: ${name}`} items={[
                { label: "Copia il link", icon: Copy, onSelect: () => run(() => navigator.clipboard.writeText(inviteLink(i.token)), "Link copiato.") },
                { label: "Rinnova per 7 giorni", icon: RefreshCw, onSelect: () => run(() => renewAthleteInvite(i.id), "Rinnovato: lo stesso link vale altri 7 giorni.") },
                "-",
                { label: "Togli l'invito", icon: Trash2, danger: true, onSelect: () => run(() => removeInvite(i.id), "Invito tolto: il link non funziona più.") },
              ]} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
