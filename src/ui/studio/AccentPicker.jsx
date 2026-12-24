import { useEffect, useRef, useState } from "react";
import { ChevronRight, Palette } from "lucide-react";
import { useAuth } from "../../features/auth/AuthProvider.jsx";
import { DEFAULT_STUDIO_COLOR, studioColor } from "../../config/studioColors.js";
import { useActor } from "../../lib/assist.jsx";
import { useBrand } from "../../lib/brand.jsx";
import ColorChoice from "./ColorChoice.jsx";
import { savePersonalAccent, usePersonalAccent } from "./personalAccent.js";

// Colore dell'app scelto dall'atleta: si parte da quello dello studio e si può sempre tornare lì.
export default function AccentPicker() {
  const { refreshProfile } = useAuth();
  const actor = useActor();
  const { brand } = useBrand();
  const saved = usePersonalAccent(actor);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(undefined); // scelta appena fatta, finché il profilo non si ricarica
  const busy = useRef(false);
  useEffect(() => { setPending(p => (p === (saved || null) ? undefined : p)); }, [saved]);
  const [failed, setFailed] = useState(false);
  const studio = brand?.accent || null;
  const value = pending === undefined ? saved : pending;

  const choose = async hex => {
    const accent = hex || null;
    if (busy.current || accent === (value || null)) return;
    busy.current = true;
    setPending(accent); setFailed(false);
    try { await savePersonalAccent(actor.id, accent, { studio, before: value }); refreshProfile(); }
    catch { setFailed(true); setPending(undefined); }
    busy.current = false;
  };

  return (
    <div className={`accent-picker${open ? " open" : ""}`}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <Palette strokeWidth={1.6} aria-hidden="true" />
        <span>Colore<small>{value ? `${studioColor(value)?.name || "Personale"}, scelto da te` : "Quello del tuo studio"}</small></span>
        <i className="accent-now" aria-hidden="true" />
        <ChevronRight className="set-chev" strokeWidth={2} aria-hidden="true" />
      </button>
      {open && (
        <div className="accent-body">
          <ColorChoice value={value} onChange={choose} disabled={actor.assisting} label="Colore dell'app"
            inherit={{ label: "Dello studio", accent: studio || DEFAULT_STUDIO_COLOR }} />
          <p className="muted small">Lo vedi solo tu, su tutti i tuoi dispositivi.</p>
          {failed && <p className="error" role="alert">Colore non salvato. Controlla la rete e riprova.</p>}
        </div>
      )}
    </div>
  );
}
