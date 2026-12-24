// Notifiche push della web app: iscrizione del dispositivo e fine recupero programmata sul server.
// Su iPhone funzionano solo con l'app aggiunta alla schermata Home (iOS 16.4 o successivo);
// le notifiche dell'iPhone arrivano anche su Apple Watch.
import { supabase } from "./supabase.js";
import { FUNCTIONS_URL } from "./connections.js";
import { buildDay } from "./dayPlan.js";
import { b64u } from "../../supabase/functions/_shared/webpush.js";

export const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const isStandalone = () => window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
// Su iPhone dentro Safari (non installata) il push non esiste: serve "Aggiungi a Home".
export const pushNeedsInstall = () => isIos() && !isStandalone();

// «Su questo dispositivo le notifiche le voglio», ricordato per persona. L'iscrizione del browser può sparire da sola
// (aggiornamento forzato, uscita dall'account, pulizia di iOS): con questo segno l'app la rifà senza chiedere niente.
const WANT = userId => `app.push.on.${userId}`;
const LEGACY = "app.push.on"; // prima del 24/12 il segno era uno solo per dispositivo
const store = () => { try { return globalThis.localStorage; } catch { return null; } };
export function pushWanted(userId, storage = store()) {
  try {
    if (!userId) return false;
    if (storage.getItem(LEGACY) === "1") { storage.setItem(WANT(userId), "1"); storage.removeItem(LEGACY); }
    return storage.getItem(WANT(userId)) === "1";
  } catch { return false; }
}
function setWanted(userId, on, storage = store()) {
  try { on ? storage.setItem(WANT(userId), "1") : storage.removeItem(WANT(userId)); storage.removeItem(LEGACY); } catch { /* */ }
}

async function registration() {
  const reg = await navigator.serviceWorker.getRegistration();
  if (reg?.active) return reg;
  // Prima apertura: il service worker si sta ancora installando.
  const ready = await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 8000))]);
  if (!ready) throw new Error("noworker");
  return ready;
}

export async function currentSubscription() {
  if (!pushSupported()) return null;
  try { return await (await registration()).pushManager.getSubscription(); } catch { return null; }
}

const sameKey = (sub, key) => b64u.encode(sub.options?.applicationServerKey || new Uint8Array()) === key;

async function subscribe() {
  const res = await fetch(`${FUNCTIONS_URL}/avvisi?azione=chiave`);
  const { key } = await res.json();
  if (!key) throw new Error("nokey");
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, key)) { await sub.unsubscribe(); sub = null; }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u.decode(key) });
  const json = sub.toJSON();
  const { error } = await supabase.rpc("push_subscribe", { ep: json.endpoint, key: json.keys.p256dh, secret: json.keys.auth, ua: deviceName() });
  if (error) throw error;
  return sub;
}

// Chiede il permesso (deve partire da un tocco), iscrive il dispositivo e lo salva per l'utente.
export async function enablePush(userId) {
  if (!pushSupported()) throw new Error("unsupported");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error(permission === "denied" ? "denied" : "dismissed");
  await subscribe();
  setWanted(userId, true);
}

export async function disablePush(userId) {
  setWanted(userId, false);
  const sub = await currentSubscription();
  if (sub) {
    await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    await sub.unsubscribe().catch(() => false);
  }
}

// All'apertura: se qui le notifiche erano accese ma l'iscrizione non c'è più (o il server l'ha tolta), la rifà in silenzio.
// Restituisce true se ha dovuto riparare qualcosa.
export async function ensurePush(userId) {
  if (!pushWanted(userId) || !pushSupported() || Notification.permission !== "granted" || navigator.onLine === false) return false;
  const sub = await currentSubscription();
  if (sub) {
    const { data, error } = await supabase.from("push_subscriptions").select("id").eq("endpoint", sub.endpoint).limit(1);
    if (error || data?.length) return false;
  }
  await subscribe();
  return true;
}

// Uscita dall'account: questo dispositivo smette di ricevere gli avvisi di chi esce. Il segno resta, così al
// prossimo accesso della stessa persona le notifiche tornano da sole. Mai più di 3 secondi: non deve bloccare l'uscita.
export async function releasePush() {
  const go = async () => {
    if (!pushSupported()) return;
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (!sub) return;
    await Promise.allSettled([supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint), sub.unsubscribe()]);
  };
  await Promise.race([go().catch(() => {}), new Promise(r => setTimeout(r, 3000))]);
}

// Stato delle notifiche su questo dispositivo: "install" (iPhone, prima va aggiunta alla Home), "unsupported",
// "denied" (bloccate nel telefono), "on", "off".
export async function pushState() {
  if (pushNeedsInstall()) return "install";
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission !== "granted") return "off";
  return (await currentSubscription()) ? "on" : "off";
}

export async function loadDevices() {
  const { data, error } = await supabase.from("push_subscriptions").select("id, endpoint, user_agent, created_at, last_ok_at").order("created_at");
  if (error) throw error;
  return data || [];
}

export const removeDevice = async id => { const { error } = await supabase.from("push_subscriptions").delete().eq("id", id); if (error) throw error; };

export function deviceName(ua = navigator.userAgent) {
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iPad";
  if (/Android/.test(ua)) return "Android";
  if (/Macintosh/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows";
  return "Browser";
}

// Fine recupero anche con il telefono bloccato: il server manda la push all'ora di fine a tutti i dispositivi
// iscritti dell'account (anche se la seduta è aperta in un'altra finestra, per esempio Chrome invece dell'app
// dalla Home). Senza dispositivi iscritti il server non manda niente. Gli errori non fermano la seduta.
export function scheduleRestPush(endsAt, body, url) {
  if (!endsAt) return;
  supabase.rpc("rest_push_schedule", { due: new Date(endsAt).toISOString(), t: "Recupero finito", b: body || "Riprendi con la prossima serie", u: url || "/" })
    .then(() => {}, () => {});
}
export function cancelRestPush() {
  supabase.rpc("rest_push_cancel").then(() => {}, () => {});
}

// Prova: il server manda una notifica a questo account tra pochi secondi (stessa strada della fine recupero).
export async function sendTestPush() {
  const { error } = await supabase.rpc("rest_push_schedule", {
    due: new Date(Date.now() + 5000).toISOString(), t: "Notifica di prova", b: "Se la vedi a telefono bloccato, le notifiche funzionano.", u: "/notifiche/impostazioni",
  });
  if (error) throw error;
}

// Integratori: orari dei prossimi 7 giorni dal piano alimentare, mandati al server che li notifica all'ora
// (salta quelli già segnati come presi). Si riscrive solo quando cambiano; gli orari passati il server li ignora.
const SUPP_FLAG = "app.push.supp";
// Fuso di riferimento del piano (revisione 5/12 sera): orari e giorni degli integratori sono quelli di Roma,
// lo stesso fuso con cui il server scrive l'ora nella notifica. Un telefono in viaggio riceve l'avviso all'ora di
// Roma e lo legge con quell'ora, senza giorni sfasati. L'orario di fine recupero (una durata) non c'entra.
export const PLAN_TZ = "Europe/Rome";
const tzParts = (date, timeZone) => Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone, hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
  .formatToParts(date).filter(p => p.type !== "literal").map(p => [p.type, Number(p.value)]));
// Istante UTC che a Roma è y-m-d h:min (ora legale compresa).
export function zonedInstant(y, m, d, h, min, timeZone = PLAN_TZ) {
  const want = Date.UTC(y, m - 1, d, h, min);
  let t = want;
  for (let i = 0; i < 3; i++) {
    const p = tzParts(new Date(t), timeZone);
    const diff = want - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    if (!diff) break;
    t += diff;
  }
  return new Date(t);
}
export function supplementSchedule({ content, times }, from = new Date(), days = 7, timeZone = PLAN_TZ) {
  const out = [];
  const today = tzParts(from, timeZone);
  for (let i = 0; i < days; i++) {
    // Giorno di calendario a Roma; il Date a mezzogiorno serve solo a scegliere il tipo di giorno del piano.
    const date = new Date(today.year, today.month - 1, today.day + i, 12);
    const y = date.getFullYear(), mo = date.getMonth() + 1, d = date.getDate();
    const day = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    // now = inizio giornata: nessun integratore risulta già passato.
    const start = new Date(y, mo - 1, d, 0, 0);
    for (const it of buildDay({ content, date, now: start, times }).items) {
      if (it.kind !== "supplement" || it.workout) continue;
      const [h, m] = it.time.split(":").map(Number);
      out.push({ day, key: it.supplementKey, due: zonedInstant(y, mo, d, h, m, timeZone).toISOString() });
    }
  }
  return out;
}
export function syncSupplementPushes(userId, items) {
  const sig = JSON.stringify([userId, items]);
  try { if (localStorage.getItem(SUPP_FLAG) === sig) return; } catch { /* */ }
  supabase.rpc("supplement_push_sync", { items }).then(({ error }) => {
    if (!error) try { localStorage.setItem(SUPP_FLAG, sig); } catch { /* */ }
  }, () => {});
}
