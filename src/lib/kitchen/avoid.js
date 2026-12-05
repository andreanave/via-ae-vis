// Esclusioni dell'atleta (intolleranze e allergie segnate da chi segue l'alimentazione) applicate alla cucina:
// meal prep, spesa e "stasera per domani" non propongono mai da soli un'opzione da evitare.
import { allergensInName, isLactoseSource } from "../planSuggestions.js";

// diet: riga di athlete_diet_notes, null se non ce ne sono, undefined se non si è riusciti a leggerla.
export function makeAvoid(diet) {
  if (!diet || !(diet.lactose_intolerant || diet.allergens?.length)) return null;
  const codes = diet.allergens || [];
  return name => Boolean((diet.lactose_intolerant && isLactoseSource(name)) || codes.some(a => allergensInName(name).includes(a)));
}

export const optionAvoided = (option, avoid) => Boolean(avoid) && (option?.components || []).some(c => avoid(c.name));

// Etichette brevi di ciò che si evita, per spiegarlo all'atleta.
export const avoidSummary = diet => [diet?.lactose_intolerant && "lattosio", ...(diet?.allergens || [])].filter(Boolean)
  .map(s => s.replace(/_/g, " ")).join(", ");
