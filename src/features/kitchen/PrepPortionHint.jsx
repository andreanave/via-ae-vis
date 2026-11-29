import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Package } from "lucide-react";
import { portionsFor } from "../../lib/kitchen/mealPrep.js";
import { loadPreps } from "./kitchenApi.js";

// Nella pagina del pasto: se il pasto viene da un meal prep, quanto pesare di cotto per ogni alimento.
// Uso: <PrepPortionHint athleteId={actor.id} day={today} mealKey={meal.key} />
export default function PrepPortionHint({ athleteId, day, mealKey }) {
  const [found, setFound] = useState(null);
  useEffect(() => {
    let active = true;
    loadPreps(athleteId).then(preps => {
      const prep = preps.find(p => portionsFor(p, day, mealKey).length);
      if (active) setFound(prep ? { prep, portions: portionsFor(prep, day, mealKey) } : null);
    }).catch(() => {});
    return () => { active = false; };
  }, [athleteId, day, mealKey]);
  if (!found) return null;
  return (
    <Link to={`/cucina/prep/${found.prep.id}`} className="kitchen-tile prep-hint" aria-label="Porzione dal meal prep">
      <span className="row-icon" aria-hidden="true"><Package size={18} strokeWidth={1.5} /></span>
      <span className="kitchen-tile-text">
        <strong>Dal meal prep: pesa da cotto</strong>
        <small className="num">{found.portions.map(p => `${p.name} ${p.cooked} g`).join(" · ")}</small>
      </span>
    </Link>
  );
}
