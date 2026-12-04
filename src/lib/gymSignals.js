// Segnali in palestra che non dipendono dal server: suono di fine recupero e schermo acceso.
import { useEffect } from "react";

let ctx = null;

// Safari attiva l'audio solo dentro un tocco: si chiama quando l'atleta conferma la serie.
export function unlockAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ctx) ctx = new AC();
    if (ctx.state === "suspended") ctx.resume();
  } catch { /* audio non disponibile */ }
}

// Tre toni brevi. Su iPhone funziona con l'app in primo piano; la vibrazione solo dove il telefono la supporta.
export function restOverSignal() {
  try {
    navigator.vibrate?.([200, 100, 200]);
  } catch { /* */ }
  try {
    if (!ctx || ctx.state !== "running") return;
    const t0 = ctx.currentTime + 0.02;
    [0, 0.22, 0.44].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = i === 2 ? 1320 : 880;
      gain.gain.setValueAtTime(0.0001, t0 + offset);
      gain.gain.exponentialRampToValueAtTime(0.35, t0 + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + offset + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0 + offset);
      osc.stop(t0 + offset + 0.2);
    });
  } catch { /* */ }
}

// Tiene acceso lo schermo finché la seduta è aperta. Il browser rilascia il blocco quando l'app va in
// secondo piano: lo richiede di nuovo al ritorno. Dove l'API non c'è, non fa nulla.
export function useWakeLock(active) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return undefined;
    let lock = null;
    let stopped = false;
    const request = async () => {
      if (stopped || document.visibilityState !== "visible" || (lock && !lock.released)) return;
      try { lock = await navigator.wakeLock.request("screen"); } catch { lock = null; }
    };
    const onVisible = () => { if (document.visibilityState === "visible") request(); };
    request();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisible);
      lock?.release?.().catch(() => {});
    };
  }, [active]);
}
