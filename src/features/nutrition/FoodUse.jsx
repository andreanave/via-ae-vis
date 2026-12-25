import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronRight, Link2 } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { getFoodLite } from "../../lib/foodApi.js";
import { linkAlternative } from "../../lib/foodAlternatives.js";
import { per100Of, reference } from "../../lib/foodReference.js";
import { MACRO_LABEL } from "../../lib/substitution.js";
import { namesToCheck, whereToUse } from "../../lib/whereToUse.js";
import { usePractice } from "../../lib/practice.js";
import { loadActivePlanCached } from "./nutritionApi.js";
import { ownsModule } from "../../lib/soloState.js";

const daysText = days => (days.length > 1 ? `giorni ${days.join(" e ")}` : `giorno ${days[0]}`);
const signed = v => `${v > 0 ? "+" : "−"}${Math.abs(Math.round(v))}`;
const deltaText = r => ["kcal", "carbs_g", "protein_g", "fat_g"]
  .filter(k => k !== r.by && r.deltas?.[k] !== null && r.deltas?.[k] !== undefined && Math.abs(r.deltas[k]) >= (k === "kcal" ? 10 : 1))
  .map(k => (k === "kcal" ? `${signed(r.deltas[k])} kcal` : `${signed(r.deltas[k])} g ${MACRO_LABEL[k]}`)).join(" · ");

// "Dove lo uso?" (Nave 8/12): l'alimento cercato o scansionato, pasto per pasto, al posto di cosa e quanto.
// "Usalo qui" lo lega all'alimento del piano: lo ritrovi fra le alternative del pasto e lo vede anche il nutrizionista.
export default function FoodUse({ foodId }) {
  const actor = useActor();
  const { nutrition } = usePractice();
  const [food, setFood] = useState(null);
  const [rows, setRows] = useState(undefined);
  const [plan, setPlan] = useState(undefined);
  const [linked, setLinked] = useState({});
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setRows(undefined); setLinked({}); setError("");
    (async () => {
      const [f, p] = await Promise.all([getFoodLite(foodId), loadActivePlanCached(actor.id).catch(() => null)]);
      if (!active) return;
      setFood(f); setPlan(p || null);
      if (!p?.content || !f?.current) { setRows([]); return; }
      const item = { name: [f.name, f.brand].filter(Boolean).join(" "), per100: per100Of(f.current) };
      const names = namesToCheck(p.content, item);
      const found = await Promise.all(names.map(n => reference(n).then(r => [n, r?.per100 || null])));
      if (active) setRows(whereToUse({ food: item, content: p.content, refs: Object.fromEntries(found) }));
    })().catch(() => active && setRows([]));
    return () => { active = false; };
  }, [foodId, actor.id, nutrition]);

  const use = async r => {
    setError("");
    try { await linkAlternative(actor.id, r.replaces, foodId); setLinked(l => ({ ...l, [r.mealName]: true })); }
    catch { setError("Non sono riuscito a collegarlo: riprova."); }
  };

  if (rows === undefined) return <p className="muted food-use-wait">Guardo dove puoi usarlo nel tuo piano…</p>;
  if (!plan) return <p className="muted">{ownsModule("nutrition") ? "Quando carichi e attivi il tuo piano alimentare" : "Quando il coach attiva il tuo piano alimentare"}, qui vedi in quali pasti puoi usarlo.</p>;
  if (!food?.current) return null;
  return (
    <section className="food-use" aria-labelledby="food-use-title">
      <h3 id="food-use-title" className="ios-header">Dove puoi usarlo</h3>
      {rows.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>{nutrition.swaps === "agreed" ? "Le sostituzioni le decide il tuo coach: se vuoi usarlo, chiedigli di metterlo tra le alternative." : "Nel tuo piano non c'è un pasto dove questo alimento prenda il posto di un altro senza cambiare troppo i valori."}</p>
      ) : (
        <ul className="ios-group food-use-list">
          {rows.map(r => (
            <li key={r.mealName} className="ios-row food-use-row">
              <span className="meal-food">
                <strong>{r.mealName}<span className="muted food-use-days"> · {daysText(r.days)}</span></strong>
                {r.free
                  ? <small>Fra la {r.groupLabel.toLowerCase()} del pasto{r.qty ? `, ${r.qty}` : ""}</small>
                  : r.same ? <small>È già nel tuo piano: <strong className="num">{r.grams} g</strong></small>
                  : <small>Al posto di {r.replaces} <span className="num">{r.planGrams} g</span>: ne usi <strong className="num">{r.grams} g</strong></small>}
                {!r.free && deltaText(r) && <small className={r.level === "ok" ? "muted" : "freq-warn"}>{deltaText(r)}</small>}
              </span>
              {r.free || r.same ? (
                <Link className="icon-btn" to={`/alimentazione/pasto/${encodeURIComponent(r.mealKey)}`} aria-label={`Apri ${r.mealName}`}><ChevronRight size={18} strokeWidth={2} /></Link>
              ) : linked[r.mealName] ? (
                <span className="badge ok"><Check size={12} strokeWidth={3} aria-hidden="true" />Collegato</span>
              ) : (
                <button type="button" className="btn secondary sm" disabled={actor.assisting} onClick={() => use(r)}>
                  <Link2 size={14} strokeWidth={2} aria-hidden="true" />Usalo qui</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && <p className="error" role="alert" style={{ margin: 0 }}>{error}</p>}
      {rows.some(r => !r.free && !r.same) && (
        <p className="muted hint" style={{ margin: 0 }}>Grammatura calcolata sul nutriente principale del gruppo. "Usalo qui" lo aggiunge alle alternative del pasto, e lo vede anche il nutrizionista.</p>
      )}
    </section>
  );
}
