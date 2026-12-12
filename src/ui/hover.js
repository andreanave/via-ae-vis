import { useEffect, useRef } from "react";

// Computer con il mouse (non telefono o tablet): i sottomenu si aprono al passaggio (Nave 12/12).
export const canHover = () => typeof window !== "undefined" && Boolean(window.matchMedia?.("(hover: hover) and (pointer: fine)").matches);

// Apre al passaggio del mouse e chiude poco dopo che il mouse è uscito sia dal pulsante sia dal menu
// (il ritardo lascia il tempo di attraversare lo spazio tra i due). Sui touch non fa niente.
export function useHoverIntent(setOpen, delay = 260) {
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const enter = () => { if (!canHover()) return; clearTimeout(timer.current); setOpen(true); };
  const leave = () => { if (!canHover()) return; clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(false), delay); };
  return { handlers: { onMouseEnter: enter, onMouseLeave: leave } };
}
