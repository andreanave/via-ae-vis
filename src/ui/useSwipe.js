import { useEffect, useRef } from "react";

// Scorrimento orizzontale del dito su un'area (cambiare giorno, scheda o tornare indietro dal bordo).
// Ignora i gesti che partono da campi, righe con lo swipe proprio, barre che scorrono da sole o pannelli aperti.
const IGNORE = "input, textarea, select, [data-no-swipe], .swipe-row, .sheet-layer, .rt-layer, .stepper-ios";
const scrollsX = el => {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 2 && /(auto|scroll)/.test(getComputedStyle(n).overflowX)) return true;
  }
  return false;
};

// Nel browser (non installata) Safari e Chrome hanno già il loro "indietro" dal bordo: il nostro farebbe
// tornare indietro due volte, quindi lo usiamo solo nell'app installata.
const installed = () => typeof window !== "undefined" && (window.navigator.standalone === true
  || window.matchMedia?.("(display-mode: standalone)").matches || window.matchMedia?.("(display-mode: fullscreen)").matches);

export function useSwipe(ref, handlers = {}) {
  const h = useRef(handlers);
  h.current = handlers;
  const min = handlers.min || 70;
  useEffect(() => {
    const el = ref?.current || (ref === "document" ? document : null);
    if (!el) return undefined;
    let start = null;
    const down = e => {
      const t = e.touches?.[0];
      if (!t || e.touches.length > 1 || e.target.closest?.(IGNORE) || document.documentElement.classList.contains("sheet-open")) { start = null; return; }
      start = { x: t.clientX, y: t.clientY, at: Date.now(), edge: t.clientX < 24, scroller: scrollsX(e.target) };
    };
    const up = e => {
      if (!start) return;
      const t = e.changedTouches?.[0];
      const dx = t.clientX - start.x, dy = t.clientY - start.y;
      const s = start; start = null;
      if (Math.abs(dx) < min || Math.abs(dy) > Math.abs(dx) * 0.6 || Date.now() - s.at > 700) return;
      if (s.edge && dx > 0) { if (h.current.onEdgeBack && installed()) h.current.onEdgeBack(); return; }
      if (s.scroller) return;
      if (dx < 0) h.current.onLeft?.(); else h.current.onRight?.();
    };
    el.addEventListener("touchstart", down, { passive: true });
    el.addEventListener("touchend", up, { passive: true });
    return () => { el.removeEventListener("touchstart", down); el.removeEventListener("touchend", up); };
  }, [ref, min]);
}
