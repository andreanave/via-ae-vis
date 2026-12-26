import { useEffect, useRef, useState } from "react";
import Sheet from "../../ui/Sheet.jsx";
import { controllerIncomplete } from "../../lib/privacyNotice.js";
import { loadMyStudio } from "../practice/practiceApi.js";
import ControllerForm from "./ControllerForm.jsx";
import { loadController } from "./privacyApi.js";

// Il titolare dello studio trova la finestra a ogni apertura finché mancano i dati per l'informativa (Nave 26/12).
// Si può rimandare. onSettled: finestra chiusa, o non serviva: dopo può aprirsi quella delle novità.
export default function ControllerAsk({ actor, ready, onSettled }) {
  const asks = actor.role === "professional" && !actor.isMaster && !actor.remote;
  const [studio, setStudio] = useState(null);
  const [open, setOpen] = useState(false);
  const settled = useRef(onSettled);
  settled.current = onSettled;
  useEffect(() => {
    if (!asks) return undefined;
    let active = true;
    (async () => {
      const s = await loadMyStudio(actor.id);
      return s?.owner && controllerIncomplete(await loadController(s.id)) ? s : null;
    })().catch(() => null).then(s => { if (!active) return; if (s) setStudio(s); else settled.current(); });
    return () => { active = false; };
  }, [asks, actor.id]);
  useEffect(() => { if (ready && studio) setOpen(true); }, [ready, studio]);

  const close = () => { setOpen(false); setStudio(null); settled.current(); };
  if (!open || !studio) return null;
  return (
    <Sheet open onClose={close} title="Completa i dati dello studio">
      <div className="stack">
        <p className="muted">Lo studio risponde dei dati dei suoi atleti. Questi dati compaiono nell'informativa che ognuno legge prima di dare il consenso.</p>
        <ControllerForm studioId={studio.id} onSaved={row => { if (!controllerIncomplete(row)) close(); }} />
        <button type="button" className="btn ghost block" onClick={close}>Più tardi</button>
        <p className="muted small">Li ritrovi in Studio › Il mio metodo › Privacy.</p>
      </div>
    </Sheet>
  );
}
