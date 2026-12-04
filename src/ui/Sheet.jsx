import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

// Pannello a comparsa: dal basso sul telefono, a destra su schermo largo.
// Si chiude con la X, con Esc, toccando fuori o trascinando giù la maniglia.
export default function Sheet({ open, onClose, title, children, wide = false }) {
  const titleId = useId();
  const panel = useRef(null);
  const start = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const before = document.activeElement;
    const onKey = e => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    document.documentElement.classList.add("sheet-open");
    panel.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("sheet-open");
      before?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  const onPointerDown = e => { start.current = e.clientY; };
  const onPointerUp = e => { if (start.current !== null && e.clientY - start.current > 60) onClose(); start.current = null; };

  return createPortal(
    <div className="sheet-layer">
      <div className="sheet-backdrop" onClick={onClose} aria-hidden="true" />
      <div ref={panel} className={`sheet${wide ? " wide" : ""}`} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className="sheet-grip" onPointerDown={onPointerDown} onPointerUp={onPointerUp} aria-hidden="true"><span /></div>
        <div className="sheet-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Chiudi"><X strokeWidth={1.5} aria-hidden="true" /></button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
