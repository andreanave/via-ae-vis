import { useState } from "react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { activeFactors, verifyCode } from "../../lib/mfa.js";
import Band from "../../ui/Band.jsx";
import { useAuth } from "./AuthProvider.jsx";
import { authErrorMessage } from "./authErrors.js";
import ChangeEmail from "./ChangeEmail.jsx";
import CodeField from "./CodeField.jsx";
import MfaCard from "./MfaCard.jsx";

// Impostazioni › «E-mail e password»: con quale e-mail si entra e cambio della password.
// Chiede sempre la password di adesso: chi trova il telefono sbloccato non può chiudere fuori il proprietario.
export default function AccessPage() {
  const { user } = useAuth();
  const actor = useActor();
  // Con il codice attivo si controlla quello: rientrare con la password farebbe ripartire da una sessione senza codice.
  const withCode = activeFactors(user).length > 0;
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const mismatch = confirm.length > 0 && confirm !== password;

  const submit = async event => {
    event.preventDefault();
    setDone("");
    if (password.length < 8) { setError("La nuova password deve avere almeno 8 caratteri."); return; }
    if (mismatch) return;
    setBusy(true); setError("");
    const fail = text => { setBusy(false); setError(text); };
    const wrong = withCode ? await verifyCode(supabase, current)
      : (await supabase.auth.signInWithPassword({ email: user.email, password: current })).error;
    if (wrong) return fail(wrong.code === "invalid_credentials" ? "La password attuale non è corretta." : authErrorMessage(wrong));
    const { error: err } = await supabase.auth.updateUser({ password, ...(withCode ? {} : { current_password: current }), data: { must_change_password: false } });
    if (err) return fail(authErrorMessage(err));
    const { error: others } = await supabase.auth.signOut({ scope: "others" });
    setBusy(false);
    setCurrent(""); setPassword(""); setConfirm("");
    setDone(others ? "Password cambiata. Gli altri dispositivi potrebbero essere ancora collegati."
      : "Password cambiata. Sugli altri dispositivi dovrai rientrare con quella nuova.");
  };

  return (
    <section className="hf-page">
      <Band back={{ to: "/", label: "Indietro", fromAnywhere: true }} eyebrow="Impostazioni" title="E-mail e password" />
      <div className="hf-cards">
        {actor.assisting ? <p className="muted">E-mail e password le vede e le cambia solo la persona.</p> : (
          <form className="hf-card stack" onSubmit={submit} noValidate>
            <p>Entri con <strong>{user.email}</strong></p>
            <input type="email" name="username" autoComplete="username" value={user.email} readOnly hidden />
            {error && <div className="notice error" role="alert">{error}</div>}
            {done && <div className="notice success" role="status">{done}</div>}
            {withCode ? <CodeField id="acc-code" label="Codice dal telefono" value={current} onChange={setCurrent} /> : <div className="field">
              <label htmlFor="acc-now">Password attuale</label>
              <input id="acc-now" className="input" type="password" autoComplete="current-password" value={current} onChange={e => setCurrent(e.target.value)} />
            </div>}
            <div className="field">
              <label htmlFor="acc-new">Nuova password</label>
              <input id="acc-new" className="input" type="password" autoComplete="new-password" aria-describedby="acc-hint" value={password} onChange={e => setPassword(e.target.value)} />
              <span id="acc-hint" className="muted hint">Almeno 8 caratteri.</span>
            </div>
            <div className={`field${mismatch ? " invalid" : ""}`}>
              <label htmlFor="acc-new2">Ripeti la nuova password</label>
              <input id="acc-new2" className="input" type="password" autoComplete="new-password" aria-invalid={mismatch}
                aria-describedby={mismatch ? "acc-err" : undefined} value={confirm} onChange={e => setConfirm(e.target.value)} />
              {mismatch && <span id="acc-err" className="error">Le due password non coincidono.</span>}
            </div>
            <button className="btn lg block" type="submit" disabled={busy || !current || !password || !confirm}>{busy ? "Salvataggio…" : "Cambia password"}</button>
          </form>
        )}
        {!actor.assisting && <ChangeEmail />}
        {!actor.assisting && (actor.isMaster || actor.role === "professional") && <MfaCard />}
      </div>
    </section>
  );
}
