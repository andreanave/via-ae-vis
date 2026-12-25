import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabase.js";
import { clearEmailLink, pendingEmailLink } from "../../lib/emailLink.js";
import { useAddressBrand } from "../../lib/brand.jsx";
import BrandMark from "../../ui/BrandMark.jsx";
import { useStudioLook } from "../../ui/studio/useStudioLook.js";
import { authErrorMessage } from "./authErrors.js";

const TEXT = {
  signup: ["Conferma la tua e-mail", "Un tocco e il tuo account è attivo.", "Conferma"],
  recovery: ["Scegli una nuova password", "Continua per sceglierla. Se non l'hai chiesta tu, chiudi questa pagina: non cambia nulla.", "Continua"],
  email_change: ["Conferma il cambio di e-mail", "Conferma che vuoi cambiare l'e-mail con cui entri. I tuoi dati restano dove sono.", "Conferma"],
};

// Arrivo dal link di un'e-mail automatica (src/lib/emailLink.js).
export default function ConfirmPage() {
  const navigate = useNavigate();
  const [link] = useState(pendingEmailLink);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const studio = useAddressBrand();
  useStudioLook(studio);
  const leave = to => { clearEmailLink(); navigate(to, { replace: true }); };

  const confirm = async () => {
    setBusy(true); setError("");
    const { data, error: err } = await supabase.auth.verifyOtp({ token_hash: link.token_hash, type: link.type });
    setBusy(false);
    if (err) {
      const used = err.code === "otp_expired" || /expired|invalid/i.test(err.message || "");
      setError(!used ? authErrorMessage(err) : link.type === "email_change"
        ? "Questo link è scaduto o è già stato usato. Se l'hai già confermato, apri l'altra e-mail: ne mandiamo una per indirizzo e valgono solo le ultime due."
        : "Questo link è scaduto o è già stato usato. Chiedine uno nuovo.");
      return;
    }
    if (link.type === "email_change") {
      clearEmailLink();
      // Senza sessione: manca ancora la conferma dall'altro indirizzo.
      setDone(data?.session ? `Fatto. Da ora entri con ${data.user?.email}.` : "Prima conferma ricevuta, ne manca una. Apri anche l'e-mail che abbiamo mandato all'altro indirizzo: fino ad allora entri con quello di prima.");
      return;
    }
    leave(link.type === "signup" && link.invite ? `/invito/${encodeURIComponent(link.invite)}` : "/");
  };

  const [title, text, action] = TEXT[link?.type] || ["Link non valido", "Riapri il link dall'e-mail che hai ricevuto, oppure chiedine uno nuovo."];
  return (
    <main className="center">
      <div className="auth-page">
        <div className="auth-logo"><BrandMark variant="logo" brand={studio} /></div>
        <h1>{title}</h1>
        {done ? <p role="status">{done}</p> : <p className="muted">{text}</p>}
        {error && <div className="notice error" role="alert">{error}</div>}
        {action && !done && !error
          ? <button type="button" className="btn lg block" disabled={busy} onClick={confirm}>{busy ? "Attendi…" : action}</button>
          : <button type="button" className="btn lg block" onClick={() => leave(link?.invite ? `/invito/${encodeURIComponent(link.invite)}` : "/")}>Vai all'app</button>}
      </div>
    </main>
  );
}
