// Segnali in palestra che non dipendono dal server: suono di fine recupero e schermo acceso.
import { useEffect } from "react";

let ctx = null;

// Safari attiva l'audio solo dentro un tocco: si chiama quando l'atleta conferma la serie.
// Su iPhone Web Audio di base segue l'interruttore silenzioso: con audioSession "playback" (iOS 17+)
// il suono del timer si sente anche con il telefono in silenzioso, come un'app di musica.
export function unlockAudio() {
  try {
    if (navigator.audioSession && navigator.audioSession.type !== "playback") navigator.audioSession.type = "playback";
  } catch { /* non supportato */ }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ctx) ctx = new AC();
    if (ctx.state !== "running") ctx.resume().catch(() => {});
    // Un suono muto brevissimo dentro il tocco "sblocca" davvero l'uscita audio su Safari.
    const osc = ctx.createOscillator(); const gain = ctx.createGain();
    gain.gain.value = 0.00001; osc.connect(gain).connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.02);
  } catch { /* audio non disponibile */ }
}

// Al ritorno in primo piano Safari può aver sospeso l'audio: lo riprendo.
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && ctx && ctx.state !== "running") ctx.resume().catch(() => {});
  });
}

// Vibrazione: dove c'è navigator.vibrate (Android) si usa quella. Su iPhone Safari non la offre alle pagine:
// da iOS 18 l'interruttore nativo (<input switch>) dà un piccolo colpo quando cambia, e lo uso come ripiego.
// Non è garantito: funziona soprattutto subito dopo un tocco.
export function haptic(pattern = [200, 100, 200]) {
  try { if (navigator.vibrate && navigator.vibrate(pattern)) return; } catch { /* */ }
  try {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox"; input.setAttribute("switch", "");
    label.style.cssText = "position:fixed;left:-9999px;opacity:0;pointer-events:none";
    label.appendChild(input); document.body.appendChild(label);
    const pulses = Math.max(1, Math.ceil(pattern.length / 2));
    for (let k = 0; k < pulses; k += 1) setTimeout(() => label.click(), k * 180);
    setTimeout(() => label.remove(), pulses * 180 + 200);
  } catch { /* */ }
}

// Suoni di fine recupero, fatti con Web Audio (niente file da scaricare). Ogni suono è una sequenza di note
// [secondi dall'inizio, frequenza, durata, tipo]; "lungo" la ripete fino a circa 3 secondi.
export const SOUNDS = [
  { key: "campana", label: "Campana", notes: [[0, 880, 1.4, "sine"], [0, 1760, 0.9, "sine"], [0.7, 660, 1.4, "sine"]] },
  { key: "bip", label: "Bip", notes: [[0, 880, 0.18, "square"], [0.25, 880, 0.18, "square"], [0.5, 1320, 0.3, "square"]] },
  { key: "gong", label: "Gong", notes: [[0, 196, 2.2, "sine"], [0, 392, 1.6, "triangle"], [0.02, 587, 1.2, "sine"]] },
  { key: "sveglia", label: "Sveglia", notes: [0, 0.14, 0.28, 0.42].map(t => [t, 1046, 0.1, "square"]) },
  { key: "marimba", label: "Marimba", notes: [[0, 523, 0.35, "triangle"], [0.18, 659, 0.35, "triangle"], [0.36, 784, 0.5, "triangle"]] },
  { key: "telefono", label: "Suono delle notifiche del telefono", notes: [] },
  { key: "nessuno", label: "Solo vibrazione", notes: [] },
];
const PREFS_KEY = "app.training.sound";
export const DEFAULT_SOUND = { sound: "campana", long: true, volume: 0.8, vibrate: true, notify: true };
export const readSoundPrefs = () => { try { return { ...DEFAULT_SOUND, ...JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") }; } catch { return { ...DEFAULT_SOUND }; } };
export const writeSoundPrefs = prefs => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* */ } };

// Durata di un suono (per ripeterlo): fine dell'ultima nota.
const span = notes => Math.max(0, ...notes.map(([t, , d]) => t + d));

export function playSound(key, { long = false, volume = 0.8 } = {}) {
  const sound = SOUNDS.find(x => x.key === key);
  if (!sound?.notes.length) return;
  unlockAudio();
  if (ctx && ctx.state !== "running") { ctx.resume().then(() => play(sound, long, volume)).catch(() => {}); return; }
  play(sound, long, volume);
}

function play(sound, long, volume) {
  try {
    if (!ctx || ctx.state !== "running") return;
    const len = span(sound.notes) + 0.25;
    const times = long ? Math.max(1, Math.round(3 / len)) : 1;
    const t0 = ctx.currentTime + 0.03;
    for (let r = 0; r < times; r += 1) {
      for (const [at, freq, dur, type] of sound.notes) {
        const start = t0 + r * len + at;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.value = freq;
        const peak = Math.max(0.0002, (type === "square" ? 0.12 : 0.4) * volume);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(peak, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        osc.connect(gain).connect(ctx.destination);
        osc.start(start);
        osc.stop(start + dur + 0.05);
      }
    }
  } catch { /* */ }
}

// Notifiche locali (dal service worker dell'app). Il permesso si chiede solo dopo un tocco dell'atleta.
export const notificationsSupported = () => typeof window !== "undefined" && "Notification" in window && "serviceWorker" in navigator;
export const notificationPermission = () => (notificationsSupported() ? Notification.permission : "unsupported");
export async function askNotificationPermission() {
  if (!notificationsSupported()) return "unsupported";
  try { return await Notification.requestPermission(); } catch { return Notification.permission; }
}
export async function showLocalNotification(title, { body = "", tag, silent = false, url } = {}) {
  if (notificationPermission() !== "granted") return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const options = { body, tag, renotify: Boolean(tag), silent, icon: "brand/icona-512.png", badge: "brand/icona-512.png", vibrate: [300, 120, 300, 120, 300], data: { url } };
    if (reg) await reg.showNotification(title, options);
    else new Notification(title, options);
    return true;
  } catch { return false; }
}

// Fine recupero: suono scelto (più lungo se richiesto), vibrazione e, con l'app in secondo piano
// o con il suono del telefono, una notifica.
export function restOverSignal(next = "", prefs = readSoundPrefs()) {
  if (prefs.vibrate) haptic(prefs.long ? [400, 150, 400, 150, 600] : [200, 100, 200]);
  const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
  if (!hidden && prefs.sound !== "telefono") playSound(prefs.sound, prefs);
  if (prefs.notify && (hidden || prefs.sound === "telefono")) {
    showLocalNotification("Recupero finito", { body: next ? `Tocca a te: ${next}` : "Riprendi con la prossima serie", tag: "rest", silent: false, url: location.hash });
  }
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
