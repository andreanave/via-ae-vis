// Modifiche non salvate (Nave 13/12): se stai modificando una scheda e per sbaglio tocchi un'altra sezione o un
// link, l'app chiede prima «Vuoi uscire senza salvare?». Ogni editor dichiara le proprie modifiche con
// useUnsavedGuard(dirty); l'avviso lo mostra <UnsavedGuardHost /> (una volta sola, nella cornice dell'app).
import { useEffect, useId, useState } from "react";
import { useNavigate } from "react-router-dom";
import Sheet from "../ui/Sheet.jsx";

const dirtySources = new Map(); // id → etichetta
let ask = null; // impostata dall'host: (label) => Promise<boolean>

export const hasUnsaved = () => dirtySources.size > 0;

// true se si può proseguire (nessuna modifica o il coach ha scelto di lasciarle).
export async function confirmLeave() {
  if (!hasUnsaved()) return true;
  if (!ask) return window.confirm("Ci sono modifiche non salvate. Vuoi uscire senza salvare?"); // eslint-disable-line no-alert
  const ok = await ask([...dirtySources.values()][0]);
  if (ok) dirtySources.clear();
  return ok;
}

export function useUnsavedGuard(dirty, label = "le modifiche") {
  const id = useId();
  useEffect(() => {
    if (dirty) dirtySources.set(id, label); else dirtySources.delete(id);
    return () => { dirtySources.delete(id); };
  }, [dirty, id, label]);
}

export function UnsavedGuardHost() {
  const navigate = useNavigate();
  const [pending, setPending] = useState(null); // { label, resolve }

  useEffect(() => {
    ask = label => new Promise(resolve => setPending({ label, resolve }));
    // Chiudere o ricaricare la pagina: l'avviso del browser.
    const onUnload = e => { if (hasUnsaved()) { e.preventDefault(); e.returnValue = ""; } };
    // Link interni (#/...): fermo il tocco, chiedo, poi navigo io.
    const onClick = e => {
      if (!hasUnsaved() || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = e.target.closest?.("a[href]");
      if (!a || a.target === "_blank" || a.closest(".sheet")) return;
      const href = a.getAttribute("href") || "";
      if (!href.startsWith("#/") && !href.startsWith("/")) return;
      const to = href.startsWith("#") ? href.slice(1) : href;
      if (to === window.location.hash.slice(1)) return;
      e.preventDefault(); e.stopPropagation();
      confirmLeave().then(ok => { if (ok) navigate(to); });
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    return () => { ask = null; window.removeEventListener("beforeunload", onUnload); document.removeEventListener("click", onClick, true); };
  }, [navigate]);

  const close = ok => { pending?.resolve(ok); setPending(null); };
  return (
    <Sheet open={Boolean(pending)} onClose={() => close(false)} title="Modifiche non salvate">
      <div className="stack unsaved-guard" style={{ gap: "0.75rem" }}>
        <p style={{ margin: 0 }}>Hai cambiato {pending?.label} senza salvare. Se esci adesso le modifiche si perdono.</p>
        <button type="button" className="btn block" onClick={() => close(false)}>Resta e continua</button>
        <button type="button" className="btn ghost block danger-text" onClick={() => close(true)}>Esci senza salvare</button>
      </div>
    </Sheet>
  );
}
