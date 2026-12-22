import { useEffect, useRef, useState } from "react";

// Tira giù per aggiornare, solo nell'app installata sull'iPhone (classe "inner-scroll", vedi lib/scroller.js):
// nel browser e su Android il gesto c'è già. Restituisce null | "pull" | "ready" | "busy".
const READY = 90;
const IGNORE = "input, textarea, select, [data-no-swipe], .sheet-layer, .menu-pop";

export function usePullRefresh(enabled, onRefresh) {
  const [phase, setPhase] = useState(null);
  const fn = useRef(onRefresh);
  fn.current = onRefresh;
  useEffect(() => {
    const box = document.querySelector(".shell");
    if (!enabled || !box || !document.documentElement.classList.contains("inner-scroll")) return undefined;
    let start = null, now = null, busy = false, alive = true;
    const set = p => { if (p !== now) { now = p; setPhase(p); } };
    const down = e => {
      start = null;
      if (busy || e.touches.length > 1 || box.scrollTop > 0 || e.target.closest?.(IGNORE) || document.documentElement.classList.contains("sheet-open")) return;
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };
    const move = e => {
      if (!start || busy) return;
      const dy = e.touches[0].clientY - start.y, dx = Math.abs(e.touches[0].clientX - start.x);
      // Un gesto di lato è un cambio di scheda, non un aggiornamento.
      if (now === null && (dx > 12 && dx > dy)) { start = null; return; }
      set(dy > READY ? "ready" : dy > 30 ? "pull" : null);
    };
    const up = async () => {
      if (!start || busy) return;
      start = null;
      if (now !== "ready") { set(null); return; }
      busy = true; set("busy");
      try { await fn.current(); } finally {
        setTimeout(() => { busy = false; if (alive) set(null); }, 500);
      }
    };
    const cancel = () => { if (!busy) { start = null; set(null); } };
    box.addEventListener("touchstart", down, { passive: true });
    box.addEventListener("touchmove", move, { passive: true });
    box.addEventListener("touchend", up, { passive: true });
    box.addEventListener("touchcancel", cancel, { passive: true });
    return () => {
      alive = false; setPhase(null);
      box.removeEventListener("touchstart", down); box.removeEventListener("touchmove", move);
      box.removeEventListener("touchend", up); box.removeEventListener("touchcancel", cancel);
    };
  }, [enabled]);
  return phase;
}
