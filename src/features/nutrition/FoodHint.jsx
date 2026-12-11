import { useEffect, useState } from "react";
import { reference } from "../../lib/foodReference.js";
import { ROLE_TAG, hintText, placeHint, roleOf } from "../../lib/foodHints.js";

// Riassunti già calcolati per questo piano: scorrendo e riscrivendo la ricerca non si rifanno i conti.
const cache = new WeakMap();
const cacheFor = content => { if (!cache.has(content)) cache.set(content, new Map()); return cache.get(content); };

// Sotto un risultato della ricerca: che macro porta e dove conviene metterlo nel piano dell'atleta.
export default function FoodHint({ food, content }) {
  const role = roleOf(food);
  const memo = cacheFor(content);
  const [summary, setSummary] = useState(() => memo.get(food.id));

  useEffect(() => {
    let active = true;
    if (memo.has(food.id)) { setSummary(memo.get(food.id)); return undefined; }
    setSummary(undefined);
    placeHint({ food, content, reference })
      .then(s => { memo.set(food.id, s); if (active) setSummary(s); })
      .catch(() => active && setSummary(null));
    return () => { active = false; };
  }, [food.id, content]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!role) return null;
  const fits = summary && (summary.best?.level === "ok" || summary.free.length);
  return (
    <span className={`food-hint${fits ? " fits" : ""}`}>
      <span className={`food-role role-${role}`}>{ROLE_TAG[role]}</span>
      <span className="food-hint-text">{summary === undefined ? "Guardo dove entra nel tuo piano…" : hintText(summary)}</span>
    </span>
  );
}
