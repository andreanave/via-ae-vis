import { useEffect, useState } from "react";
import { Link2 } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { linkAlternative } from "../../lib/foodAlternatives.js";
import { loadActivePlan } from "./nutritionApi.js";

// Un prodotto del catalogo (anche appena scansionato) come alternativa a un alimento del piano, es. farina d'avena
// al posto dei fiocchi. Il legame lo vede anche il nutrizionista e torna fra "Le tue alternative" del pasto.
export default function LinkToPlan({ foodId }) {
  const actor = useActor();
  const [foods, setFoods] = useState(null);
  const [planFood, setPlanFood] = useState("");
  const [state, setState] = useState("");

  useEffect(() => {
    if (actor.role !== "athlete") return;
    let active = true;
    loadActivePlan(actor.id).then(plan => {
      const names = new Set();
      for (const d of plan?.content?.dayTypes || []) for (const m of d.meals) for (const g of m.groups) for (const o of g.options) for (const c of o.components) {
        if (c.unit !== "porzione" && c.name) names.add(c.name);
      }
      if (active) setFoods([...names].sort((a, b) => a.localeCompare(b, "it")));
    }).catch(() => active && setFoods([]));
    return () => { active = false; };
  }, [actor.id, actor.role]);
  useEffect(() => { setState(""); }, [foodId]);

  if (actor.role !== "athlete" || !foods?.length) return null;
  const save = async () => {
    if (!planFood) return;
    setState("saving");
    try { await linkAlternative(actor.id, planFood, foodId); setState("ok"); } catch { setState("error"); }
  };
  return (
    <div className="link-plan">
      <label className="stack" style={{ gap: "0.35rem" }}>
        <span><Link2 size={14} strokeWidth={2} aria-hidden="true" /> Usalo come alternativa a</span>
        <select value={planFood} onChange={e => { setPlanFood(e.target.value); setState(""); }} disabled={actor.assisting}>
          <option value="">Scegli un alimento del tuo piano</option>
          {foods.map(n => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <button type="button" className="btn secondary" disabled={!planFood || state === "saving" || actor.assisting} onClick={save}>Collega</button>
      {state === "ok" && <p className="hint" role="status" style={{ margin: 0 }}>Fatto: lo trovi fra le alternative di {planFood}, e lo vede anche il nutrizionista.</p>}
      {state === "error" && <p className="error" role="alert" style={{ margin: 0 }}>Non sono riuscito a collegarlo: riprova.</p>}
    </div>
  );
}
