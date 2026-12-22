import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { isTypingField, revealField } from "../lib/keyboard.js";

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
let openSheets = 0;

// Pannello a comparsa: dal basso sul telefono, a destra su schermo largo.
// Si chiude con la X, con Esc, toccando fuori o trascinando giù la maniglia.
// dock: non copre la pagina, resta una colonna accanto al contenuto (computer del coach, 21/12).
export default function Sheet({ open, onClose, title, children, wide = false, dock = false }) {
  const titleId = useId();
  const panel = useRef(null);
  const start = useRef(null);
  // onClose arriva spesso come funzione nuova a ogni render: la teniamo in un ref, così aprire/chiudere
  // il pannello non si ripete (e non sposta il focus) a ogni tasto premuto dentro il pannello.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const modal = open && !dock;
  useEffect(() => {
    if (!modal) return undefined;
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
  }, [modal]);

  // Tastiera del telefono (Nave 6/12 e 12/12): il livello dei fogli segue la parte visibile dello schermo
  // (src/lib/keyboard.js, classe kb-open) e il campo toccato si porta in vista dentro il foglio, non dietro la tastiera.
  useEffect(() => {
    if (!open) return undefined;
    const onFocus = e => {
      if (!isTypingField(e.target) || !panel.current?.contains(e.target)) return;
      // Due tentativi: subito dopo l'apertura della tastiera e quando ha finito di salire.
      setTimeout(() => revealField(e.target), 120);
      setTimeout(() => revealField(e.target), 420);
    };
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, [open]);

  if (!open) return null;
  if (dock) return (
    <aside className="split-detail" aria-labelledby={titleId} onKeyDown={e => { if (e.key === "Escape" && !document.querySelector(".menu-pop")) onClose(); }}>
      <div className="split-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Chiudi"><X size={18} strokeWidth={1.75} aria-hidden="true" /></button>
      </div>
      <div className="split-body">{children}</div>
    </aside>
  );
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
