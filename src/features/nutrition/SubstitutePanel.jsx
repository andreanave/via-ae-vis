import { useEffect, useState } from "react";
import { getFood, searchFoods } from "../../lib/foodApi.js";
import { GENERIC, contentWords, matchFood, scoreCandidate, searchQueries } from "../../lib/foodMatch.js";
import { linkAlternative, loadAlternatives } from "../../lib/foodAlternatives.js";
import { MACRO_LABEL, equivalentGrams, macroDelta, macroDistance, mainMacro, suggestionQueries } from "../../lib/substitution.js";

const per100Of = f => ({ kcal: f.kcal, carbs_g: f.carbs_g, protein_g: f.protein_g, fat_g: f.fat_g });
const foodLabel = f => [f.name, f.brand].filter(Boolean).join(" · ");

// Valori di riferimento dell'alimento del piano: la voce del catalogo che gli somiglia di più. Cache per sessione.
const refCache = new Map();
function reference(name) {
  if (!refCache.has(name)) {
    refCache.set(name, (async () => {
      const [first] = await matchFood(name, q => searchFoods(q, 10));
      const top = first?.candidates?.[0];
      // Abbinamento troppo incerto (es. "petto di tacchino" → "pollo, petto"): meglio farlo scegliere all'atleta.
      if (!top || top.score < 0.6 || top.food.kcal === null) return null;
      return withCategory(top.food);
    })().catch(() => null));
  }
  return refCache.get(name);
}

async function withCategory(food) {
  const full = await getFood(food.id).catch(() => null);
  return { food, category: full?.category || "", per100: per100Of(food) };
}

// Primo risultato sensato (crudo, nome vicino) per una parola dei suggerimenti.
const sugCache = new Map();
function bestFor(q) {
  if (!sugCache.has(q)) {
    sugCache.set(q, searchFoods(q, 8).then(rows => {
      const ranked = (rows || []).filter(r => r.kcal !== null).map(r => ({ r, s: scoreCandidate(q, r) })).sort((a, b) => b.s - a.s);
      return ranked[0]?.s >= 0.5 ? ranked[0].r : null;
    }).catch(() => null));
  }
  return sugCache.get(q);
}

// Differenza di calorie e degli altri macronutrienti (solo se almeno 1 g).
const deltaText = o => [
  o.delta.kcal !== null ? `${signed(o.delta.kcal)} kcal` : "",
  ...[["carbs_g", "carbo"], ["protein_g", "prot"], ["fat_g", "grassi"]]
    .filter(([k]) => k !== o.by && o.delta[k] !== null && Math.abs(o.delta[k]) >= 1)
    .map(([k, l]) => `${signed(o.delta[k])} g ${l}`),
].filter(Boolean).join(" · ");

const signed = v => (v === null ? "" : `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(Math.round(v))}`);

// Pannello "Sostituisci con un altro alimento": suggerimenti dello stesso gruppo e ricerca nel catalogo,
// con la grammatura che dà lo stesso macronutriente principale dell'alimento del piano.
export default function SubstitutePanel({ component, grams, onPick, onClose, inSheet = false, mealName = "", athleteId = null }) {
  const [linked, setLinked] = useState([]);
  const [ref, setRef] = useState(undefined);
  const [suggestions, setSuggestions] = useState(null);
  const [q, setQ] = useState("");
  const [results, setResults] = useState(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    reference(component.name).then(async r => {
      if (!active) return;
      setRef(r);
      if (!r) { setSuggestions([]); return; }
      const rows = await Promise.all(suggestionQueries(r.per100, r.category, component.name, mealName).map(bestFor));
      const seen = new Set([r.food.id]);
      const by = mainMacro(r.per100);
      // Stessa famiglia, stesso macro principale, e prima quelli con il profilo di macro più simile.
      const list = rows.filter(f => f && !seen.has(f.id) && seen.add(f.id))
        .filter(f => by === "weight" || mainMacro(per100Of(f)) === by)
        .filter(f => macroDistance(r.per100, per100Of(f)) <= 0.6)
        .sort((a, b) => macroDistance(r.per100, per100Of(a)) - macroDistance(r.per100, per100Of(b)))
        .map(f => option(r, f)).filter(o => o.food);
      if (active) setSuggestions(list);
    });
    return () => { active = false; };
  }, [component.name, tick, mealName]);

  // Alternative condivise con il nutrizionista per questo alimento del piano: per prime.
  useEffect(() => {
    if (!athleteId || !ref) { setLinked([]); return undefined; }
    let active = true;
    loadAlternatives(athleteId, component.name).then(rows => active && setLinked(rows.map(r => ({ ...option(ref, r.food), linkId: r.linkId })).filter(o => o.food))).catch(() => {});
    return () => { active = false; };
  }, [athleteId, ref, component.name]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!ref || q.trim().length < 2) { setResults(null); return; }
    let active = true;
    const t = setTimeout(() => {
      searchFoods(q.trim(), 15).then(rows => active && setResults((rows || []).filter(f => f.kcal !== null).map(f => option(ref, f)).filter(Boolean)))
        .catch(() => active && setResults([]));
    }, 300);
    return () => { active = false; clearTimeout(t); };
  }, [q, ref]);

  function option(r, f) {
    const eq = equivalentGrams(r.per100, grams, per100Of(f));
    if (!eq) return { food: null };
    const delta = macroDelta(r.per100, grams, per100Of(f), eq.grams);
    return { food: f, grams: eq.grams, by: eq.by, delta };
  }

  // Un alimento cercato o scansionato scelto come sostituto resta legato a quello del piano, anche per il nutrizionista.
  const pick = o => {
    if (athleteId && !o.linkId && !(suggestions || []).some(x => x.food.id === o.food.id)) linkAlternative(athleteId, component.name, o.food.id).catch(() => {});
    choose(o);
  };
  const choose = o => onPick({
    foodId: o.food.id, versionId: o.food.version_id || null, name: foodLabel(o.food), grams: o.grams, unit: "g", by: o.by,
    per100: per100Of(o.food), replaces: { name: component.name, grams, per100: ref.per100, refName: ref.food.name },
  });

  const row = o => (
    <li key={o.food.id}>
      <button type="button" onClick={() => pick(o)}>
        <span className="line">
          <span>{foodLabel(o.food)}{o.food.state === "cooked" ? " (cotto)" : ""}</span>
          <span className="qty">{o.grams} g</span>
        </span>
        <small className="muted">{deltaText(o)}</small>
      </button>
    </li>
  );

  return (
    <div className="substitute" role="region" aria-label={`Sostituisci ${component.name}`}>
      {ref === undefined && <p className="muted">Cerco i valori di {component.name}…</p>}
      {ref === null && <PickReference name={component.name} onPick={f => withCategory(f).then(r => { refCache.set(component.name, Promise.resolve(r)); setRef(r); setSuggestions(null); setTick(t => t + 1); })} />}
      {ref && (
        <>
          <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
            Al posto di {component.name} {grams} g. La grammatura tiene uguali {MACRO_LABEL[mainBy(ref)]}
            {" "}(valori di riferimento: {ref.food.name}). Accanto vedi quanto cambiano le calorie del pasto.
          </p>
          <input className="input ios-search-input" type="search" placeholder="Cerca un alimento nel catalogo" aria-label="Cerca un alimento nel catalogo"
            value={q} onChange={e => setQ(e.target.value)} />
          {results !== null && (
            <ul className="sub-list" aria-label="Risultati">
              {results.filter(o => o.food).length ? results.filter(o => o.food).map(row) : <li className="muted">Nessun alimento adatto: prova un altro nome.</li>}
            </ul>
          )}
          {results === null && (
            <>
              {linked.length > 0 && (
                <>
                  <h3 className="eyebrow" style={{ margin: "0.5rem 0 0" }}>Le tue alternative</h3>
                  <ul className="sub-list">{linked.map(row)}</ul>
                </>
              )}
              <h3 className="eyebrow" style={{ margin: "0.5rem 0 0" }}>Suggeriti</h3>
              {suggestions === null ? <p className="muted">Calcolo…</p> : (
                <ul className="sub-list">{suggestions.length ? suggestions.map(row) : <li className="muted">Nessun suggerimento: cerca un alimento.</li>}</ul>
              )}
            </>
          )}
        </>
      )}
      {!inSheet && <button type="button" className="btn link" onClick={onClose}>Chiudi</button>}
    </div>
  );
}

function mainBy(ref) {
  const eq = equivalentGrams(ref.per100, 100, ref.per100);
  return eq?.by || "weight";
}

// Quando l'alimento del piano non si abbina con sicurezza: l'atleta sceglie la voce del catalogo che gli corrisponde.
function PickReference({ name, onPick }) {
  const [q, setQ] = useState(searchQueries(name)[0] ?? contentWords(name).join(" "));
  const [rows, setRows] = useState(null);
  useEffect(() => {
    if (q.trim().length < 2) { setRows(null); return; }
    let active = true;
    // Se tutte le parole insieme non danno nulla, si cerca parola per parola (es. "petto tacchino" → "tacchino").
    const run = async () => {
      let r = await searchFoods(q.trim(), 10);
      if (!r?.length) {
        const words = contentWords(q).filter(w => w.length > 2 && !GENERIC.has(w)).reverse();
        const seen = new Set();
        r = (await Promise.all(words.map(w => searchFoods(w, 8).catch(() => [])))).flat().filter(f => !seen.has(f.id) && seen.add(f.id));
      }
      if (active) setRows((r || []).filter(f => f.kcal !== null).slice(0, 12));
    };
    const t = setTimeout(() => run().catch(() => active && setRows([])), 300);
    return () => { active = false; clearTimeout(t); };
  }, [q]);
  return (
    <>
      <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
        Per calcolare la grammatura mi servono i valori di {name}. Sceglilo dal catalogo (meglio la voce cruda, come nel piano).
      </p>
      <input className="input" type="search" aria-label={`Cerca ${name} nel catalogo`} value={q} onChange={e => setQ(e.target.value)} />
      {rows && (
        <ul className="sub-list">
          {rows.length ? rows.map(f => (
            <li key={f.id}><button type="button" onClick={() => onPick(f)}>
              <span className="line"><span>{foodLabel(f)}</span><span className="qty">{Math.round(f.kcal)} kcal</span></span>
            </button></li>
          )) : <li className="muted">Nessun risultato: prova con meno parole.</li>}
        </ul>
      )}
    </>
  );
}
