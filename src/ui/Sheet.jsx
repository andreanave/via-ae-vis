import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { isTypingField, revealField } from "../lib/keyboard.js";

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
let openSheets = 0;

// Finestra dell'app: dal basso sul telefono, al centro dello schermo da tablet in su (Nave 23/12).
// Si chiude con la X, con Esc, col tasto Indietro di Android, toccando fuori o trascinandola giù dalla testata.
// dock: non copre la pagina, resta una colonna accanto al contenuto (computer del coach, 21/12).
export default function Sheet({ open, onClose, title, children, wide = false, dock = false }) {
  const titleId = useId();
  const panel = useRef(null);
  const drag = useRef(null);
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
      if (e.key === "Escape") { e.preventDefault(); closeRef.current(); return; }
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

  // Indietro di Android (tasto o gesto dal bordo): chiude la finestra invece di cambiare schermata.
  // CloseWatcher c'è solo su Chrome; altrove non cambia niente. Ogni osservatore vale per una sola chiusura.
  useEffect(() => {
    if (!modal || typeof window.CloseWatcher !== "function" || !window.matchMedia("(pointer: coarse)").matches) return undefined;
    let watcher = null, alive = true;
    const watch = () => {
      if (!alive) return;
      try { watcher = new window.CloseWatcher(); } catch { return; }
      watcher.onclose = () => { closeRef.current(); setTimeout(watch, 0); };
    };
    watch();
    return () => { alive = false; if (watcher) { watcher.onclose = null; watcher.destroy(); } };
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
    <aside className="split-detail" aria-labelledby={titleId} onKeyDown={e => { if (e.key === "Escape" && !document.querySelector(".menu-pop, .sheet-layer")) onClose(); }}>
      <div className="split-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Chiudi"><X size={18} strokeWidth={1.75} aria-hidden="true" /></button>
      </div>
      <div className="split-body">{children}</div>
    </aside>
  );
  // La finestra segue il dito; lasciata oltre un quarto dell'altezza (o con un colpo veloce) si chiude, altrimenti torna su.
  const move = y => { const p = panel.current; if (p) { p.style.transition = "none"; p.style.transform = y > 0 ? `translateY(${y}px)` : ""; } };
  const settle = close => {
    const p = panel.current;
    if (!p) return;
    p.style.transition = "transform 220ms cubic-bezier(0.32, 0.72, 0, 1)";
    p.style.transform = close ? "translateY(100%)" : "";
    if (!close) return;
    // Se chi l'ha aperta decide di non chiuderla, torna al suo posto.
    setTimeout(() => { closeRef.current(); requestAnimationFrame(() => { if (panel.current) panel.current.style.transform = ""; }); }, 180);
  };
  const dragHandlers = {
    onPointerDown: e => {
      if (e.target.closest("button, a, input") || window.matchMedia("(min-width: 700px)").matches) return;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      drag.current = { y: e.clientY, t: e.timeStamp };
    },
    onPointerMove: e => { if (drag.current) move(e.clientY - drag.current.y); },
    onPointerUp: e => {
      const d = drag.current;
      drag.current = null;
      if (!d) return;
      const dy = e.clientY - d.y;
      if (dy <= 0) { move(0); return; }
      settle(dy > Math.min(160, panel.current.offsetHeight / 4) || (dy > 40 && dy / Math.max(1, e.timeStamp - d.t) > 0.6));
    },
    onPointerCancel: () => { if (drag.current) { drag.current = null; settle(false); } },
  };

  return createPortal(
    <div className="sheet-layer">
      <div className="sheet-backdrop" onClick={onClose} aria-hidden="true" />
      <div ref={panel} className={`sheet${wide ? " wide" : ""}`} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className="sheet-top" {...dragHandlers}>
          <div className="sheet-grip" aria-hidden="true"><span /></div>
          <div className="sheet-head">
            <h2 id={titleId}>{title}</h2>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Chiudi"><X size={18} strokeWidth={2} aria-hidden="true" /></button>
          </div>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
