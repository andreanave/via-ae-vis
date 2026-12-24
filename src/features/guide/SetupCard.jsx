import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, SlidersHorizontal, X } from "lucide-react";
import { SETUP_STEPS, doneSteps } from "../../lib/studioSetup.js";
import { loadGuides, saveStudioProgress } from "./guideApi.js";

// Nella prima pagina del coach finché la configurazione non è finita o chiusa. Poi resta nel profilo.
export default function SetupCard({ userId, enabled }) {
  const [progress, setProgress] = useState(null);
  useEffect(() => {
    if (!enabled) { setProgress(null); return undefined; }
    let active = true;
    loadGuides(userId).then(g => active && setProgress(g.done.has("studio") ? null : g.studio)).catch(() => {});
    return () => { active = false; };
  }, [userId, enabled]);
  if (!progress) return null;
  const done = doneSteps(progress).length;
  const hide = () => { const p = progress; setProgress(null); saveStudioProgress(userId, p, true).catch(() => setProgress(p)); };
  return (
    <div className="hf-card setup-card">
      <Link to="/configura" className="nt-row">
        <span className="nt-icon" aria-hidden="true"><SlidersHorizontal size={20} strokeWidth={1.75} /></span>
        <span className="nt-label"><strong>{done ? "Riprendi la configurazione" : "Configura il tuo studio"}</strong>
          <small>{done ? `${done} di ${SETUP_STEPS.length} passi visti` : "Aspetto, regole e questionario, un passo alla volta. Quello che hai già resta."}</small></span>
        <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />
      </Link>
      <button type="button" className="icon-btn" aria-label="Non mostrare più" title="Resta nel profilo" onClick={hide}><X size={18} strokeWidth={1.75} aria-hidden="true" /></button>
    </div>
  );
}
