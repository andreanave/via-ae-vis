import { useState } from "react";
import { Trash2 } from "lucide-react";
import { removeStudioLogo, uploadStudioLogo } from "../../features/practice/practiceApi.js";

const LOGOS = [
  { field: "logo_light_url", label: "Logo per il tema chiaro", hint: "Scuro o a colori, meglio senza sfondo.", ground: "light" },
  { field: "logo_dark_url", label: "Logo per il tema scuro", hint: "La versione chiara o bianca. Se manca, si usa l'altro su un riquadro chiaro.", ground: "dark" },
  { field: "icon_url", label: "Icona quadrata", hint: "Il simbolo piccolo accanto al nome. Se manca, si vedono le iniziali.", ground: "icon" },
];
const ERRORS = {
  too_big: "Il file è troppo pesante: ne serve uno sotto i 2 MB.",
  not_image: "Non riesco ad aprire questo file. Prova con un PNG, un JPG o un SVG.",
  empty_image: "L'immagine è vuota: è tutta trasparente.",
};

// Loghi di uno studio, uguali in «Il mio metodo» e nella Gestione. Si salvano appena scelti.
export default function LogoFields({ studio, readOnly, onSaved }) {
  const [busy, setBusy] = useState(null); // campo in corso
  const [message, setMessage] = useState(null); // { text, error }
  const [asking, setAsking] = useState(null); // campo da togliere, in attesa di conferma

  const run = async (field, fn, ok, fail) => {
    setBusy(field); setMessage(null); setAsking(null);
    try {
      const advice = await fn();
      await onSaved();
      setMessage({ text: advice ? `${ok} ${advice}` : ok });
    } catch (err) { setMessage({ error: true, text: ERRORS[err?.message] || fail }); }
    setBusy(null);
  };

  return (
    <>
      <ul className="ios-group sc-logos">
        {LOGOS.map(({ field, label, hint, ground }) => (
          <li key={field} className="sc-logo">
            <span className={`sc-ground ${ground}`}>{studio[field] ? <img src={studio[field]} alt="" /> : <small>Nessuno</small>}</span>
            <span className="sc-text">{label}<small>{hint}</small></span>
            {!readOnly && (
              <span className="sc-actions">
                {asking === field ? (
                  <>
                    <button type="button" className="btn sm danger" disabled={Boolean(busy)} onClick={() => run(field, () => removeStudioLogo(studio.id, field), "Logo tolto.", "Non riesco a toglierlo. Riprova.")}>Togli</button>
                    <button type="button" className="btn ghost sm" onClick={() => setAsking(null)}>Annulla</button>
                  </>
                ) : (
                  <>
                    <label className="btn ghost sm sc-file" aria-disabled={Boolean(busy)}>{busy === field ? "Attendi…" : studio[field] ? "Cambia" : "Carica"}
                      <input type="file" accept="image/*,.svg" disabled={Boolean(busy)} aria-label={`${studio[field] ? "Cambia" : "Carica"}: ${label}`}
                        onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) run(field, () => uploadStudioLogo(studio.id, field, file), "Logo salvato.", "Caricamento non riuscito. Riprova."); }} />
                    </label>
                    {studio[field] && <button type="button" className="icon-btn" aria-label={`Togli: ${label}`} disabled={Boolean(busy)} onClick={() => setAsking(field)}><Trash2 size={18} strokeWidth={1.5} aria-hidden="true" /></button>}
                  </>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>
      {message && <div className={`notice${message.error ? " error" : ""}`} role="status">{message.text}</div>}
    </>
  );
}
