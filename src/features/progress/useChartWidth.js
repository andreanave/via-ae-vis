import { useCallback, useRef, useState } from "react";

// Larghezza del disegno = larghezza vera sullo schermo (24/12). Prima ogni grafico era disegnato largo 560 e
// rimpicciolito: sul telefono numeri e date dell'asse scendevano a circa 6px. Oltre `max` torna a ingrandirsi.
export default function useChartWidth(max = 560, min = 280) {
  const [width, setWidth] = useState(max);
  const seen = useRef(null);
  const ref = useCallback(el => {
    seen.current?.disconnect();
    seen.current = null;
    if (!el) return;
    const read = () => { const w = Math.round(el.getBoundingClientRect().width); if (w) setWidth(Math.min(max, Math.max(min, w))); };
    read();
    if (typeof ResizeObserver === "undefined") return;
    seen.current = new ResizeObserver(read);
    seen.current.observe(el);
  }, [max, min]);
  return [ref, width];
}
