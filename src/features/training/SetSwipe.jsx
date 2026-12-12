import { useRef, useState } from "react";
import { Check, Undo2 } from "lucide-react";

// Riga della serie che si trascina verso destra per segnarla fatta (Nave 7/12, come in Rep Count):
// rilasciando oltre la soglia la serie si conferma con i valori proposti dall'ultima seduta, se non li hai cambiati.
// Su una serie già fatta lo stesso gesto la riapre. Il pulsante ✓ della riga resta per tocco, tastiera e VoiceOver.
const THRESHOLD = 88;

export default function SetSwipe({ done, disabled, onToggle, children }) {
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef(null);
  const moved = useRef(false);
  const last = useRef(0);

  const down = e => {
    moved.current = false;
    if (disabled || e.button > 0 || e.pointerType === "mouse") return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, decided: false };
  };
  const move = e => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const mx = e.clientX - s.x, my = e.clientY - s.y;
    if (!s.decided) {
      if (Math.abs(mx) < 10 && Math.abs(my) < 10) return;
      // Solo verso destra e più in orizzontale che in verticale: lo scorrimento della pagina resta libero.
      if (Math.abs(my) > Math.abs(mx) || mx < 0) { start.current = null; return; }
      s.decided = true; moved.current = true; setDragging(true);
      try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* gesto già finito */ }
      document.activeElement?.blur?.();
    }
    const x = Math.max(0, mx);
    last.current = x > THRESHOLD ? THRESHOLD + (x - THRESHOLD) / 3 : x;
    setDx(last.current);
  };
  const up = e => {
    const s = start.current;
    start.current = null;
    if (!s?.decided) return;
    setDragging(false);
    // Un gesto interrotto dal sistema (pointercancel) non conferma la serie.
    const fire = e.type === "pointerup" && last.current >= THRESHOLD;
    last.current = 0;
    setDx(0);
    if (fire) { navigator.vibrate?.(15); onToggle(); }
  };

  const armed = dx >= THRESHOLD;
  return (
    <div className={`set-swipe${armed ? " armed" : ""}${done ? " is-done" : ""}`}>
      <div className="set-swipe-under" aria-hidden="true" style={{ opacity: dx ? 1 : 0 }}>
        {done ? <Undo2 size={20} strokeWidth={2} /> : <Check size={22} strokeWidth={2.5} />}
        <span>{done ? "Riapri" : "Fatto"}</span>
      </div>
      <div className={`set-swipe-front${dragging ? " dragging" : ""}`} style={{ transform: dx ? `translateX(${dx}px)` : undefined }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onClickCapture={e => { if (moved.current) { moved.current = false; e.preventDefault(); e.stopPropagation(); } }}>
        {children}
      </div>
    </div>
  );
}
