import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useActor } from "../../lib/assist.jsx";
import { rpcErrorMessage } from "../../lib/rpcErrors.js";
import { useAuth } from "../auth/AuthProvider.jsx";
import ConsentForm from "./ConsentForm.jsx";
import { giveConsent, loadPrivacy, requestDeletion } from "./privacyApi.js";

const missing = s => (s?.controllers || []).some(c => !c.consent_at);

// Chi usava già l'app (o ha cambiato studio) conferma una volta sola età e consenso. Senza rete, o se la lettura non riesce,
// l'app resta aperta: la domanda torna alla prossima apertura. Mai a metà di una seduta.
export default function PrivacyGate({ children }) {
  const actor = useActor();
  const { signOut } = useAuth();
  const { pathname } = useLocation();
  const asks = actor.role === "athlete" && !actor.isMaster && !actor.remote;
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!asks) return undefined;
    let active = true;
    loadPrivacy().then(s => active && setState(s), () => {});
    return () => { active = false; };
  }, [asks, actor.id]);

  if (!asks || !missing(state) || /^\/(allenamento\/(seduta|bonus)|invito)\//.test(pathname)) return children;
  const run = async (fn, next) => {
    setBusy(true); setError("");
    try { await fn(); setState(await next()); } catch (err) { setError(rpcErrorMessage(err)); } finally { setBusy(false); }
  };
  const pending = state.controllers.filter(c => !c.consent_at);
  return (
    <main className="center">
      <div className="auth-page privacy-gate">
        <h1>Prima di continuare</h1>
        <p className="muted">I tuoi dati li tratta {pending.map(c => c.name).join(" e ")}. Leggi come e conferma: lo chiediamo una volta sola, quello che hai registrato resta al suo posto.</p>
        {error && <div className="notice error" role="alert">{error}</div>}
        <ConsentForm controllers={pending} platform={state.platform} busy={busy} label="Continua" onAccept={c => run(() => giveConsent(c), loadPrivacy)} />
        <details className="solo-notice">
          <summary>Non voglio dare il consenso</summary>
          <p className="muted">Senza consenso l'app non può mostrarti piano e progressi. Puoi uscire e decidere più avanti, oppure chiedere di cancellare l'account con tutti i dati.</p>
          {state.deletion_at ? <p role="status">Hai già chiesto la cancellazione. Ti risponde chi ti segue entro un mese.</p>
            : <button type="button" className="btn secondary block" disabled={busy} onClick={() => run(() => requestDeletion(), loadPrivacy)}>Chiedi la cancellazione</button>}
        </details>
        <button type="button" className="btn ghost block" onClick={signOut}>Esci</button>
      </div>
    </main>
  );
}
