import { useRef, useState } from "react";

// Riordino trascinando una maniglia: la riga segue il dito e scambia posto con le vicine
// quando supera la loro metà. onMove(da, a) aggiorna l'elenco e può restituire l'indice finale della riga.
export default function useReorder(onMove) {
  const [drag, setDrag] = useState(null); // { index, dy }
  const items = useRef([]);
  const st = useRef(null);

  const handleProps = index => ({
    onPointerDown: e => {
      if (e.button > 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      st.current = { index, y: e.clientY, offset: 0 };
      setDrag({ index, dy: 0 });
    },
    onPointerMove: e => {
      const s = st.current;
      if (!s) return;
      let dy = e.clientY - s.y + s.offset;
      const cur = items.current[s.index];
      const h = cur?.offsetHeight || 0;
      const next = items.current[s.index + 1];
      const prev = items.current[s.index - 1];
      // onMove può restituire dove è finita la riga (es. un superset che si sposta tutto insieme):
      // se non è il vicino, la riga riparte da ferma nella nuova posizione.
      const step = (to, shift) => {
        const at = onMove(s.index, to);
        if (typeof at === "number" && at !== to) { s.index = at; s.y = e.clientY; s.offset = 0; dy = 0; return; }
        s.offset += shift; s.index = to; dy += shift;
      };
      if (next && dy > (next.offsetHeight + 8) / 2) step(s.index + 1, -(next.offsetHeight + 8));
      else if (prev && dy < -(prev.offsetHeight + 8) / 2) step(s.index - 1, prev.offsetHeight + 8);
      setDrag({ index: s.index, dy, h });
    },
    onPointerUp: () => { st.current = null; setDrag(null); },
    onPointerCancel: () => { st.current = null; setDrag(null); },
    onKeyDown: e => {
      if (e.key === "ArrowUp" && index > 0) { e.preventDefault(); onMove(index, index - 1); }
      if (e.key === "ArrowDown") { e.preventDefault(); onMove(index, index + 1); }
    },
  });

  const itemProps = index => ({
    ref: el => { items.current[index] = el; },
    "data-dragging": drag?.index === index ? "true" : undefined,
    style: drag?.index === index ? { transform: `translateY(${drag.dy}px)`, zIndex: 5, position: "relative" } : undefined,
  });

  return { handleProps, itemProps, dragging: drag !== null };
}
