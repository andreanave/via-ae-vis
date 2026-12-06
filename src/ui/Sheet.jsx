import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
let openSheets = 0;

// Pannello a comparsa: dal basso sul telefono, a destra su schermo largo.
// Si chiude con la X, con Esc, toccando fuori o trascinando giù la maniglia.
export default function Sheet({ open, onClose, title, children, wide = false }) {
  const titleId = useId();
  const panel = useRef(null);
  const start = useRef(null);
  // onClose arriva spesso come funzione nuova a ogni render: la teniamo in un ref, così aprire/chiudere
  // il pannello non si ripete (e non sposta il focus) a ogni tasto premuto dentro il pannello.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    const before = document.activeElement;
    // Solo il pannello più in alto risponde a Esc e Tab (pannelli annidati: si chiude un livello alla volta).
    const isTop = () => {
      const all = document.querySelectorAll(".sheet-layer .sheet");
      return all[all.length - 1] === panel.current;
    };
    const onKey = e => {
      if (!isTop() || document.querySelector(".menu-pop")) return; // un menu aperto si chiude per primo
      if (e.key === "Escape") { closeRef.current(); return; }
      if (e.key !== "Tab") return;
      const items = [...panel.current.querySelectorAll(FOCUSABLE)].filter(el => el.offsetParent !== null || el === document.activeElement);
      if (!items.length) { e.preventDefault(); panel.current.focus(); return; }
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    document.documentElement.classList.add("sheet-open");
    // Lo sfondo (l'app) non è raggiungibile finché il pannello è aperto.
    const app = document.getElementById("root");
    openSheets += 1;
    if (app) app.inert = true;
    panel.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      openSheets -= 1;
      if (!openSheets) {
        document.documentElement.classList.remove("sheet-open");
        if (app) app.inert = false;
      }
      // Torna dove eri; se quell'elemento non c'è più (es. riga eliminata) resta sul pannello sotto o sull'app.
      if (before?.isConnected) before.focus?.();
    };
  }, [open]);

  // Tastiera del telefono: il pannello sale sopra la tastiera e il campo in uso resta visibile (Nave 6/12).
  const layer = useRef(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!open || !vv) return undefined;
    const fit = () => {
      const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      layer.current?.style.setProperty("--kb", `${Math.round(kb)}px`);
      layer.current?.style.setProperty("--vvh", `${Math.round(vv.height)}px`);
    };
    const onFocus = e => {
      if (!/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || "")) return;
      setTimeout(() => { fit(); e.target.scrollIntoView?.({ block: "nearest" }); }, 300);
    };
    fit();
    vv.addEventListener("resize", fit);
    vv.addEventListener("scroll", fit);
    document.addEventListener("focusin", onFocus);
    return () => { vv.removeEventListener("resize", fit); vv.removeEventListener("scroll", fit); document.removeEventListener("focusin", onFocus); };
  }, [open]);

  if (!open) return null;
  const onPointerDown = e => { start.current = e.clientY; };
  const onPointerUp = e => { if (start.current !== null && e.clientY - start.current > 60) onClose(); start.current = null; };

  return createPortal(
    <div className="sheet-layer" ref={layer}>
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
