import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { planFoods } from "../../lib/planFoods.js";

// A ricerca vuota: gli alimenti del piano, un gruppo per volta, con i pasti in cui compaiono. Toccandone uno parte la ricerca.
export default function PlanFoods({ content, onPick }) {
  const groups = useMemo(() => planFoods(content), [content]);
  const [tab, setTab] = useState(null);
  if (!groups.length) return null;
  const group = groups.find(g => g.key === tab) || groups[0];
  return (
    <section className="plan-foods" aria-labelledby="plan-foods-title">
      <h2 id="plan-foods-title">Dal tuo piano</h2>
      {groups.length > 1 && (
        <div className="seg plan-foods-tabs" role="radiogroup" aria-label="Gruppo di alimenti">
          {groups.map(g => (
            <button key={g.key} type="button" role="radio" aria-checked={g === group} className="seg-btn" onClick={() => setTab(g.key)}>{g.label}</button>
          ))}
        </div>
      )}
      <ul className="plan-foods-list">
        {group.foods.map(f => (
          <li key={f.name}>
            <button type="button" onClick={() => onPick(f.query)}>
              <span>
                <strong>{f.name}</strong>
                <small>{f.meals.join(", ")}{f.any && " · mandorle, nocciole, arachidi…"}</small>
              </span>
              <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
