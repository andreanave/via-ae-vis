import { useSyncExternalStore } from "react";

// Tema natalizio (Nave 24/12): neve e qualche decorazione, solo dal 24 dicembre 2026 al 7 gennaio 2027.
// Dopo quella data non si vede più niente, nemmeno la voce nelle impostazioni, senza bisogno di un aggiornamento.
// Chi non lo vuole lo spegne dal profilo > Impostazioni: la scelta resta sul dispositivo, come il tema chiaro o scuro.
export const WINTER_FROM = "2026-12-24";
export const WINTER_TO = "2027-01-07"; // compreso
const KEY = "app.natale";
const SEEN = "app.natale.nevicata";
const EVENT = "app:natale";

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const winterSeason = (now = new Date()) => iso(now) >= WINTER_FROM && iso(now) <= WINTER_TO;

export const winterWanted = (storage = globalThis.localStorage) => {
  try { return storage.getItem(KEY) !== "no"; } catch { return true; }
};
export const winterOn = (now, storage) => winterSeason(now) && winterWanted(storage);

// La classe sull'elemento <html> accende le decorazioni scritte in src/styles/natale-2412.css.
export function applyWinter() {
  document.documentElement.classList.toggle("natale", winterOn());
}

export function setWinter(on) {
  try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, "no"); } catch { /* vale fino alla chiusura */ }
  applyWinter();
  window.dispatchEvent(new Event(EVENT));
}

// Il primo giorno dopo le feste l'app può essere ancora aperta: si ricontrolla quando torna in primo piano.
const subscribe = tell => {
  const check = () => { applyWinter(); tell(); };
  window.addEventListener(EVENT, tell);
  document.addEventListener("visibilitychange", check);
  return () => { window.removeEventListener(EVENT, tell); document.removeEventListener("visibilitychange", check); };
};
export const useWinter = () => useSyncExternalStore(subscribe, () => winterOn(), () => false);

// La nevicata a tutto schermo si vede una volta al giorno, alla prima apertura.
export function takeSnowfall(now = new Date(), storage = globalThis.localStorage) {
  try {
    if (storage.getItem(SEEN) === iso(now)) return false;
    storage.setItem(SEEN, iso(now));
    return true;
  } catch { return false; }
}
