import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import Band from "../../ui/Band.jsx";
import { useActor } from "../../lib/assist.jsx";
import { loadConsent, saveConsent } from "../../lib/aiConsent.js";
import "../../styles/ia-chiedi-2112.css";

const TEXT = "Il tuo coach può farsi riassumere la settimana e voi due potete trascrivere i vocali della chat. Per farlo, note, valori dei check-in e vocali passano da un servizio di IA esterno, senza il tuo nome. Non vengono conservati né usati per addestrarlo.";

function useConsent() {
  const actor = useActor();
  const [consent, setConsent] = useState(undefined);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    loadConsent(actor.id).then(c => active && setConsent(c)).catch(() => active && setError("Non riesco a leggere la tua scelta. Riprova tra poco."));
    return () => { active = false; };
  }, [actor.id]);
  const save = async granted => {
    const before = consent;
    setConsent({ granted }); setError("");
    try { await saveConsent(actor.id, granted); } catch { setConsent(before); setError("Scelta non salvata. Riprova."); }
  };
  return { consent, error, save, readOnly: actor.assisting };
}

// Riquadro in Oggi, una volta sola: dopo la risposta sparisce e la scelta si cambia dalle impostazioni.
export function AiConsentCard() {
  const { consent, error, save, readOnly } = useConsent();
  if (consent !== null || readOnly) return null;
  return (
    <section className="hf-card" aria-labelledby="ai-consent">
      <div className="hf-head"><h2 id="ai-consent" className="eyebrow-title">Posso usare l'IA sui tuoi dati?</h2></div>
      <p className="muted" style={{ margin: 0 }}>{TEXT} Puoi cambiare idea nelle impostazioni.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="ai-consent-btns">
        <button type="button" className="btn secondary" onClick={() => save(false)}>No, grazie</button>
        <button type="button" className="btn" onClick={() => save(true)}>Acconsento</button>
      </div>
    </section>
  );
}

export default function AiConsentPage() {
  const { consent, error, save, readOnly } = useConsent();
  return (
    <section className="hf-page">
      <Band back={{ to: "/", label: "Indietro" }} eyebrow="Impostazioni" title="Intelligenza artificiale" />
      <div className="hf-cards">
        <section className="hf-card">
          <div className="ios-group">
            <label className="ios-row">
              <Sparkles size={18} strokeWidth={1.75} aria-hidden="true" />
              <span className="ios-label">Vocali e check-in<small>Trascrizione e riassunto per il coach</small></span>
              <input type="checkbox" role="switch" className="ios-switch" disabled={readOnly || consent === undefined} checked={Boolean(consent?.granted)} onChange={e => save(e.target.checked)} />
            </label>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <p className="muted hint">{TEXT}</p>
          <p className="muted hint">Le stime dei pasti, le etichette e le ricette partono solo quando le chiedi tu e mandano solo la foto o il testo che scegli.</p>
        </section>
      </div>
    </section>
  );
}
