import { useEffect, useMemo, useState } from "react";
import "../../styles/metodo-2212.css";
import { practiceDiff, resolvePractice } from "../../lib/practice.js";
import { useRefreshPractice } from "../../lib/practiceProvider.jsx";
import { useUnsavedGuard } from "../../lib/unsavedGuard.jsx";
import { loadPracticeRows, savePracticeRow } from "./practiceApi.js";
import TrainingRules from "./TrainingRules.jsx";
import NutritionRules from "./NutritionRules.jsx";
import { SwitchRow } from "./fields.jsx";

// Regole di allenamento e alimentazione (Nave 21/12). Con coachId si scrivono quelle del coach (sopra quelle del suo
// studio, se c'è studioId); con il solo studioId quelle dello studio. area: "training" | "nutrition", vuoto = tutte e due.
// footer: chi ospita l'editor (la configurazione a passi) disegna lui la barra in fondo, con { dirty, busy, save, cancel }.
export default function PracticeEditor({ studioId = null, coachId = null, area = null, readOnly = false, footer = null }) {
  const refresh = useRefreshPractice();
  const [saved, setSaved] = useState(null); // { parent, own, locked, studioLocked }
  const [rules, setRules] = useState(null);
  const [locked, setLocked] = useState(false);
  const [state, setState] = useState("idle"); // idle | saving | saved | error | failed

  useEffect(() => {
    let active = true;
    setSaved(null); setRules(null); setState("idle");
    loadPracticeRows({ studioId, coachId }).then(({ studio, coach }) => {
      if (!active) return;
      const parent = coachId ? resolvePractice(studio) : resolvePractice();
      const studioLocked = Boolean(coachId && studio?.locked);
      const own = studioLocked ? null : coachId ? coach : studio;
      setSaved({ parent, own: resolvePractice(parent, own), locked: Boolean(studio?.locked), studioLocked });
      setRules(resolvePractice(parent, own));
      setLocked(Boolean(studio?.locked));
    }).catch(() => active && setState("failed"));
    return () => { active = false; };
  }, [studioId, coachId]);

  const forStudio = !coachId;
  const dirty = useMemo(() => Boolean(rules && saved)
    && (JSON.stringify(rules) !== JSON.stringify(saved.own) || (forStudio && locked !== saved.locked)), [rules, saved, locked, forStudio]);
  useUnsavedGuard(dirty, "le regole");

  if (state === "failed") return <><div className="notice error" role="alert">Non riesco a leggere le regole. Controlla la connessione e riprova.</div>{footer?.({ dirty: false })}</>;
  if (!rules) return <><p className="muted">Caricamento…</p>{footer?.({ dirty: false })}</>;

  const off = readOnly || saved.studioLocked;
  const set = (key, patch) => { setRules(r => ({ ...r, [key]: { ...r[key], ...patch } })); setState("idle"); };
  const reset = (key, keys) => set(key, Object.fromEntries(keys.map(k => [k, saved.parent[key][k]])));
  const save = async () => {
    // Numeri rimasti a metà o fuori misura: si sistemano qui (vuoto = valore ereditato).
    const clean = resolvePractice(saved.parent, rules);
    const settings = { ...practiceDiff(clean, saved.parent), ...(forStudio && locked ? { locked: true } : {}) };
    setState("saving");
    try {
      await savePracticeRow({ studioId, coachId }, settings);
      setRules(clean); setSaved(s => ({ ...s, own: clean, locked })); setState("saved");
      refresh();
      return true;
    } catch { setState("error"); return false; }
  };
  const cancel = () => { setRules(saved.own); setLocked(saved.locked); setState("idle"); };
  const props = { rules, parent: saved.parent, set, reset, readOnly: off };
  const custom = Object.keys(practiceDiff(rules, saved.parent)).length > 0;

  return (
    <div className="ios-form pm-editor">
      {saved.studioLocked && <div className="notice">Il titolare dello studio ha scelto regole uguali per tutti i coach: qui le vedi, si cambiano solo da quelle dello studio.</div>}
      {(!area || area === "training") && <>{!area && <h2 className="pm-area">Allenamento</h2>}<TrainingRules {...props} /></>}
      {(!area || area === "nutrition") && <>{!area && <h2 className="pm-area">Alimentazione</h2>}<NutritionRules {...props} /></>}
      {forStudio && (
        <ul className="ios-group pm-lock">
          <SwitchRow label="Regole uguali per tutti i coach" hint="Acceso: ogni coach dello studio usa queste, senza cambiarle" checked={locked} disabled={off} onChange={v => { setLocked(v); setState("idle"); }} />
        </ul>
      )}
      {!off && (
        <>
          {custom && !dirty && (
            <button type="button" className="btn link" onClick={() => { setRules(resolvePractice(saved.parent)); setState("idle"); }}>
              {forStudio ? "Torna a tutte le regole di base dell'app" : "Torna a tutte le regole di partenza"}
            </button>
          )}
          {state === "error" && <div className="notice error" role="alert">Non riesco a salvare. Riprova.</div>}
          {!footer && (dirty || state === "saving" || state === "saved") && (
            <div className="sticky-actions pm-save" role="status">
              <button type="button" className="btn block" disabled={!dirty || state === "saving"} onClick={save}>{state === "saving" ? "Salvo…" : dirty ? "Salva le regole" : "Salvato"}</button>
              {dirty && <button type="button" className="btn ghost" disabled={state === "saving"} onClick={cancel}>Annulla</button>}
            </div>
          )}
        </>
      )}
      {footer?.({ dirty: dirty && !off, busy: state === "saving", save, cancel })}
    </div>
  );
}
