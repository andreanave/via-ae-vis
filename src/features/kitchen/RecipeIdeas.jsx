import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, Clock } from "lucide-react";
import { formatQty } from "../../lib/fiber/planDay.js";
import { chosenComponents, planDays, shortDay } from "../../lib/kitchen/planDays.js";
import { recipeIdeas } from "../../lib/recipes.js";
import { TomorrowPanel } from "./KitchenHome.jsx";

// Ricette per un pasto scelto (Nave 6/12: "Stasera per domani" diventa un suggerimento di ricette):
// l'atleta sceglie oggi o domani e il pasto; le idee usano gli alimenti del piano con le loro grammature,
// quindi i macro restano quelli del pasto. Per domani, sotto, cosa preparare già stasera.
export default function RecipeIdeas({ k }) {
  const days = useMemo(() => planDays(k.content, k.today, 2), [k.content, k.today]);
  const [dayIndex, setDayIndex] = useState(new Date().getHours() >= 15 ? 1 : 0);
  const d = days[dayIndex];
  const meals = d?.meals || [];
  const [mealName, setMealName] = useState(null);
  const meal = meals.find(m => m.name === mealName) || meals.find(m => /pranzo|cena/i.test(m.name)) || meals[0];
  const parts = useMemo(() => (meal ? meal.groups.map(g => chosenComponents(g, new Map(), k.habits, k.avoid)).filter(c => c.components.length) : []), [meal, k.habits, k.avoid]);
  const components = parts.flatMap(p => p.components);
  const ideas = useMemo(() => recipeIdeas(components, 5), [components]); // eslint-disable-line react-hooks/exhaustive-deps
  const [open, setOpen] = useState(null);
  if (!d) return <p className="muted">Nessun piano attivo.</p>;
  const mp = meal?.printed || meal?.macros;
  return (
    <div className="stack recipe-ideas">
      <div className="seg" role="tablist" aria-label="Giorno">
        {days.map((x, i) => (
          <button key={x.day} type="button" role="tab" className="seg-btn" aria-selected={i === dayIndex}
            onClick={() => { setDayIndex(i); setMealName(null); setOpen(null); }}>{i === 0 ? "Oggi" : `Domani · ${shortDay(x.day)}`}</button>
        ))}
      </div>
      <div className="chips recipe-meals" role="radiogroup" aria-label="Pasto">
        {meals.map(m => (
          <button key={m.key || m.name} type="button" role="radio" className={`chip${m === meal ? " on" : ""}`} aria-checked={m === meal}
            onClick={() => { setMealName(m.name); setOpen(null); }}>{m.name}</button>
        ))}
      </div>
      {meal && (
        <div className="ios-group recipe-base">
          <div className="ios-row"><span className="ios-label"><strong>Con quello che prevede il piano</strong>
            <small>{components.map(c => `${c.name} ${formatQty(c)}`.trim()).join(" · ") || "Nessun alimento"}</small></span></div>
          {mp?.kcal ? <div className="ios-row"><span className="ios-label"><small className="num">{mp.kcal} kcal · C {mp.carbs ?? "—"} · P {mp.protein ?? "—"} · G {mp.fat ?? "—"}</small></span></div> : null}
        </div>
      )}
      {ideas.length === 0 && meal && <p className="muted" style={{ margin: 0 }}>Per questo pasto non ho ancora ricette adatte: le aggiungeremo man mano.</p>}
      <ul className="recipe-list">
        {ideas.map(r => (
          <li key={r.key} className={`hf-card recipe${open === r.key ? " open" : ""}`}>
            <button type="button" className="recipe-head" aria-expanded={open === r.key} onClick={() => setOpen(open === r.key ? null : r.key)}>
              <span className="ios-label"><strong>{r.title}</strong>
                <small><Clock size={12} strokeWidth={2} aria-hidden="true" /> {r.minutes} min · {r.method}</small></span>
              <ChevronDown size={18} strokeWidth={2} aria-hidden="true" className="recipe-chev" />
            </button>
            {open === r.key && (
              <ol className="recipe-steps">{r.steps.map(s => <li key={s}>{s}</li>)}</ol>
            )}
          </li>
        ))}
      </ul>
      <p className="muted hint" style={{ margin: 0 }}>Solo alimenti e grammi del piano: spezie, erbe, limone e aceto a piacere.</p>
      {meal && <Link className="btn secondary" to={`/cucina/ricette?giorno=${dayIndex}&pasto=${encodeURIComponent(meal.name)}`}>Ricette del ricettario per {meal.name.toLowerCase()}</Link>}
      {dayIndex === 1 && (
        <TomorrowPanel content={k.content} habits={k.habits} yields={k.yields} preps={k.preps} day={d.day} avoid={k.avoid} compact />
      )}
    </div>
  );
}
