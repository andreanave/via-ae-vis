import { useState } from "react";
import { supabase } from "../../lib/supabase.js";
import { verifyCode } from "../../lib/mfa.js";
import { useAuth } from "./AuthProvider.jsx";
import { authErrorMessage } from "./authErrors.js";
import CodeField from "./CodeField.jsx";

// Dopo la password, per chi ha attivato il codice dal telefono.
export default function MfaPage() {
  const { signOut } = useAuth();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async event => {
    event.preventDefault();
    setBusy(true); setError("");
    const err = await verifyCode(supabase, code);
    if (err) { setBusy(false); setCode(""); setError(authErrorMessage(err)); return; }
    // Profilo, marchio e studio erano stati chiesti senza il codice: si riparte da capo.
    window.location.reload();
  };

  return (
    <main className="center">
      <form className="auth-page" onSubmit={submit} noValidate>
        <h1>Scrivi il codice</h1>
        <p className="muted">Apri l'app dei codici sul telefono (per esempio Password dell'iPhone o Google Authenticator) e copia le sei cifre di questa app.</p>
        {error && <div className="notice error" role="alert">{error}</div>}
        <CodeField id="mfa-code" value={code} onChange={setCode} autoFocus />
        <button className="btn lg block" type="submit" disabled={busy || code.length !== 6}>{busy ? "Controllo…" : "Entra"}</button>
        <button className="btn ghost block" type="button" onClick={signOut}>Esci</button>
        <p className="muted auth-foot">Hai cambiato telefono? Chi gestisce l'app può togliere il codice e farti rientrare.</p>
      </form>
    </main>
  );
}
