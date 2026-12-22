import { X } from "lucide-react";
import Sheet from "../Sheet.jsx";
import { useDesk } from "./useDesk.js";

// Elenco a sinistra e dettaglio a destra, come nelle app da computer: si passa da una riga all'altra senza
// aprire e chiudere finestre. Su tablet e telefono il dettaglio si apre nel foglio a comparsa di sempre.
// placeholder: cosa mostrare a destra quando non c'è niente di scelto (senza, l'elenco prende tutta la larghezza).
export default function SplitView({ children, open, onClose, title, detail, placeholder, width = 440, wide = false, className = "" }) {
  const desk = useDesk() === "desk";
  const side = desk && (open || placeholder);
  return (
    <>
      <div className={`split-view${side ? " has-detail" : ""} ${className}`.trim()} style={side ? { "--split-w": `${width}px` } : undefined}>
        <div className="split-list">{children}</div>
        {side && (
          <aside className="split-detail" aria-label={open ? title : "Dettaglio"}>
            {open ? (
              <>
                <div className="split-head">
                  <h2>{title}</h2>
                  {onClose && <button type="button" className="icon-btn" aria-label="Chiudi il dettaglio" onClick={onClose}><X size={18} strokeWidth={1.75} aria-hidden="true" /></button>}
                </div>
                <div className="split-body">{detail}</div>
              </>
            ) : <div className="split-empty">{placeholder}</div>}
          </aside>
        )}
      </div>
      {!desk && <Sheet open={open} onClose={onClose} title={title} wide={wide}>{detail}</Sheet>}
    </>
  );
}
