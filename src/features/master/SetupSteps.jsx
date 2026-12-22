import { Check } from "lucide-react";
import { SETUP_STEPS } from "../../lib/masterConsole.js";

// I cinque passi dell'avvio di un atleta: fatti, da fare adesso, dopo.
export default function SetupSteps({ progress, compact = false }) {
  return (
    <ol className={`gx-steps${compact ? " compact" : ""}`} aria-label={`Avvio: ${progress.count} passi su ${SETUP_STEPS.length}`}>
      {SETUP_STEPS.map(([k, label]) => (
        <li key={k} className={progress.done[k] ? "done" : progress.next === k ? "gx-now" : ""} title={compact ? label : undefined}>
          <i aria-hidden="true">{progress.done[k] && <Check size={12} strokeWidth={3} />}</i>
          <span className={compact ? "sr-only" : undefined}>{label}<span className="sr-only">{progress.done[k] ? ", fatto" : ", da fare"}</span></span>
        </li>
      ))}
    </ol>
  );
}
