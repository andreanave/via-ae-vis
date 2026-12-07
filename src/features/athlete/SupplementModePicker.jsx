import { supplementsAuto } from "../../lib/dayPlan.js";

// Come si segnano gli integratori (Nave 7/12): a mano quando li prendi davvero, oppure presi da soli
// passato l'orario. In tutti e due i casi l'avviso arriva; la spunta si può sempre togliere.
export default function SupplementModePicker({ times, disabled, onChange }) {
  const auto = supplementsAuto(times);
  return (
    <div className="supp-mode">
      <div className="seg" role="radiogroup" aria-label="Come segnare gli integratori">
        {[[false, "Li spunto io"], [true, "In automatico"]].map(([v, label]) => (
          <button key={label} type="button" role="radio" className="seg-btn" aria-checked={auto === v} aria-selected={auto === v}
            disabled={disabled} onClick={() => auto !== v && onChange(v)}>{label}</button>
        ))}
      </div>
      <small className="muted">{auto
        ? "Ricevi l'avviso e, passato l'orario, l'integratore conta come preso. Quelli dell'allenamento quando inizi la seduta. Se non l'hai preso, togli la spunta."
        : "Ricevi l'avviso e segni \"Preso\" solo quando l'hai preso davvero."}</small>
    </div>
  );
}
