import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useActor } from "../../lib/assist.jsx";
import { cleanEmail, isEmail } from "../../lib/address.js";
import { MODULE_LABELS, appUrl, inviteLink } from "../../lib/format.js";
import { controllerIncomplete } from "../../lib/privacyNotice.js";
import { rpcErrorMessage } from "../../lib/rpcErrors.js";
import { loadMyStudio } from "../practice/practiceApi.js";
import { loadController } from "../privacy/privacyApi.js";
import { Choice } from "../practice/fields.jsx";
import PendingInvites from "./PendingInvites.jsx";
import { inviteAthlete, loadPendingInvites, loadStudioCoaches } from "./invitesApi.js";

// Invita un atleta con la sua e-mail o con un link aperto, da mandare su WhatsApp, Telegram o per e-mail.
// Il titolare può affidarlo a un collega dello studio.
export default function InviteForm({ onDone, cancel = true }) {
  const actor = useActor();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [modules, setModules] = useState(["training", "checkin"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false); // link aperto: l'e-mail la scrive l'atleta
  const [coaches, setCoaches] = useState([]);
  const [coach, setCoach] = useState(actor.id);
  const [pending, setPending] = useState([]);
  const [noData, setNoData] = useState(false); // lo studio non ha ancora scritto chi è il titolare dei dati
  const loadPending = useCallback(ids => loadPendingInvites(ids).then(setPending).catch(() => {}), []);
  const ids = coaches.length ? coaches.map(c => c.id) : [actor.id];
  useEffect(() => {
    let active = true;
    loadStudioCoaches().catch(() => []).then(list => { if (active) { setCoaches(list || []); loadPending(list?.length ? list.map(c => c.id) : [actor.id]); } });
    loadMyStudio(actor.id).then(async s => { if (s?.owner) { const c = await loadController(s.id); if (active) setNoData(controllerIncomplete(c)); } }).catch(() => {});
    return () => { active = false; };
  }, [actor.id, loadPending]);

  const toggle = m => setModules(cur => (cur.includes(m) ? cur.filter(x => x !== m) : [...cur, m]));
  const address = cleanEmail(email);

  const submit = async event => {
    event.preventDefault();
    if (!open && !isEmail(address)) { setError("Controlla l'indirizzo e-mail."); return; }
    if (modules.length === 0) { setError("Scegli almeno un'area da seguire."); return; }
    setBusy(true); setError("");
    try {
      setLink(inviteLink(await inviteAthlete({ coach, email: open ? "" : address, name: fullName.trim(), modules })));
      loadPending(ids);
    } catch (err) { setError(rpcErrorMessage(err)); }
    setBusy(false);
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); } catch { setCopied(false); }
  };
  const share = () => navigator.share?.({ title: "Invito", text: `Ciao ${fullName}, dopo la registrazione l'app è sempre su ${appUrl()}\nEcco il tuo invito:`, url: link });

  if (link) {
    return (
      <div className="invite-form">
        <span className="eyebrow">Invito pronto</span>
        <h2>Manda il link</h2>
        <p className="muted">Manda questo link a {fullName || (open ? "chi vuoi invitare" : address)}. Vale 7 giorni{open ? " e per una persona sola: chi lo apre per primo e si registra diventa tuo atleta" : ""}.</p>
        <input className="input num link-box" readOnly value={link} onFocus={e => e.target.select()} aria-label="Link d'invito" />
        <div className="actions">
          <button className="btn" type="button" onClick={copy}>{copied ? "Copiato" : "Copia il link"}</button>
          {navigator.share && <button className="btn secondary" type="button" onClick={share}>Condividi</button>}
          <button className="btn ghost" type="button" onClick={onDone}>Chiudi</button>
        </div>
      </div>
    );
  }

  return (
    <>
    <form className="invite-form" onSubmit={submit} noValidate>
      <h2>Invita un atleta</h2>
      {noData && <div className="notice">Prima di invitare atleti nuovi scrivi chi risponde dei loro dati: <Link to="/metodo?sez=privacy">completa i dati dello studio</Link>.</div>}
      {error && <div className="notice error" role="alert">{error}</div>}
      <Choice label="Come lo inviti" value={open ? "link" : "mail"} onChange={v => { setOpen(v === "link"); setError(""); }} options={[["mail", "Con la sua e-mail"], ["link", "Con un link"]]} />
      {open && <p className="muted">Se non conosci la sua e-mail: la scrive lui quando si registra.</p>}
      <div className="field">
        <label htmlFor="inv-name">Nome e cognome{open ? " (facoltativo)" : ""}</label>
        <input id="inv-name" className="input" value={fullName} onChange={e => setFullName(e.target.value)} />
      </div>
      {!open && <div className="field">
        <label htmlFor="inv-email">E-mail</label>
        <input id="inv-email" className="input" type="email" inputMode="email" value={email} onChange={e => setEmail(e.target.value)} />
      </div>}
      {coaches.length > 1 && (
        <div className="field">
          <label htmlFor="inv-coach">Coach che lo segue</label>
          <select id="inv-coach" className="input" value={coach} onChange={e => setCoach(e.target.value)}>
            {coaches.map(c => <option key={c.id} value={c.id}>{c.full_name || "Senza nome"}</option>)}
          </select>
        </div>
      )}
        <p className="muted">Si entra dai 16 anni. Se l'atleta ha meno di 18 anni ne risponde lo studio: accordati prima con i genitori.</p>
        <fieldset className="field checks">
          <legend>Aree da seguire</legend>
          {Object.entries(MODULE_LABELS).map(([key, label]) => (
            <label key={key}>
              <input type="checkbox" className="check" checked={modules.includes(key)} onChange={() => toggle(key)} />
              {label}
            </label>
          ))}
        </fieldset>
      <div className="actions">
        <button className="btn" type="submit" disabled={busy || (!open && !email)}>{busy ? "Attendi…" : "Crea l'invito"}</button>
        {cancel && <button className="btn ghost" type="button" onClick={onDone}>Annulla</button>}
      </div>
    </form>
    <PendingInvites invites={pending} coaches={coaches} onChanged={() => loadPending(ids)} />
    </>
  );
}
