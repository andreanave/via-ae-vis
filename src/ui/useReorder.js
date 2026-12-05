import { useRef, useState } from "react";

// Riordino trascinando una maniglia: la riga segue il dito e scambia posto con le vicine
// quando supera la loro metà. onMove(da, a) aggiorna l'elenco.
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
      if (next && dy > (next.offsetHeight + 8) / 2) {
        s.offset -= next.offsetHeight + 8; onMove(s.index, s.index + 1); s.index += 1; dy -= next.offsetHeight + 8;
      } else if (prev && dy < -(prev.offsetHeight + 8) / 2) {
        s.offset += prev.offsetHeight + 8; onMove(s.index, s.index - 1); s.index -= 1; dy += prev.offsetHeight + 8;
      }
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
