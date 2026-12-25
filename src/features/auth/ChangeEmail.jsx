import { useState } from "react";
import { supabase } from "../../lib/supabase.js";
import { appUrl } from "../../lib/format.js";
import { cleanEmail, isEmail, isTestEmail } from "../../lib/address.js";
import { useAuth } from "./AuthProvider.jsx";
import { authErrorMessage } from "./authErrors.js";

// Cambio dell'e-mail con cui si entra: l'account e lo storico restano gli stessi. Vale solo dopo la conferma da tutti e due
// gli indirizzi, quindi chi trova il telefono sbloccato non può portarsi via l'account.
export default function ChangeEmail() {
  const { user } = useAuth();
  const [mail, setMail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");
  const next = cleanEmail(mail);

  const submit = async event => {
    event.preventDefault();
    setError(""); setSent("");
    if (!isEmail(next)) { setError("Questo indirizzo non è valido. Controlla come l'hai scritto."); return; }
    if (next === user.email?.toLowerCase()) { setError("È già l'e-mail con cui entri."); return; }
    setBusy(true);
    const { error: err } = await supabase.auth.updateUser({ email: next }, { emailRedirectTo: appUrl() });
    setBusy(false);
    if (err) { setError(err.code === "email_exists" ? "Questa e-mail è già di un altro account." : authErrorMessage(err)); return; }
    setSent(next); setMail("");
  };

  return (
    <form className="hf-card stack" onSubmit={submit} noValidate>
      <strong>Cambia e-mail</strong>
      {isTestEmail(user.email) ? (
        <p className="muted">Questo è un account di prova. Per passare alla tua e-mail chiedi il link di attivazione a chi gestisce l'app: ritrovi tutti i tuoi dati.</p>
      ) : (
        <>
          {error && <div className="notice error" role="alert">{error}</div>}
          {sent && <div className="notice success" role="status">Ti abbiamo scritto a {user.email} e a {sent}. Sono due e-mail diverse: apri il link di tutte e due. Valgono solo le ultime ricevute, e fino ad allora entri con l'e-mail di prima.</div>}
          <div className="field">
            <label htmlFor="acc-mail">Nuova e-mail</label>
            <input id="acc-mail" className="input" type="email" inputMode="email" autoComplete="email" value={mail} onChange={e => setMail(e.target.value)} />
          </div>
          <button className="btn secondary block" type="submit" disabled={busy || !next}>{busy ? "Attendi…" : "Manda le conferme"}</button>
        </>
      )}
    </form>
  );
}
