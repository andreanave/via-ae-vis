import { useRef, useState } from "react";
import { Check, Undo2 } from "lucide-react";

// Riga della serie che si trascina per segnarla fatta. Dal 19/12 (Nave) il gesto va da destra verso sinistra,
// come "scorri per completare" di Mail e Promemoria: rilasciando oltre la soglia la serie si conferma con i valori
// proposti dall'ultima seduta, se non li hai cambiati. Su una serie già fatta lo stesso gesto la riapre.
// Il movimento segue il dito senza passare da React (niente scatti) e torna a posto con una molla.
// Il pulsante ✓ della riga resta per tocco, tastiera e VoiceOver.
const THRESHOLD = 88;

export default function SetSwipe({ done, disabled, onToggle, children }) {
  const [armed, setArmed] = useState(false);
  const [active, setActive] = useState(false);
  const front = useRef(null);
  const under = useRef(null);
  const start = useRef(null);
  const moved = useRef(false);
  const last = useRef(0);
  const frame = useRef(0);

  const paint = x => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      if (front.current) front.current.style.transform = x ? `translate3d(${-x}px,0,0)` : "";
      if (under.current) under.current.style.opacity = x ? String(Math.min(1, x / 40)) : "0";
    });
  };

  const down = e => {
    moved.current = false;
    if (disabled || e.button > 0 || e.pointerType === "mouse") return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, decided: false };
  };
  const move = e => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const mx = s.x - e.clientX, my = e.clientY - s.y;
    if (!s.decided) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      // Solo verso sinistra e più in orizzontale che in verticale: lo scorrimento della pagina resta libero.
      if (Math.abs(my) > Math.abs(mx) || mx < 0) { start.current = null; return; }
      s.decided = true; moved.current = true; setActive(true);
      try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* gesto già finito */ }
      document.activeElement?.blur?.();
    }
    const x = Math.max(0, mx);
    last.current = x > THRESHOLD ? THRESHOLD + (x - THRESHOLD) / 3 : x;
    const nowArmed = last.current >= THRESHOLD;
    if (nowArmed !== armed) { setArmed(nowArmed); if (nowArmed) navigator.vibrate?.(8); }
    paint(last.current);
  };
  const up = e => {
    const s = start.current;
    start.current = null;
    if (!s?.decided) return;
    setActive(false);
    // Un gesto interrotto dal sistema (pointercancel) non conferma la serie.
    const fire = e.type === "pointerup" && last.current >= THRESHOLD;
    last.current = 0;
    setArmed(false);
    paint(0);
    if (fire) { navigator.vibrate?.(15); onToggle(); }
  };

  return (
    <div className={`set-swipe swipe-left${armed ? " armed" : ""}${done ? " is-done" : ""}`}>
      <div ref={under} className="set-swipe-under" aria-hidden="true" style={{ opacity: 0 }}>
        <span>{done ? "Riapri" : "Fatto"}</span>
        {done ? <Undo2 size={20} strokeWidth={2} /> : <Check size={22} strokeWidth={2.5} />}
      </div>
      <div ref={front} className={`set-swipe-front${active ? " dragging" : ""}`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onClickCapture={e => { if (moved.current) { moved.current = false; e.preventDefault(); e.stopPropagation(); } }}>
        {children}
      </div>
    </div>
  );
}
