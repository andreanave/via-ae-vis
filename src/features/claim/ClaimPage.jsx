import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "../../lib/supabase.js";
import { flushOutbox } from "../../lib/outbox.js";
import { studioAddress } from "../../lib/address.js";
import { callName } from "../../lib/format.js";
import { rpcErrorMessage } from "../../lib/rpcErrors.js";
import BrandMark from "../../ui/BrandMark.jsx";

// Link di attivazione: chi usa già l'app sceglie la sua password e da lì entra con la sua e-mail.
// L'account resta lo stesso: dati, scheda, dieta e chat sono dove li ha lasciati.
export default function ClaimPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [claim, setClaim] = useState(undefined);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(null); // { email, signedIn }
  const mismatch = confirm.length > 0 && confirm !== password;

  useEffect(() => {
    supabase.rpc("claim_preview", { token }).then(({ data, error: err }) => {
      // Codice scritto male o riga che non c'è: «non trovato». Senza rete: «offline», per non dire che il link è sbagliato.
      if (err && !err.code) setClaim({ status: "offline" });
      else setClaim((!err && data?.[0]) || { status: "missing" });
    });
  }, [token]);

  const submit = async event => {
    event.preventDefault();
    if (password.length < 8) { setError("La password deve avere almeno 8 caratteri."); return; }
    if (mismatch) return;
    setBusy(true); setError("");
    // Prima parte quello che questo dispositivo aveva ancora da spedire.
    await Promise.race([flushOutbox(supabase).catch(() => 0), new Promise(ok => setTimeout(ok, 5000))]);
    const { data: email, error: err } = await supabase.rpc("claim_account", { token, new_password: password });
    if (err) { setBusy(false); setError(rpcErrorMessage(err)); return; }
    const { error: login } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    setDone({ email, signedIn: !login });
  };

  if (claim === undefined) return <main className="center muted">Caricamento…</main>;
  const problem = {
    missing: ["Link non trovato", "Forse è stato sostituito da uno più recente. Chiedi a chi te l'ha mandato."],
    expired: ["Link scaduto", "Vale 7 giorni. Chiedine uno nuovo: i tuoi dati non cambiano."],
    used: ["Link già usato", "Il tuo account è attivo: entra con la tua e-mail e la password che hai scelto."],
    offline: ["Sei senza rete", "Riapri il link quando torna la connessione."],
  }[claim.status];

  return (
    <main className="center">
      <div className="auth-page">
        <div className="auth-logo"><BrandMark variant="logo" brand={claim.brand_name ? claim : null} /></div>
        {done ? (
          <>
            <h1>Account attivo</h1>
            <p>Da ora entri con <strong>{done.email}</strong> e la password che hai scelto. Tutti i tuoi dati sono al loro posto.</p>
            {studioAddress(window.location.hostname)
              ? <p>L'app è sempre su <strong>{window.location.host}</strong>: salva questo indirizzo. Dopo l'accesso ti mostriamo come togliere la vecchia icona e mettere quella nuova.</p>
              : <p className="muted">Se usi l'app dall'icona sul telefono, aprila da lì ed entra di nuovo: quello che non aveva ancora spedito parte da solo.</p>}
            <button type="button" className="btn lg block" onClick={() => navigate("/", { replace: true })}>{done.signedIn ? "Vai all'app" : "Entra"}</button>
          </>
        ) : problem ? (
          <>
            <h1>{problem[0]}</h1>
            <p className="muted">{problem[1]}</p>
            <a className="btn block" href={import.meta.env.BASE_URL}>Vai all'accesso</a>
          </>
        ) : (
          <form onSubmit={submit} noValidate>
            <h1>{callName(claim.full_name) ? `Ciao ${callName(claim.full_name)}` : "Attiva il tuo account"}</h1>
            <p className="muted">Scegli la tua password. Poi entrerai con <strong>{claim.email}</strong> e ritroverai tutto quello che hai già registrato.</p>
            {error && <div className="notice error" role="alert">{error}</div>}
            <input type="email" name="username" autoComplete="username" value={claim.email} readOnly hidden />
            <div className="field">
              <label htmlFor="claim-pw">La tua password</label>
              <input id="claim-pw" className="input" type="password" autoComplete="new-password" aria-describedby="claim-hint" value={password} onChange={e => setPassword(e.target.value)} />
              <span id="claim-hint" className="muted hint">Almeno 8 caratteri.</span>
            </div>
            <div className={`field${mismatch ? " invalid" : ""}`}>
              <label htmlFor="claim-pw2">Ripeti la password</label>
              <input id="claim-pw2" className="input" type="password" autoComplete="new-password" aria-invalid={mismatch}
                aria-describedby={mismatch ? "claim-err" : undefined} value={confirm} onChange={e => setConfirm(e.target.value)} />
              {mismatch && <span id="claim-err" className="error">Le due password non coincidono.</span>}
            </div>
            <button className="btn lg block" type="submit" disabled={busy || !password || !confirm}>{busy ? "Attendi…" : "Attiva l'account"}</button>
          </form>
        )}
      </div>
    </main>
  );
}
