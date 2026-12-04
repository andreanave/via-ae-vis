import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronLeft, RotateCcw, ShoppingBasket } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { addDays, planDays, shortDay } from "../../lib/kitchen/planDays.js";
import { distinctFoods, weeklyMenu } from "../../lib/kitchen/weeklyMenu.js";
import { allergensInName, isLactoseSource } from "../../lib/planSuggestions.js";
import { formatQty } from "../../lib/fiber/planDay.js";
import { loadDietNotes } from "../nutrition/nutritionApi.js";
import { useKitchen } from "./useKitchen.js";
import Sheet from "../../ui/Sheet.jsx";

// Scelte del menu fatte a mano, sul telefono: la lista della spesa le usa.
export const MENU_KEY = athleteId => `app.kitchen.menu.${athleteId}`;
export const readMenuPicks = athleteId => { try { return new Map(Object.entries(JSON.parse(localStorage.getItem(MENU_KEY(athleteId))) || {})); } catch { return new Map(); } };
// Menu completo confermato con "Crea la spesa": la lista della spesa segue queste scelte.
const RESULT_KEY = athleteId => `app.kitchen.menu-result.${athleteId}`;
export const readMenuResult = athleteId => { try { return new Map(Object.entries(JSON.parse(localStorage.getItem(RESULT_KEY(athleteId))) || {})); } catch { return new Map(); } };
const writeMenuPicks = (athleteId, map) => { try { localStorage.setItem(MENU_KEY(athleteId), JSON.stringify(Object.fromEntries(map))); } catch { /* */ } };

// Menu della settimana: per ogni gruppo l'opzione che ripete di più gli stessi alimenti (vocale 30/11),
// tenendo conto di intolleranze e allergie. Ogni scelta si può cambiare; poi si crea la spesa da qui.
export default function MenuPage() {
  const actor = useActor();
  const k = useKitchen(actor.id);
  const navigate = useNavigate();
  const [picks, setPicks] = useState(() => readMenuPicks(actor.id));
  const [diet, setDiet] = useState(null);
  const [edit, setEdit] = useState(null); // { group, meal }
  useEffect(() => { loadDietNotes(actor.id).then(setDiet).catch(() => {}); }, [actor.id]);
  const start = k.today ? addDays(k.today, 1) : null;
  const avoid = useMemo(() => name => Boolean((diet?.lactose_intolerant && isLactoseSource(name))
    || (diet?.allergens || []).some(a => allergensInName(name).includes(a))), [diet]);
  const menu = useMemo(() => (k.content ? weeklyMenu(k.content, { start, picks, habits: k.habits, avoid }) : null), [k.content, start, picks, k.habits, avoid]);
  const before = useMemo(() => (k.content ? distinctFoods(k.content, new Map(), { start }) : 0), [k.content, start]);
  const after = menu ? distinctFoods(k.content, menu, { start }) : 0;
  const days = useMemo(() => (k.content ? planDays(k.content, start, 7) : []), [k.content, start]);

  const choose = (groupKey, optionKey) => { const next = new Map(picks); next.set(groupKey, optionKey); setPicks(next); writeMenuPicks(actor.id, next); setEdit(null); };
  const reset = () => { setPicks(new Map()); writeMenuPicks(actor.id, new Map()); };
  const toShopping = () => {
    try { localStorage.setItem(RESULT_KEY(actor.id), JSON.stringify(Object.fromEntries(menu))); } catch { /* */ }
    navigate("/cucina/spesa");
  };

  const head = (
    <div>
      <Link to="/cucina" className="back"><ChevronLeft strokeWidth={1.5} aria-hidden="true" />Cucina</Link>
      <div className="page-head" style={{ marginTop: "0.5rem" }}>
        <span className="eyebrow">{start ? `Da ${shortDay(start)} · 7 giorni` : "Dal tuo piano"}</span>
        <h1>Menu della settimana</h1>
      </div>
    </div>
  );
  if (k.loading) return <section className="stack kitchen">{head}<p className="muted">Caricamento…</p></section>;
  if (!k.content) return <section className="stack kitchen">{head}<p className="muted">Serve un piano alimentare attivo.</p></section>;

  const optionOf = group => group.options.find(o => o.key === menu.get(group.key)) || group.options[0];
  return (
    <section className="stack kitchen menu-week">
      {head}
      <div className="notice">
        Ho scelto le opzioni del piano che ripetono gli stessi alimenti: {after} alimenti diversi invece di {before}.
        {diet && (diet.lactose_intolerant || diet.allergens?.length) ? " Ho evitato quelli segnati tra intolleranze e allergie." : ""} Tocca un alimento per cambiarlo.
      </div>
      <div className="menu-actions">
        <button type="button" className="btn" onClick={toShopping}><ShoppingBasket strokeWidth={1.5} aria-hidden="true" />Crea la spesa da questo menu</button>
        {picks.size > 0 && <button type="button" className="btn ghost" onClick={reset}><RotateCcw strokeWidth={1.5} aria-hidden="true" />Torna alla proposta</button>}
      </div>
      {days.map(d => (
        <section key={d.day} className="panel menu-day" aria-label={shortDay(d.day)}>
          <h2 className="panel-title">{shortDay(d.day)}{d.dayType?.label ? <span className="muted"> · {d.dayType.label}</span> : null}</h2>
          {d.meals.map(meal => (
            <div key={meal.key} className="menu-meal">
              <span className="eyebrow">{meal.name}</span>
              <ul>
                {meal.groups.map(g => {
                  const o = optionOf(g);
                  const label = (o?.components || []).map(c => `${c.name} ${formatQty(c)}`.trim()).join(" + ");
                  return (
                    <li key={g.key}>
                      {g.options.length > 1
                        ? <button type="button" className="menu-pick" onClick={() => setEdit({ group: g, meal: meal.name })}>{label}{picks.has(g.key) && <small className="muted"> · scelto da te</small>}</button>
                        : <span>{label}</span>}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      ))}
      <Sheet open={Boolean(edit)} onClose={() => setEdit(null)} title={edit ? `${edit.meal}: scegli l'alternativa` : ""}>
        {edit && (
          <ul className="menu-options">
            {edit.group.options.map(o => {
              const bad = (o.components || []).some(c => avoid(c.name));
              return (
                <li key={o.key}>
                  <button type="button" className="menu-option" aria-pressed={menu.get(edit.group.key) === o.key} onClick={() => choose(edit.group.key, o.key)}>
                    {(o.components || []).map(c => `${c.name} ${formatQty(c)}`.trim()).join(" + ")}
                    {bad && <small className="error"> · da evitare per le tue intolleranze</small>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Sheet>
    </section>
  );
}
