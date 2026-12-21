import { useSyncExternalStore } from "react";

// Tre misure per la console del coach e del master (Nave 21/12): telefono, tablet, computer.
// Le stesse soglie sono in src/styles/desk.css.
export const TABLET_MIN = 700;
export const DESK_MIN = 1200;

export const sizeFor = width => (width >= DESK_MIN ? "desk" : width >= TABLET_MIN ? "tablet" : "phone");

const queries = () => [TABLET_MIN, DESK_MIN].map(w => window.matchMedia(`(min-width: ${w}px)`));
const subscribe = cb => {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const list = queries();
  list.forEach(q => q.addEventListener("change", cb));
  return () => list.forEach(q => q.removeEventListener("change", cb));
};
const read = () => {
  if (typeof window === "undefined" || !window.matchMedia) return "phone";
  const [tablet, desk] = queries();
  return desk.matches ? "desk" : tablet.matches ? "tablet" : "phone";
};

// "phone" | "tablet" | "desk", aggiornato quando la finestra cambia misura o il tablet ruota.
export const useDesk = () => useSyncExternalStore(subscribe, read, () => "phone");
