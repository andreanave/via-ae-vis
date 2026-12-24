// Installazione della web app sulla schermata Home (telefono) o come programma (computer).
// Chrome ed Edge offrono una finestra loro (beforeinstallprompt): la teniamo da parte e la apriamo quando la persona tocca «Installa».
// Su iPhone quella finestra non esiste: si spiegano i passaggi, diversi tra Safari, Chrome e i browser dentro altre app.
import { useSyncExternalStore } from "react";
import { isIos, isStandalone } from "./push.js";

let deferred = null;
let installed = false;
let version = 0;
const listeners = new Set();
const changed = () => { version += 1; listeners.forEach(fn => fn()); };

export function watchInstall(win = window) {
  win.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferred = e; changed(); });
  win.addEventListener("appinstalled", () => { deferred = null; installed = true; changed(); });
}

export async function promptInstall() {
  if (!deferred) return "unavailable";
  const e = deferred;
  deferred = null; // si può usare una volta sola
  await e.prompt();
  const { outcome } = await e.userChoice;
  changed();
  return outcome;
}

// Da iOS 27 Safari ha tolto i tre puntini: Condividi sta dietro alle tre righe a sinistra dell'indirizzo (foto di Nave 24/12).
export const safariHasLines = (ua = navigator.userAgent) => Number(/Version\/(\d+)/.exec(ua)?.[1] || 0) >= 27;

// Dove siamo: decide quali istruzioni mostrare.
// "inapp" = browser dentro un'altra app (Instagram, Gmail, Telegram...): da lì non si può installare.
export function installPlace(ua = navigator.userAgent, ios = isIos()) {
  if (/FBAN|FBAV|Instagram|Line\/|GSA\/|Telegram|; wv\)/i.test(ua)) return "inapp";
  if (ios) return /CriOS|EdgiOS|FxiOS|OPiOS/.test(ua) ? "ios-altro" : "ios-safari";
  if (/Android/.test(ua)) return /SamsungBrowser/.test(ua) ? "samsung" : "android";
  // Su Mac anche Safari installa le app web (Archivio > Aggiungi al Dock).
  if (/Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|Edg/.test(ua)) return "mac-safari";
  return /Chrome|Edg/.test(ua) ? "computer" : "altro";
}
export const isPhone = (ua = navigator.userAgent) => isIos() || /Android/.test(ua);

export function useInstall() {
  useSyncExternalStore(fn => { listeners.add(fn); return () => listeners.delete(fn); }, () => version);
  return { standalone: isStandalone(), installed, canPrompt: Boolean(deferred), place: installPlace() };
}
