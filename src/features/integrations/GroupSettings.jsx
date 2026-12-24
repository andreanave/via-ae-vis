import { useEffect, useState } from "react";
import { loadGroupSettings, saveGroupSettings, GROUP_DEFAULTS } from "./connectionsApi.js";

const CHOICES = [
  ["group_videos", "Video da mandare", "A fine seduta ricorda all'atleta i video che hai chiesto e non sono ancora arrivati."],
  ["group_appointments", "Appuntamenti", "Promemoria e cambi degli appuntamenti condivisi: solo giorno e ora."],
  ["group_program", "Scheda nuova", "Avvisa quando attivi una scheda."],
];

// Cosa scrive il bot nei gruppi di questo coach (Nave 23/12). Vale per tutti i suoi gruppi, si salva da solo.
export default function GroupSettings({ coachId }) {
  const [s, setS] = useState(null);
  const [state, setState] = useState("");
  const [welcome, setWelcome] = useState("");
  useEffect(() => {
    loadGroupSettings(coachId).then(r => { setS(r); setWelcome(r.welcome); }).catch(() => setState("load"));
  }, [coachId]);
  const change = async patch => {
    const before = s;
    setS({ ...s, ...patch }); setState("");
    try { await saveGroupSettings(coachId, { ...GROUP_DEFAULTS, ...s, ...patch }); setState("saved"); setTimeout(() => setState(x => (x === "saved" ? "" : x)), 1500); }
    catch { setS(before); setState("error"); }
  };
  if (state === "load") return <p className="error" role="alert">Non riesco a caricare le impostazioni dei gruppi. Riprova tra poco.</p>;
  if (!s) return null;
  return (
    <details className="conn-help">
      <summary>Cosa scrive il bot nei gruppi</summary>
      <div className="conn-choices">
        {CHOICES.map(([key, label, hint]) => (
          <label key={key} className="conn-choice">
            <span><strong>{label}</strong><small className="muted">{hint}</small></span>
            <input type="checkbox" role="switch" className="ios-switch" checked={s[key]} onChange={e => change({ [key]: e.target.checked })} />
          </label>
        ))}
        <div className="conn-welcome">
          <label htmlFor="tg-welcome"><strong>Il tuo saluto</strong><small className="muted">Il bot lo scrive quando colleghi un gruppo. Facoltativo.</small></label>
          <textarea id="tg-welcome" className="input" rows={3} maxLength={500} autoCapitalize="sentences" enterKeyHint="done"
            placeholder="Es. Qui ci scambiamo video e correzioni. Rispondo entro sera."
            value={welcome} onChange={e => setWelcome(e.target.value)}
            onBlur={() => welcome.trim() !== s.welcome && change({ welcome: welcome.trim() })} />
        </div>
        <p className="muted small" role="status">{state === "saved" ? "Salvato." : "Vale per tutti i tuoi gruppi. Quello che scrivi si salva da solo."}</p>
        {state === "error" && <p className="error" role="alert">Non sono riuscito a salvare. Riprova.</p>}
      </div>
    </details>
  );
}
