import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Band from "../../ui/Band.jsx";
import Sheet from "../../ui/Sheet.jsx";
import { useActor } from "../../lib/assist.jsx";
import { useSolo } from "../../lib/solo.jsx";
import { formatDay } from "../../lib/format.js";
import { rpcErrorMessage } from "../../lib/rpcErrors.js";
import { Notice } from "./ConsentForm.jsx";
import { loadPrivacy, requestDeletion, withdrawConsent } from "./privacyApi.js";

const ASK = {
  withdraw: { title: "Ritira il consenso", yes: "Ritira il consenso",
    text: "Chi ti segue smette subito di vedere i tuoi dati e il percorso si chiude. Lo storico resta: per ricominciare serve un nuovo invito." },
  deletion: { title: "Chiedi la cancellazione", yes: "Invia la richiesta",
    text: "Chiedi di cancellare per sempre l'account con sedute, dieta, check-in, chat e file. Avvisiamo chi ti segue e chi gestisce l'app. Finché non viene eseguita puoi ripensarci. Se vuoi una copia, prima esporta i dati." },
};

// Impostazioni › «Privacy»: chi tratta i dati, consenso e richiesta di cancellazione.
export default function PrivacyPage() {
  const actor = useActor();
  const { refresh } = useSolo();
  const [state, setState] = useState(undefined);
  const [asking, setAsking] = useState(null); // "withdraw" | "deletion"
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(() => loadPrivacy().then(setState), []);
  useEffect(() => { if (!actor.remote) load().catch(() => { setState(null); setError("Non riesco a leggere la tua situazione. Riprova con la rete."); }); }, [load, actor.remote]);
  const run = async fn => {
    setBusy(true); setError("");
    try { await fn(); await load(); setAsking(null); await refresh().catch(() => {}); } catch (err) { setError(rpcErrorMessage(err)); } finally { setBusy(false); }
  };
  const controllers = state?.controllers || [];
  const given = controllers.filter(c => c.consent_at);

  return (
    <section className="hf-page solo-page">
      <Band back={{ to: "/", label: "Indietro", fromAnywhere: true }} eyebrow="Impostazioni" title="Privacy" />
      <div className="hf-cards">
        {actor.remote ? <p className="muted">Consenso e cancellazione li vede e li decide solo la persona.</p> : (
          <>
            {error && !asking && <div className="notice error" role="alert">{error}</div>}
            {state === undefined && <p className="muted">Caricamento…</p>}
            {state && (
              <>
                <section className="hf-card" aria-labelledby="pr-notice">
                  <h2 id="pr-notice" className="hf-card-title">Come trattiamo i tuoi dati</h2>
                  <div className="solo-notice"><Notice controllers={controllers} platform={state.platform} /></div>
                  <Link to="/esporta" className="btn secondary block">Esporta i tuoi dati</Link>
                </section>
                {given.length > 0 && (
                  <section className="hf-card" aria-labelledby="pr-consent">
                    <h2 id="pr-consent" className="hf-card-title">Il tuo consenso</h2>
                    {given.map((c, i) => <p key={i}>Dato a {c.name} il {formatDay(c.consent_at.slice(0, 10))}.</p>)}
                    <button type="button" className="btn secondary block" onClick={() => { setError(""); setAsking("withdraw"); }}>Ritira il consenso</button>
                  </section>
                )}
                <section className="hf-card" aria-labelledby="pr-del">
                  <h2 id="pr-del" className="hf-card-title">Cancella il mio account</h2>
                  {state.deletion_at ? (
                    <>
                      <p>Richiesta inviata il {formatDay(state.deletion_at.slice(0, 10))}. Ricevi una risposta entro un mese; intanto puoi continuare a usare l'app.</p>
                      <button type="button" className="btn secondary block" disabled={busy} onClick={() => run(() => requestDeletion(true))}>Ritira la richiesta</button>
                    </>
                  ) : (
                    <>
                      <p>Cancella per sempre l'account e tutto lo storico. Lo chiedi da qui e viene eseguito dopo una verifica.</p>
                      <button type="button" className="btn danger danger-full block" onClick={() => { setError(""); setAsking("deletion"); }}>Chiedi la cancellazione</button>
                    </>
                  )}
                </section>
              </>
            )}
          </>
        )}
      </div>
      <Sheet open={Boolean(asking)} onClose={() => setAsking(null)} title={ASK[asking]?.title || ""}>
        <div className="stack">
          <p style={{ margin: 0 }}>{ASK[asking]?.text}</p>
          {error && <p className="error" role="alert" style={{ margin: 0 }}>{error}</p>}
          <div className="sheet-cta"><button type="button" className="btn danger danger-full lg block" disabled={busy} onClick={() => run(asking === "withdraw" ? withdrawConsent : () => requestDeletion())}>{busy ? "Attendi…" : ASK[asking]?.yes}</button></div>
        </div>
      </Sheet>
    </section>
  );
}
