import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Pill, Search, UtensilsCrossed, X } from "lucide-react";
import { searchMeals, searchPlan, searchSupplements } from "../../lib/planSearch.js";

// Ricerca in cima a Nutrizione (Nave 12/12): cerca solo nelle voci del tuo piano (alimenti, pasti,
// integratori) e dice dove si trovano, con la quantità. Non è la ricerca degli alimenti in generale:
// quella resta negli Alimenti e nelle sostituzioni.
export default function PlanSearch({ content, onSupplements, aside }) {
  const [query, setQuery] = useState("");
  const q = query.trim();
  const foods = searchPlan(content, q, 20);
  const meals = searchMeals(content, q);
  const supps = searchSupplements(content, q);
  const manyDays = (content?.dayTypes || []).length > 1;
  const days = r => (manyDays ? ` · giorno ${r.days.join(" e ")}` : "");
  const none = q.length >= 2 && !foods.length && !meals.length && !supps.length;
  const mealTo = key => `/alimentazione/pasto/${encodeURIComponent(key)}`;

  return (
    <div className={`plan-search${aside ? " with-aside" : ""}`} role="search">
      <div className="plan-search-line">
      <label className="plan-search-field">
        <Search size={18} strokeWidth={1.75} aria-hidden="true" />
        <input type="search" value={query} onChange={e => setQuery(e.target.value)} enterKeyHint="search" autoComplete="off"
          placeholder="Cerca nel tuo piano" aria-label="Cerca un alimento, un pasto o un integratore nel tuo piano" />
        {query && (
          <button type="button" className="plan-search-clear" onClick={() => setQuery("")} aria-label="Cancella la ricerca">
            <X size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        )}
      </label>
      {aside}
      </div>
      {q && (
        <div className="plan-search-results" aria-live="polite">
          {q.length < 2 && <p className="muted plan-search-note">Scrivi almeno due lettere.</p>}
          {none && <p className="muted plan-search-note">«{q}» non è nel tuo piano. Per un alimento qualsiasi usa <Link to="/catalogo">Alimenti</Link>.</p>}
          {(foods.length > 0 || meals.length > 0 || supps.length > 0) && (
            <ul className="plan-search-list">
              {meals.map(m => (
                <li key={`m-${m.mealKey}`}><Link to={mealTo(m.mealKey)}>
                  <UtensilsCrossed size={18} strokeWidth={1.5} aria-hidden="true" />
                  <span>{m.mealName}<small>Pasto{days(m)}</small></span>
                  <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
                </Link></li>
              ))}
              {foods.map(r => (
                <li key={`f-${r.mealKey}-${r.name}-${r.qty}`}><Link to={mealTo(r.mealKey)}>
                  <span className="plan-search-dot" aria-hidden="true" />
                  <span>{r.name}<small>{r.mealName}{days(r)}{r.alt ? " · in alternativa" : ""}</small></span>
                  {r.qty && <strong className="num">{r.qty}</strong>}
                  <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
                </Link></li>
              ))}
              {supps.map(s => (
                <li key={`s-${s.name}`}><button type="button" onClick={() => { setQuery(""); onSupplements?.(); }}>
                  <Pill size={18} strokeWidth={1.5} aria-hidden="true" />
                  <span>{s.name}<small>Integrazione{s.detail ? ` · ${s.detail}` : ""}</small></span>
                  <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
                </button></li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
