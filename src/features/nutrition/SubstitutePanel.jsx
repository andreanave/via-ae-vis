import { useEffect, useState } from "react";
import { searchFoods } from "../../lib/foodApi.js";
import { GENERIC, contentWords, scoreCandidate, searchQueries } from "../../lib/foodMatch.js";
import { per100Of, reference, setReference, withCategory } from "../../lib/foodReference.js";
import { linkAlternative, loadAlternatives } from "../../lib/foodAlternatives.js";
import { usePractice } from "../../lib/practice.js";
import { useActor } from "../../lib/assist.jsx";
import { CircleSlash } from "lucide-react";
import { MACRO_LABEL, equivalentGrams, macroDelta, macroDistance, portion, suggestionQueries } from "../../lib/substitution.js";
import { ROLE_LABEL, anchorMacro, isGenericSource, judgeSwap, slotRole, sourceRank } from "../../lib/foodRules.js";
import { sourceLabel } from "../../lib/foodSources.js";

const foodLabel = f => [f.name, f.brand].filter(Boolean).join(" · ");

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

// Da dove arriva il valore per 100 g, e se è un dato generico o l'etichetta di quel prodotto.
const sourceText = f => [sourceLabel(f.source), isGenericSource(f.source) ? "valori generici" : null].filter(Boolean).join(" · ");

const signed = v => (v === null ? "" : `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(Math.round(v))}`);

// Pannello "Sostituisci con un altro alimento": suggerimenti dello stesso gruppo e ricerca nel catalogo,
// con la grammatura che dà lo stesso macronutriente principale dell'alimento del piano.
export default function SubstitutePanel({ component, grams, onPick, onClose, inSheet = false, mealName = "", groupTitle = "", athleteId = null }) {
  const actor = useActor();
  const { nutrition } = usePractice();
  // Solo alternative concordate (scelta del coach): niente ricerca né suggerimenti. La frutta libera del piano resta libera.
  const agreed = nutrition.swaps === "agreed" && actor.role === "athlete" && groupTitle !== "Frutta";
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
      const role = roleOf(r);
      const rows = await Promise.all(suggestionQueries(r.per100, r.category, component.name, mealName, role).map(bestFor));
      const seen = new Set([r.food.id]);
      // Stesso ruolo nel pasto, sensato in quel pasto, macro entro tolleranza: il resto non si propone.
      const list = rows.filter(f => f && !seen.has(f.id) && seen.add(f.id))
        .map(f => option(r, f)).filter(o => o.food && o.judge.ok)
        .sort((a, b) => (a.judge.level === b.judge.level ? 0 : a.judge.level === "ok" ? -1 : 1)
          || macroDistance(r.per100, per100Of(a.food)) - macroDistance(r.per100, per100Of(b.food)));
      if (active) setSuggestions(list);
    });
    return () => { active = false; };
  }, [component.name, tick, mealName]);

  // Alternative condivise con il nutrizionista per questo alimento del piano: per prime.
  useEffect(() => {
    if (!athleteId || !ref) { setLinked([]); return undefined; }
    let active = true;
    // Un'alternativa già concordata con il nutrizionista non si blocca: al massimo si scrive lo scostamento.
    loadAlternatives(athleteId, component.name).then(rows => active && setLinked(rows.filter(r => !agreed || r.createdBy !== athleteId)
      .map(r => { const o = option(ref, r.food); return { ...o, linkId: r.linkId, judge: o.judge ? { ...o.judge, ok: true } : o.judge }; })
      .filter(o => o.food))).catch(() => {});
    return () => { active = false; };
  }, [athleteId, ref, component.name, agreed]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!ref || q.trim().length < 2) { setResults(null); return; }
    let active = true;
    const t = setTimeout(() => {
      // Nella ricerca si vede tutto, anche quello che non torna: con scritto accanto perché non va bene.
      const rank = o => (o.judge?.ok ? (o.judge.level === "ok" ? 0 : 1) : 2);
      searchFoods(q.trim(), 15).then(rows => active && setResults((rows || []).filter(f => f.kcal !== null)
        .map(f => option(ref, f)).filter(o => o.food).sort((a, b) => rank(a) - rank(b) || sourceRank(a.food.source) - sourceRank(b.food.source))))
        .catch(() => active && setResults([]));
    }, 300);
    return () => { active = false; clearTimeout(t); };
  }, [q, ref]);

  // Ruolo del gruppo del piano: decide il macro da tenere uguale e quali alimenti possono entrare.
  const roleOf = r => slotRole({ groupTitle, name: component.name, per100: r.per100 });

  function option(r, f) {
    const role = roleOf(r);
    const anchor = anchorMacro(role);
    const eq = equivalentGrams(r.per100, grams, per100Of(f), anchor);
    if (!eq) return { food: null };
    const delta = macroDelta(r.per100, grams, per100Of(f), eq.grams);
    const judge = judgeSwap({ original: r.per100, grams, replacement: per100Of(f), newGrams: eq.grams, anchor,
      ctx: { role, mealName, originalName: component.name, candidateName: [f.name, f.brand].filter(Boolean).join(" "), candidateLiquid: f.basis === "ml" } });
    return { food: f, grams: eq.grams, by: eq.by, delta, judge, role };
  }

  // Un alimento cercato o scansionato scelto come sostituto resta legato a quello del piano, anche per il nutrizionista.
  const pick = o => {
    if (athleteId && !o.linkId && !(suggestions || []).some(x => x.food.id === o.food.id)) linkAlternative(athleteId, component.name, o.food.id).catch(() => {});
    choose(o);
  };
  const skip = () => onPick({
    foodId: null, versionId: null, source: null, name: component.name, grams: 0, unit: "g", by: "non-mangiato", skipped: true,
    per100: ref.per100, replaces: { name: component.name, grams, per100: ref.per100, refName: ref.food.name },
  });
  const choose = o => onPick({
    foodId: o.food.id, versionId: o.food.version_id || null, source: o.food.source || null, name: foodLabel(o.food), grams: o.grams, unit: "g", by: o.by,
    per100: per100Of(o.food), replaces: { name: component.name, grams, per100: ref.per100, refName: ref.food.name },
  });

  const row = o => (
    <li key={o.food.id}>
      <button type="button" onClick={() => pick(o)} disabled={o.judge && !o.judge.ok}>
        <span className="line">
          <span>{foodLabel(o.food)}{o.food.state === "cooked" ? " (cotto)" : ""}</span>
          <span className="qty">{o.grams} g</span>
        </span>
        <small className="muted">{deltaText(o)}</small>
        <small className="muted">{sourceText(o.food)}</small>
        {o.judge && o.judge.level !== "ok" && (
          <small className={o.judge.ok ? "freq-warn" : "swap-off"}>
            {o.judge.reason || `Fuori tolleranza su ${o.judge.warn.map(k => MACRO_LABEL[k]).join(" e ")}.`}
          </small>
        )}
      </button>
    </li>
  );

  return (
    <div className="substitute" role="region" aria-label={`Sostituisci ${component.name}`}>
      {ref === undefined && <p className="muted">Cerco i valori di {component.name}…</p>}
      {ref === null && <PickReference name={component.name} onPick={f => withCategory(f).then(r => { setReference(component.name, r); setRef(r); setSuggestions(null); setTick(t => t + 1); })} />}
      {ref && (
        <>
          {/* Nave 21/12: «non ho mangiato le olive». Si toglie dal pasto e i valori scendono di quanto vale nel piano. */}
          <button type="button" className="ios-row meal-other sub-skip" onClick={skip}>
            <CircleSlash size={16} strokeWidth={1.75} aria-hidden="true" />
            <span className="meal-food"><span>Non l'ho mangiato</span>
              <small className="muted num">Lo tolgo dal pasto: −{Math.round(portion(ref.per100, grams).kcal || 0)} kcal</small></span>
          </button>
          <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
            Al posto di {component.name} {grams} g, gruppo {ROLE_LABEL[roleOf(ref)]}. La grammatura tiene uguali
            {" "}{MACRO_LABEL[anchorMacro(roleOf(ref))]} e gli altri valori restano entro la tolleranza; accanto vedi quanto cambiano.
          </p>
          <p className="muted" style={{ margin: 0, fontSize: "0.8rem" }}>
            Valori di riferimento: {ref.food.name} · {sourceText(ref.food)}.
            {isGenericSource(ref.food.source) && " Se il tuo prodotto ha un'etichetta, aggiungila dal catalogo: i suoi valori battono le tabelle."}
          </p>
          {agreed && linked.length === 0 && <p className="muted" style={{ margin: 0 }}>Per questo alimento il coach non ha messo altre alternative oltre a quelle del piano. Se ti serve un cambio, scrivigli.</p>}
          {!agreed && <input className="input ios-search-input" type="search" placeholder="Cerca un alimento nel catalogo" aria-label="Cerca un alimento nel catalogo"
            value={q} onChange={e => setQ(e.target.value)} />}
          {results !== null && (
            <ul className="sub-list" aria-label="Risultati">
              {results.filter(o => o.food).length ? results.filter(o => o.food).map(row) : <li className="muted">Nessun alimento adatto: prova un altro nome.</li>}
            </ul>
          )}
          {results === null && (
            <>
              {linked.length > 0 && (
                <>
                  <h3 className="eyebrow" style={{ margin: "0.5rem 0 0" }}>{agreed ? "Alternative del coach" : "Le tue alternative"}</h3>
                  <ul className="sub-list">{linked.map(row)}</ul>
                </>
              )}
              {!agreed && <h3 className="eyebrow" style={{ margin: "0.5rem 0 0" }}>Suggeriti</h3>}
              {agreed ? null : suggestions === null ? <p className="muted">Calcolo…</p> : (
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
