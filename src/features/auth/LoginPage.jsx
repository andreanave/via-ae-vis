import { useState } from "react";
import { supabase } from "../../lib/supabase.js";
import BrandMark from "../../ui/BrandMark.jsx";
import { BRAND } from "../../config/brand.js";
import { authErrorMessage } from "./authErrors.js";
import { appUrl } from "../../lib/format.js";
import { isTestEmail } from "../../lib/address.js";
import { useAddressBrand } from "../../lib/brand.jsx";
import { useStudioLook } from "../../ui/studio/useStudioLook.js";

export default function LoginPage({ note = "", showcase = false }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState("login"); // "login" | "reset"
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const studio = useAddressBrand();
  useStudioLook(studio);

  const submit = async event => {
    event.preventDefault();
    setError(""); setInfo("");
    if (mode === "reset" && isTestEmail(email)) {
      setInfo("Questo è un account di prova e non riceve e-mail. Chiedi il link di attivazione a chi gestisce l'app: passi alla tua e-mail e ritrovi tutti i tuoi dati.");
      return;
    }
    setBusy(true);
    if (mode === "login") {
      const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (err) setError(authErrorMessage(err));
    } else {
      const redirectTo = appUrl(); // il ritorno dal link apre la scelta della nuova password
      const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
      if (err) setError(authErrorMessage(err));
      else setInfo("Se l'indirizzo è registrato, riceverai un'e-mail con il link per scegliere una nuova password. Non arriva? Guarda nello spam, poi scrivi al tuo coach.");
    }
    setBusy(false);
  };

  return (
    <main className="center">
      <div className="auth-page">
        <div className="auth-logo"><BrandMark variant="logo" brand={studio} /></div>
        <h1>{mode === "login" ? "Accedi" : "Recupera la password"}</h1>
        <p className="muted">{mode === "login" ? studio?.tagline || BRAND.tagline : "Ti mandiamo un link per sceglierne una nuova."}</p>
        {note && <div className="notice">{note}</div>}
        {error && <div className="notice error" role="alert">{error}</div>}
        {info && <div className="notice" role="status">{info}</div>}
        <form onSubmit={submit} noValidate>
          <div className="field">
            <label htmlFor="email">E-mail</label>
            <input id="email" className="input" type="email" autoComplete="email" inputMode="email"
              value={email} onChange={e => setEmail(e.target.value)} required />
          </div>
          {mode === "login" && (
            <div className="field">
              <label htmlFor="password">Password</label>
              <input id="password" className="input" type="password" autoComplete="current-password"
                value={password} onChange={e => setPassword(e.target.value)} required />
            </div>
          )}
          <button className="btn lg block" type="submit" disabled={busy || !email || (mode === "login" && !password)}>
            {busy ? "Attendi…" : mode === "login" ? "Entra" : "Invia il link"}
          </button>
        </form>
        <button type="button" className="btn ghost block"
          onClick={() => { setMode(mode === "login" ? "reset" : "login"); setError(""); setInfo(""); }}>
          {mode === "login" ? "Ho dimenticato la password" : "Torna all'accesso"}
        </button>
        <p className="muted auth-foot">
          {showcase ? <>Per iscriverti serve un invito. <a href="#/vetrina">Cos'è PhysioGraph</a></> : "Per iscriverti serve l'invito del tuo coach."}
        </p>
      </div>
    </main>
  );
}
