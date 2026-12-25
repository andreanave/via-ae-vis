import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { aiToolsStatus } from "../../lib/aiRead.js";
import { readDietSource } from "../../lib/diet/dietFile.js";
import { hasDoubts } from "../../lib/diet/dietPlan.js";
import { useUnsavedGuard } from "../../lib/unsavedGuard.jsx";
import DietDoubts from "./DietDoubts.jsx";
import { dietAi } from "./dietAi.js";
import PlanSuggestions from "./PlanSuggestions.jsx";
import PlanView from "./PlanView.jsx";

const READ_BY = { fiber: "dal PDF di Fiber", dispositivo: "dal file", ia: "con l'IA" };

// Controllo del piano appena letto, prima di salvarlo. draft: { plan, file, images, text, by, title, validFrom }.
// onSave(true) salva e attiva, onSave(false) lascia una bozza: i dubbi restano segnati e si finiscono dopo.
export default function DietReview({ self = false, draft, onChange, diet = null, athleteName = "", busy, error, onSave, onCancel }) {
  const { plan, file, images = [], text = "", by } = draft;
  const [ai, setAi] = useState(false);
  const [reading, setReading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [urls, setUrls] = useState([]);
  useUnsavedGuard(true, "il piano importato");
  // Sul telefono il menu «Nuovo piano» sta in fondo alla pagina: il controllo si apre dall'inizio.
  const top = useRef(null);
  useEffect(() => { top.current?.scrollIntoView({ block: "start" }); }, []);
  useEffect(() => {
    if (by === "dispositivo") aiToolsStatus().then(s => setAi(Boolean(s.diet_ok)));
  }, [by]);
  useEffect(() => {
    const list = images.map(f => URL.createObjectURL(f));
    setUrls(list);
    return () => list.forEach(URL.revokeObjectURL);
  }, [images]);
  const again = async () => {
    setReading(true); setAiError("");
    try { onChange({ ...draft, ...await readDietSource({ files: file ? [file] : [], text, ai: dietAi, fullName: athleteName, force: true }) }); }
    catch (e) { setAiError(e.message); } finally { setReading(false); }
  };
  const doubts = hasDoubts(plan);
  const notPdf = by !== "fiber" && (images.length > 0 || (file && !/\.pdf$/i.test(file.name || "")));

  return (
    <div ref={top} className="stack diet-review" style={{ gap: "1rem" }}>
      <p className="muted" style={{ margin: 0 }}>
        Controlla il piano letto {!file && !images.length && by !== "ia" ? "dal testo" : READ_BY[by] || "dal file"}{file?.name ? ` «${file.name}»` : ""} prima di salvarlo.
        {plan.athleteName ? ` Intestato a: ${plan.athleteName}.` : ""}
        {notPdf ? " L'originale non resta nell'app: conservalo." : ""}
      </p>
      {plan.warnings.length > 0 && (
        <div className="notice warning" role="status">
          <strong>Da controllare</strong>
          <ul style={{ margin: "0.4rem 0 0", paddingLeft: "1.1rem" }}>
            {[...new Set(plan.warnings.map(w => w.message))].map(m => <li key={m}>{m}</li>)}
          </ul>
        </div>
      )}
      {ai && (
        <div className="diet-again">
          <button type="button" className="btn secondary" disabled={busy || reading} onClick={again}><Sparkles size={18} strokeWidth={1.75} aria-hidden="true" />{reading ? "Rileggo…" : "Rileggi con l'IA"}</button>
          <small className="muted">Se il piano qui sotto non torna. Le correzioni fatte si perdono.</small>
        </div>
      )}
      {aiError && <p className="notice error" role="alert">{aiError}</p>}
      {urls.length > 0 && <div className="diet-photos">{urls.map((u, i) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt={`Originale, foto ${i + 1}`} /></a>)}</div>}
      {text && (
        <details className="diet-source"><summary>Vedi il testo originale</summary><pre>{text}</pre></details>
      )}
      <DietDoubts content={plan} onChange={next => onChange({ ...draft, plan: next })} />
      <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap" }}>
        <div className="field" style={{ flex: 2, minWidth: 200 }}>
          <label htmlFor="np-title">Nome del piano</label>
          <input id="np-title" className="input" value={draft.title} onChange={e => onChange({ ...draft, title: e.target.value })} />
        </div>
        <div className="field" style={{ flex: 1, minWidth: 160 }}>
          <label htmlFor="np-from">Valido dal</label>
          <input id="np-from" type="date" className="input" value={draft.validFrom} onChange={e => onChange({ ...draft, validFrom: e.target.value })} />
        </div>
      </div>
      {plan.weekPattern.length === 7 && plan.dayTypes.length > 1 && (
        <p className="muted num" style={{ margin: 0, fontSize: "0.9rem" }}>
          Settimana: {["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"].map((d, i) => `${d} ${plan.weekPattern[i]}`).join(" · ")}
        </p>
      )}
      {!self && <PlanSuggestions content={plan} diet={diet} planKey={`bozza:${file?.name || ""}`} />}
      <PlanView content={plan} />
      {error && <p className="notice error" role="alert">{error}</p>}
      {doubts && <p className="muted" style={{ margin: 0 }}>Per attivarlo conferma prima i punti dubbi. Puoi salvarlo come bozza e finire dopo.</p>}
      <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
        <button type="button" className="btn" disabled={busy || doubts} onClick={() => onSave(true)}>Salva e attiva</button>
        <button type="button" className="btn secondary" disabled={busy} onClick={() => onSave(false)}>Salva come bozza</button>
        <button type="button" className="btn ghost" disabled={busy} onClick={onCancel}>Annulla</button>
      </div>
    </div>
  );
}
