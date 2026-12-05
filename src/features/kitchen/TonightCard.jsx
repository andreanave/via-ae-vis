import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChefHat, ChevronRight } from "lucide-react";
import { todayIso } from "../../lib/format.js";
import { addDays, habitChoices } from "../../lib/kitchen/planDays.js";
import { tomorrowTips } from "../../lib/kitchen/tomorrow.js";
import { loadMealLogs } from "../nutrition/mealLogApi.js";
import { loadDietNotes } from "../nutrition/nutritionApi.js";
import { makeAvoid } from "../../lib/kitchen/avoid.js";
import { loadPreps, loadYields } from "./kitchenApi.js";
import { readAway } from "./away.js";

// Sulla Home, dalle 17: quante cose preparare stasera per domani, con la prima in evidenza.
export default function TonightCard({ athleteId, content }) {
  const [tips, setTips] = useState(null);
  const evening = new Date().getHours() >= 17;
  useEffect(() => {
    if (!content || !evening) return;
    let active = true;
    const today = todayIso();
    Promise.all([
      loadMealLogs(athleteId, addDays(today, -21), today).catch(() => []),
      loadYields(athleteId).catch(() => []),
      loadPreps(athleteId).catch(() => []),
      loadDietNotes(athleteId).catch(() => null),
    ]).then(([logs, yields, preps, diet]) => {
      const day = addDays(today, 1);
      if (active) setTips(tomorrowTips({ content, day, habits: habitChoices(logs), personal: yields, preps, away: readAway(day), avoid: makeAvoid(diet) }).tips);
    });
    return () => { active = false; };
  }, [athleteId, content, evening]);
  if (!tips?.length) return null;
  return (
    <Link to="/cucina" className="kitchen-tile kitchen-tonight" aria-label={`Stasera per domani: ${tips.length} cose da preparare`}>
      <span className="row-icon" aria-hidden="true"><ChefHat size={18} strokeWidth={1.5} /></span>
      <span className="kitchen-tile-text">
        <strong>Stasera per domani · {tips.length}</strong>
        <small>{tips[0].title}{tips.length > 1 ? ` e altre ${tips.length - 1}` : ""}</small>
      </span>
      <ChevronRight size={18} strokeWidth={1.5} aria-hidden="true" />
    </Link>
  );
}
