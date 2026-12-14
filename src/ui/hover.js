import { useEffect, useRef } from "react";

// Computer con il mouse (non telefono o tablet): i sottomenu si aprono al passaggio (Nave 12/12).
// Un touch (anche su un PC con schermo touch) non apre niente al passaggio: lì vale solo il tocco.
let lastPointer = "mouse";
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", e => { lastPointer = e.pointerType || "mouse"; }, { capture: true, passive: true });
}
export const canHover = () => typeof window !== "undefined"
  && lastPointer === "mouse"
  && Boolean(window.matchMedia?.("(hover: hover) and (pointer: fine)").matches);

// Apre dopo che il mouse si è fermato un attimo sul pulsante (passarci sopra per sbaglio non apre niente)
// e chiude solo dopo che il mouse è rimasto fuori sia dal pulsante sia dal menu per un po' (Nave 14/12:
// «troppo sensibili»): c'è il tempo di attraversare lo spazio tra i due e di uscire di poco dal bordo.
export function useHoverIntent(setOpen, closeDelay = 450, openDelay = 140) {
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const enter = () => {
    if (!canHover()) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(true), openDelay);
  };
  const leave = () => {
    if (!canHover()) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(false), closeDelay);
  };
  // Dentro il menu già aperto basta annullare la chiusura, senza riaprire.
  const keep = () => clearTimeout(timer.current);
  return {
    handlers: { onMouseEnter: enter, onMouseLeave: leave },
    menuHandlers: { onMouseEnter: keep, onMouseLeave: leave },
    cancel: keep,
  };
}

// «Mira» verso il sottomenu (come i menu del Mac): se il mouse si sta muovendo in diagonale verso il
// sottomenu aperto, passare sopra le altre voci non lo cambia. Restituisce aiming(rect) da chiamare quando il
// mouse entra in un'altra voce.
export function useMenuAim(active) {
  const pts = useRef([]);
  useEffect(() => {
    if (!active) return undefined;
    const move = e => { pts.current.push({ x: e.clientX, y: e.clientY, t: performance.now() }); if (pts.current.length > 4) pts.current.shift(); };
    document.addEventListener("mousemove", move, { passive: true });
    return () => { document.removeEventListener("mousemove", move); pts.current = []; };
  }, [active]);
  return rect => {
    if (!rect || pts.current.length < 2) return false;
    const cur = pts.current[pts.current.length - 1];
    const prev = pts.current[0];
    if (performance.now() - cur.t > 140) return false; // il mouse si è fermato: vale la voce sotto
    const toRight = rect.left >= cur.x - 4;
    const edge = toRight ? rect.left : rect.right;
    const top = { x: edge, y: rect.top - 20 };
    const bottom = { x: edge, y: rect.bottom + 20 };
    return inTriangle(cur, prev, top, bottom) || (cur.x - prev.x) * (toRight ? 1 : -1) > Math.abs(cur.y - prev.y) * 0.6;
  };
}

export function inTriangle(p, a, b, c) {
  const s = (p1, p2, p3) => (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);
  const d1 = s(p, a, b), d2 = s(p, b, c), d3 = s(p, c, a);
  const neg = d1 < 0 || d2 < 0 || d3 < 0;
  const pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}
