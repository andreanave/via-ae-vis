import { useCallback, useEffect, useState } from "react";
import { BellRing, Check } from "lucide-react";
import {
  currentSubscription, disablePush, enablePush, isIos, loadDevices, pushState, removeDevice, sendTestPush,
} from "../../lib/push.js";
import InstallHelp from "./InstallHelp.jsx";

const when = t => (t ? new Date(t).toLocaleDateString("it-IT", { day: "numeric", month: "short" }) : "");
const ERRORS = {
  dismissed: "Non hai dato il permesso. Riprova e tocca «Consenti».",
  unsupported: "Questo browser non riceve notifiche.",
  nokey: "Le notifiche non sono ancora pronte sul server. Riprova tra qualche minuto.",
  noworker: "L'app sta finendo di prepararsi. Chiudila, riaprila e riprova.",
};
const errorText = e => ERRORS[e?.message] || (navigator.onLine === false ? "Sei senza rete: riprova quando torna." : "Non sono riuscito ad attivarle. Riprova.");

// Notifiche bloccate: il browser non lascia più chiedere, si sbloccano solo dalle impostazioni.
export function DeniedHelp() {
  const ua = navigator.userAgent;
  return (
    <div className="notice warning">
      <strong>Le notifiche sono bloccate.</strong>{" "}
      {isIos() ? "Apri Impostazioni dell'iPhone, Notifiche, cerca l'app nell'elenco e accendi «Consenti notifiche»."
        : /Android/.test(ua) ? "Tieni premuta l'icona dell'app, tocca Informazioni app, poi Notifiche, e accendile."
          : "Clicca il simbolo a sinistra dell'indirizzo, apri le autorizzazioni del sito e consenti le notifiche."}
      {" "}Poi torna qui.
    </div>
  );
}

// Stato delle notifiche qui, riletto quando si torna dalle impostazioni del telefono.
export function usePushHere() {
  const [state, setState] = useState(null);
  const refresh = useCallback(() => pushState().then(setState).catch(() => setState("unsupported")), []);
  useEffect(() => {
    refresh();
    const back = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [refresh]);
  return { state, setState, refresh };
}

export function EnableButton({ userId, onDone, label = "Attiva le notifiche" }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = async () => {
    setBusy(true); setError("");
    try { await enablePush(userId); } catch (e) { if (e?.message !== "denied") setError(errorText(e)); }
    await onDone?.();
    setBusy(false);
  };
  return (
    <>
      <button type="button" className="btn lg block" disabled={busy} onClick={go}><BellRing size={20} strokeWidth={1.75} aria-hidden="true" />{busy ? "Attivo…" : label}</button>
      {error && <div className="notice error" role="alert">{error}</div>}
    </>
  );
}

export function TestButton() {
  const [test, setTest] = useState("");
  const [error, setError] = useState("");
  const send = async () => {
    setError("");
    try { await sendTestPush(); setTest("wait"); setTimeout(() => setTest(""), 20000); } catch { setError("Non sono riuscito a mandare la prova. Riprova."); }
  };
  return (
    <>
      <button type="button" className="btn secondary block" disabled={test === "wait"} onClick={send}>{test === "wait" ? "Arriva tra pochi secondi…" : "Manda una notifica di prova"}</button>
      {test === "wait" && <p className="muted small" role="status">Blocca il telefono adesso: arriva entro 15 secondi, anche sull'orologio se è collegato.</p>}
      {error && <div className="notice error" role="alert">{error}</div>}
    </>
  );
}

// Notifiche di questo dispositivo, più l'elenco degli altri iscritti.
export default function PushCard({ userId }) {
  const { state, refresh } = usePushHere();
  const [devices, setDevices] = useState([]);
  const [here, setHere] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    const [list, sub] = await Promise.all([loadDevices().catch(() => []), currentSubscription()]);
    setDevices(list); setHere(sub?.endpoint || null);
    await refresh();
  }, [refresh]);
  useEffect(() => { reload(); }, [reload]);
  const act = async fn => {
    setBusy(true); setError("");
    try { await fn(); } catch { setError("Operazione non riuscita. Riprova."); }
    await reload(); setBusy(false);
  };
  const on = state === "on" && devices.some(d => d.endpoint === here);
  const others = devices.filter(d => d.endpoint !== here);
  return (
    <section className="hf-card conn-card" aria-labelledby="nt-push">
      <div className="conn-head">
        <BellRing strokeWidth={1.6} aria-hidden="true" />
        <h2 id="nt-push" className="hf-card-title">Su questo dispositivo</h2>
        <span className={`conn-state${on ? " on" : ""}`}>{state === null ? "…" : on ? "Attive" : "Spente"}</span>
      </div>
      {on ? (
        <>
          <p className="nt-ok"><Check size={18} strokeWidth={2.25} aria-hidden="true" />Gli avvisi arrivano anche con l'app chiusa o il telefono bloccato.</p>
          <TestButton />
          <button type="button" className="btn ghost" disabled={busy} onClick={() => act(() => disablePush(userId))}>Spegni su questo dispositivo</button>
        </>
      ) : state === "install" ? (
        <><p className="muted">Su iPhone e iPad le notifiche arrivano solo all'app aggiunta alla schermata Home. Si fa una volta sola:</p><InstallHelp /></>
      ) : state === "denied" ? <DeniedHelp />
        : state === "unsupported" ? <div className="notice warning">{ERRORS.unsupported} Puoi ricevere gli avvisi su Telegram, dai Collegamenti.</div>
          : state !== null && (
            <><p className="muted">Avvisi anche con l'app chiusa o il telefono bloccato. Da iPhone arrivano pure su Apple Watch.</p>
              <EnableButton userId={userId} onDone={reload} /></>
          )}
      {error && <div className="notice error" role="alert">{error}</div>}
      {others.length > 0 && (
        <div className="conn-health">
          <span className="eyebrow">Altri dispositivi</span>
          <ul className="lines">
            {others.map(d => (
              <li key={d.id}>
                <span style={{ flex: 1 }}>{d.user_agent || "Dispositivo"} <small className="muted">dal {when(d.created_at)}</small></span>
                <button type="button" className="btn ghost" disabled={busy} onClick={() => act(() => removeDevice(d.id))}>Togli</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
