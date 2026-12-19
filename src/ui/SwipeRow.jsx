import { useEffect, useId, useRef, useState } from "react";
import Menu from "./Menu.jsx";

// Riga che si trascina verso sinistra per mostrare azioni rapide (come Mail o Promemoria su iPhone).
// Le stesse azioni vanno offerte anche in un menu, per chi usa tastiera o lettore di schermo.
// actions: [{ label, icon: Icona, onSelect, tone: "danger" | "accent" | "neutral" }]
// menuLabel: se c'è, la riga mostra anche un pulsante "⋯" con le stesse azioni (un tocco, tastiera, VoiceOver),
// per le righe che non offrono già un altro modo di farle (WCAG 2.5.7).
const ACTION_W = 76;

export default function SwipeRow({ actions = [], children, className = "", disabled = false, menuLabel = "" }) {
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef(null);
  const moved = useRef(false);
  const max = actions.length * ACTION_W;
  const me = useId();
  const dxNow = useRef(0);
  dxNow.current = dx;
  // Come su iPhone (19/12): aprire una riga chiude quella aperta prima.
  useEffect(() => {
    const other = e => { if (e.detail !== me) setDx(0); };
    window.addEventListener("swiperow:open", other);
    return () => window.removeEventListener("swiperow:open", other);
  }, [me]);

  const down = e => {
    moved.current = false;
    if (disabled || !actions.length || e.button > 0) return;
    if (e.target.closest("input, select, textarea, [data-no-swipe]")) return;
    start.current = { x: e.clientX, y: e.clientY, base: dx, id: e.pointerId, decided: false, t: e.timeStamp, vx: 0, lx: e.clientX };
  };
  const move = e => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const mx = e.clientX - s.x, my = e.clientY - s.y;
    if (!s.decided) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      if (Math.abs(my) > Math.abs(mx)) { start.current = null; return; }
      s.decided = true; moved.current = true; setDragging(true);
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }
    // Velocità dell'ultimo tratto: un colpo deciso apre o chiude anche se il dito si è mosso poco.
    const dt = Math.max(1, e.timeStamp - s.t);
    s.vx = (e.clientX - s.lx) / dt; s.lx = e.clientX; s.t = e.timeStamp;
    const next = Math.min(0, Math.max(-max - 40, s.base + mx));
    setDx(next < -max ? -max + (next + max) / 3 : next);
  };
  const up = () => {
    const s = start.current;
    start.current = null;
    if (!s?.decided) return;
    setDragging(false);
    const open = s.vx < -0.45 ? true : s.vx > 0.45 ? false : null;
    const next = (open ?? dxNow.current < -max / 2) ? -max : 0;
    setDx(next);
    if (next) window.dispatchEvent(new CustomEvent("swiperow:open", { detail: me }));
  };
  const run = a => { setDx(0); a.onSelect?.(); };

  return (
    <div className={`swipe-row ${className}`.trim()} data-open={dx < 0 ? "true" : undefined}>
      {actions.length > 0 && (
        <div className="swipe-actions" style={{ width: max }} aria-hidden={dx === 0}>
          {actions.map(a => (
            <button key={a.label} type="button" tabIndex={dx === 0 ? -1 : 0} className={`swipe-act ${a.tone || "neutral"}`} onClick={() => run(a)}>
              {a.icon && <a.icon size={20} strokeWidth={1.75} aria-hidden="true" />}<span>{a.label}</span>
            </button>
          ))}
        </div>
      )}
      <div className={`swipe-front${dragging ? " dragging" : ""}${menuLabel && !disabled ? " has-menu" : ""}`} style={{ transform: dx ? `translateX(${dx}px)` : undefined }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onClickCapture={e => {
          if (moved.current) { moved.current = false; e.preventDefault(); e.stopPropagation(); return; }
          if (dx < 0) { e.preventDefault(); e.stopPropagation(); setDx(0); }
        }}>
        {children}
        {menuLabel && !disabled && actions.length > 0 && (
          <span className="swipe-menu" data-no-swipe>
            <Menu label={menuLabel} items={actions.map(a => ({ label: a.label, icon: a.icon, danger: a.tone === "danger", onSelect: a.onSelect }))} />
          </span>
        )}
      </div>
    </div>
  );
}
