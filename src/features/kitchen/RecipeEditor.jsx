// Nuova ricetta o modifica (Nave 7/12): la scrivono il coach e i suoi atleti. Gli alimenti si scelgono dal catalogo,
// così ogni ingrediente ha i suoi valori e la ricetta si ricalibra sul pasto come le altre.
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Heart, Link2, Trash2 } from "lucide-react";
import { searchFoods } from "../../lib/foodApi.js";
import { per100Of } from "../../lib/foodReference.js";
import { slotRole } from "../../lib/foodRules.js";
import { sourceLabel } from "../../lib/foodSources.js";
import { CATEGORIES } from "../../lib/recipeBook/recipes.js";
import { MEALS, baseMacros, mealsFromCat, titleCore } from "../../lib/recipeBook/fit.js";
import { saveRecipe } from "./recipeApi.js";
import RecipeImport from "./RecipeImport.jsx";
import "../../styles/contenuti-1212.css";
import NumberField from "../../ui/NumberField.jsx";
import { isAlone } from "../../lib/soloState.js";

const START = { carbs: 80, protein: 120, fat: 10, veg: 150, fruit: 120, sweet: 10 };
const r0 = v => Math.round(v || 0);

// 12/12: pasti per cui va bene (anche più d'uno), raccolta del coach, cuore della ricetta (ingredienti che restano
// in proporzione quando le dosi si adattano al pasto) e, per l'atleta, la proposta al coach per il ricettario dello studio.
export default function RecipeEditor({ home, initial = null, onSaved, importText = "", collections = [] }) {
  const row = initial?.row;
  const [title, setTitle] = useState(row?.title || "");
  const [cat, setCat] = useState(row?.cat || "unico");
  const [minutes, setMinutes] = useState(row?.minutes ? String(row.minutes) : "");
  const [tool, setTool] = useState(row?.tool || "");
  const [foods, setFoods] = useState(() => (row?.ingredients || []).filter(f => f.grams > 0));
  const [free, setFree] = useState(() => (row?.ingredients || []).filter(f => !(f.grams > 0)).map(f => f.name).join(", "));
  const [steps, setSteps] = useState((row?.steps || []).join("\n"));
  const [source, setSource] = useState(row?.source_url || "");
  const [suggestedBy, setSuggestedBy] = useState(row?.suggested_by || "");
  const [shared, setShared] = useState(row ? row.shared : true);
  const [meals, setMeals] = useState(row?.meals?.length ? row.meals : null); // null = dal tipo di piatto
  const [collection, setCollection] = useState(row?.collection_id || "");
  const [proposed, setProposed] = useState(row ? row.proposed : false);
  const mealList = meals || mealsFromCat(cat);
  const toggleMeal = k => { const next = mealList.includes(k) ? mealList.filter(x => x !== k) : [...mealList, k]; setMeals(MEALS.map(([x]) => x).filter(x => next.includes(x))); };
  const [q, setQ] = useState("");
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [importing, setImporting] = useState(Boolean(importText));
  const [pending, setPending] = useState([]); // ingredienti letti dal link o dal testo, da abbinare al catalogo
  const [pick, setPick] = useState(null); // indice dell'ingrediente in sospeso che si sta cercando
  const [from, setFrom] = useState("");

  useEffect(() => {
    if (q.trim().length < 2) { setResults(null); return undefined; }
    let active = true;
    const t = setTimeout(() => searchFoods(q.trim(), 10)
      .then(list => active && setResults((list || []).filter(f => f.kcal !== null)))
      .catch(() => active && setResults([])), 300);
    return () => { active = false; clearTimeout(t); };
  }, [q]);

  const toFood = (f, grams) => {
    const per100 = per100Of(f);
    const role = slotRole({ name: f.name, per100 });
    return { name: [f.name, f.brand].filter(Boolean).join(" · "), grams: grams > 0 ? grams : START[role] ?? 100, role, per100, food_id: f.id,
      core: role !== "veg" && titleCore(title, f.name) };
  };
  const add = f => {
    if (pick !== null && pending[pick]) { resolve(pick, f); return; }
    setFoods(list => [...list, toFood(f)]);
    setQ(""); setResults(null);
  };
  // Ingrediente in sospeso: abbinato a una voce del catalogo, lasciato "a piacere" o tolto.
  const resolve = (i, f) => {
    const p = pending[i];
    if (f) setFoods(list => [...list, toFood(f, p.grams)]);
    setPending(list => list.filter((_, j) => j !== i));
    setPick(null); setQ(""); setResults(null);
  };
  const toFree = i => { const n = pending[i].name; setFree(v => [v.trim(), n].filter(Boolean).join(", ")); resolve(i, null); };

  // Bozza letta da link o testo: si riempiono solo i campi vuoti, gli ingredienti sicuri vanno subito tra quelli scelti.
  const applyDraft = d => {
    if (d.title && !title.trim()) setTitle(d.title);
    if (d.source_url && !source.trim()) setSource(d.source_url);
    if (d.partial) return;
    if (d.cat) setCat(d.cat);
    if (d.minutes && !minutes) setMinutes(String(d.minutes));
    if (d.tool && !tool.trim()) setTool(d.tool);
    if (d.steps?.length && !steps.trim()) setSteps(d.steps.join("\n"));
    const sure = d.ingredients.filter(x => x.food && x.grams > 0);
    const qb = d.ingredients.filter(x => !(x.grams > 0)).map(x => x.name);
    setFoods(list => [...list, ...sure.map(x => toFood(x.food, x.grams))]);
    if (qb.length) setFree(v => [v.trim(), ...qb].filter(Boolean).join(", "));
    setPending(d.ingredients.filter(x => !x.food && x.grams > 0));
    setFrom(`${d.from ? `Bozza letta da ${d.from}` : "Bozza letta dal testo"}: controlla nomi, grammi e passaggi.${d.steps?.length ? "" : " I passaggi non sono nel testo (spesso sono nelle foto del post): scrivili tu."}`);
    setImporting(false);
  };
  const toggleCore = i => setFoods(list => list.map((f, j) => (j === i ? { ...f, core: !f.core } : f)));
  const setGrams = (i, g) => setFoods(list => list.map((f, j) => (j === i ? { ...f, grams: g } : f)));
  const remove = i => setFoods(list => list.filter((_, j) => j !== i));

  const freeList = free.split(",").map(s => s.trim()).filter(Boolean);
  const macros = useMemo(() => baseMacros({ foods }), [foods]);
  const stepList = steps.split("\n").map(s => s.trim()).filter(Boolean);
  const okUrl = !source.trim() || /^https:\/\//.test(source.trim());
  const valid = title.trim().length >= 2 && foods.length > 0 && foods.every(f => f.grams > 0) && okUrl && !pending.length;

  const save = async () => {
    setBusy(true); setError("");
    const values = {
      title: title.trim(), cat, minutes: Number(minutes) || null, tool: tool.trim() || null,
      ingredients: [...foods.map(f => ({ ...f, grams: Number(f.grams) })), ...freeList.map(name => ({ name, grams: null }))],
      steps: stepList, source_url: source.trim() || null, suggested_by: suggestedBy || null,
      meals: mealList, collection_id: collection || null,
      ...(home.isCoach ? { shared } : { proposed }),
      ...(row ? {} : { professional_id: home.professionalId }),
    };
    try { onSaved(await saveRecipe(row?.id, values)); } catch (e) { setError(e.message || "Non sono riuscito a salvare."); } finally { setBusy(false); }
  };

  return (
    <div className="stack recipe-editor">
      {!row && (
        <div className="ios-group import-group">
          <button type="button" className="ios-row import-toggle" aria-expanded={importing} onClick={() => setImporting(v => !v)}>
            <Link2 size={18} strokeWidth={2} aria-hidden="true" />
            <span className="ios-label">Compila da link o testo<small className="muted">Siti di ricette, PDF, didascalie dei social</small></span>
            <ChevronDown size={18} strokeWidth={2} aria-hidden="true" className={importing ? "flip" : ""} />
          </button>
          {importing && <div className="import-body"><RecipeImport initialText={importText} onDraft={applyDraft} /></div>}
        </div>
      )}
      {from && <p className="muted hint" style={{ margin: 0 }}>{from}</p>}
      <label className="field"><span>Nome</span>
        <input className="input" value={title} maxLength={120} placeholder="Es. Pollo al curry con riso" onChange={e => setTitle(e.target.value)} /></label>
      <div className="chips" role="radiogroup" aria-label="Categoria">
        {CATEGORIES.map(([k, l]) => (
          <button key={k} type="button" role="radio" aria-checked={cat === k} className={`chip${cat === k ? " on" : ""}`} onClick={() => setCat(k)}>{l}</button>
        ))}
      </div>
      <div className="field"><span>Va bene per</span>
        <div className="intake-chips book-meal-chips" role="group" aria-label="Pasti">
          {MEALS.map(([k, l]) => (
            <button key={k} type="button" className={`chip${mealList.includes(k) ? " on" : ""}`} aria-pressed={mealList.includes(k)} onClick={() => toggleMeal(k)}>{l}</button>
          ))}
        </div>
      </div>
      {collections.length > 0 && (
        <label className="field"><span>{isAlone() ? "Raccolta" : "Raccolta del coach"}</span>
          <select className="input" value={collection} onChange={e => setCollection(e.target.value)}>
            <option value="">Nessuna</option>
            {collections.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>
      )}
      <div className="editor-pair">
        <label className="field"><span>Minuti</span>
          <input className="input num" inputMode="numeric" value={minutes} onChange={e => setMinutes(e.target.value.replace(/\D/g, "").slice(0, 3))} /></label>
        <label className="field"><span>Cottura</span>
          <input className="input" value={tool} maxLength={80} placeholder="Padella, forno, friggitrice…" onChange={e => setTool(e.target.value)} /></label>
      </div>

      <h3 className="ios-header">Ingredienti per una porzione</h3>
      {foods.length > 1 && <p className="muted hint" style={{ margin: 0 }}>Il cuore ♥ sono gli ingredienti che fanno la ricetta (in una carbonara uova, guanciale, pecorino e pasta): quando le dosi si adattano al pasto restano nelle loro proporzioni.</p>}
      <input className="input ios-search-input" type="search" placeholder="Aggiungi un alimento dal catalogo" aria-label="Aggiungi un alimento"
        value={q} onChange={e => setQ(e.target.value)} />
      {pending.length > 0 && (
        <div className="ios-group pending-group" aria-label="Da abbinare al catalogo">
          <div className="ios-row"><span className="ios-label"><strong>Da abbinare al catalogo</strong><small className="muted">Scegli la voce giusta, così la ricetta ha i valori e si ricalibra sul pasto.</small></span></div>
          {pending.map((p, i) => (
            <div key={`${p.name}-${i}`} className={`ios-row pending-row${pick === i ? " on" : ""}`}>
              <span className="meal-food"><strong>{p.name}</strong> <span className="num muted">{p.grams} g</span></span>
              <div className="pending-actions">
                {p.candidates.slice(0, 2).map(f => (
                  <button key={f.id} type="button" className="chip" onClick={() => resolve(i, f)}>{[f.name, f.brand].filter(Boolean).join(" · ")}</button>
                ))}
                <button type="button" className="chip" aria-pressed={pick === i} onClick={() => { setPick(i); setQ(p.name); }}>Cerca</button>
                <button type="button" className="chip" onClick={() => toFree(i)}>A piacere</button>
                <button type="button" className="icon-btn" aria-label={`Togli ${p.name}`} onClick={() => resolve(i, null)}><Trash2 size={16} strokeWidth={2} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
      {results && (
        <ul className="sub-list" aria-label="Risultati">
          {results.length ? results.map(f => (
            <li key={f.id}><button type="button" onClick={() => add(f)}>
              <span className="line"><span>{[f.name, f.brand].filter(Boolean).join(" · ")}</span><span className="qty">{Math.round(f.kcal)} kcal</span></span>
              <small className="muted">{sourceLabel(f.source)}</small>
            </button></li>
          )) : <li className="muted">Nessun risultato: prova un altro nome.</li>}
        </ul>
      )}
      {foods.length > 0 && (
        <div className="ios-group">
          {foods.map((f, i) => (
            <div key={`${f.food_id}-${i}`} className="ios-row composer-row">
              <span className="meal-food"><strong>{f.name}</strong>{f.core && <small>Cuore della ricetta</small>}</span>
              <button type="button" className={`icon-btn book-core-btn${f.core ? " on" : ""}`} aria-pressed={Boolean(f.core)} aria-label={`${f.name}: cuore della ricetta`} onClick={() => toggleCore(i)}>
                <Heart size={16} strokeWidth={2} aria-hidden="true" />
              </button>
              <NumberField className="input grams-input num" max={1000} aria-label={`Grammi di ${f.name}`}
                value={f.grams} onChange={v => setGrams(i, v || 0)} />
              <button type="button" className="icon-btn" aria-label={`Togli ${f.name}`} onClick={() => remove(i)}><Trash2 size={16} strokeWidth={2} /></button>
            </div>
          ))}
          <div className="ios-row"><span className="ios-label"><small className="num">{r0(macros.kcal)} kcal · C {r0(macros.carbs_g)} · P {r0(macros.protein_g)} · G {r0(macros.fat_g)}</small></span></div>
        </div>
      )}
      <label className="field"><span>A piacere (senza grammi)</span>
        <input className="input" value={free} placeholder="Sale e pepe, origano, limone" onChange={e => setFree(e.target.value)} /></label>

      <label className="field"><span>Come si fa (un passaggio per riga)</span>
        <textarea className="input ios-area" rows={5} value={steps} onChange={e => setSteps(e.target.value)} /></label>
      <label className="field"><span>Link alla fonte (facoltativo)</span>
        <input className="input" type="url" inputMode="url" value={source} placeholder="https://…" onChange={e => setSource(e.target.value)} /></label>
      {!okUrl && <p className="freq-warn hint" style={{ margin: 0 }}>Il link deve iniziare con https://</p>}

      {home.isCoach && (
        <div className="ios-group">
          <label className="ios-row"><span className="ios-label">Suggerita da</span>
            <select className="role-select" value={suggestedBy} onChange={e => setSuggestedBy(e.target.value)}>
              <option value="">Nessuno</option>
              {home.athletes.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select></label>
          <label className="ios-row"><span className="ios-label">Visibile ai tuoi atleti</span>
            <input type="checkbox" role="switch" className="ios-switch" checked={shared} onChange={e => setShared(e.target.checked)} /></label>
        </div>
      )}
      {!home.isCoach && !isAlone() && !row?.shared && (
        <div className="ios-group">
          <label className="ios-row"><span className="ios-label">Proponila a {home.professionalName || "il coach"}<small>Se la approva entra nel ricettario dello studio, con il tuo nome sopra</small></span>
            <input type="checkbox" role="switch" className="ios-switch" checked={proposed} onChange={e => setProposed(e.target.checked)} /></label>
        </div>
      )}
      {pending.length > 0 && <p className="freq-warn hint" style={{ margin: 0 }}>Prima di salvare abbina, lascia a piacere o togli {pending.length === 1 ? "l'ingrediente in sospeso" : `i ${pending.length} ingredienti in sospeso`}.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="btn" disabled={!valid || busy} onClick={save}>{busy ? "Salvo…" : row ? "Salva le modifiche" : "Aggiungi al ricettario"}</button>
    </div>
  );
}
