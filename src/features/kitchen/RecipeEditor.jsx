// Nuova ricetta o modifica (Nave 7/12): la scrivono il coach e i suoi atleti. Gli alimenti si scelgono dal catalogo,
// così ogni ingrediente ha i suoi valori e la ricetta si ricalibra sul pasto come le altre.
import { useEffect, useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { searchFoods } from "../../lib/foodApi.js";
import { per100Of } from "../../lib/foodReference.js";
import { slotRole } from "../../lib/foodRules.js";
import { sourceLabel } from "../../lib/foodSources.js";
import { CATEGORIES } from "../../lib/recipeBook/recipes.js";
import { baseMacros } from "../../lib/recipeBook/fit.js";
import { saveRecipe } from "./recipeApi.js";

const START = { carbs: 80, protein: 120, fat: 10, veg: 150, fruit: 120, sweet: 10 };
const r0 = v => Math.round(v || 0);

export default function RecipeEditor({ home, initial = null, onSaved }) {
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
  const [q, setQ] = useState("");
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (q.trim().length < 2) { setResults(null); return undefined; }
    let active = true;
    const t = setTimeout(() => searchFoods(q.trim(), 10)
      .then(list => active && setResults((list || []).filter(f => f.kcal !== null)))
      .catch(() => active && setResults([])), 300);
    return () => { active = false; clearTimeout(t); };
  }, [q]);

  const add = f => {
    const per100 = per100Of(f);
    const name = [f.name, f.brand].filter(Boolean).join(" · ");
    const role = slotRole({ name: f.name, per100 });
    setFoods(list => [...list, { name, grams: START[role] ?? 100, role, per100, food_id: f.id }]);
    setQ(""); setResults(null);
  };
  const setGrams = (i, g) => setFoods(list => list.map((f, j) => (j === i ? { ...f, grams: g } : f)));
  const remove = i => setFoods(list => list.filter((_, j) => j !== i));

  const freeList = free.split(",").map(s => s.trim()).filter(Boolean);
  const macros = useMemo(() => baseMacros({ foods }), [foods]);
  const stepList = steps.split("\n").map(s => s.trim()).filter(Boolean);
  const okUrl = !source.trim() || /^https:\/\//.test(source.trim());
  const valid = title.trim().length >= 2 && foods.length > 0 && foods.every(f => f.grams > 0) && okUrl;

  const save = async () => {
    setBusy(true); setError("");
    const values = {
      title: title.trim(), cat, minutes: Number(minutes) || null, tool: tool.trim() || null,
      ingredients: [...foods.map(f => ({ ...f, grams: Number(f.grams) })), ...freeList.map(name => ({ name, grams: null }))],
      steps: stepList, source_url: source.trim() || null, suggested_by: suggestedBy || null,
      ...(home.isCoach ? { shared } : {}),
      ...(row ? {} : { professional_id: home.professionalId }),
    };
    try { onSaved(await saveRecipe(row?.id, values)); } catch (e) { setError(e.message || "Non sono riuscito a salvare."); } finally { setBusy(false); }
  };

  return (
    <div className="stack recipe-editor">
      <label className="field"><span>Nome</span>
        <input className="input" value={title} maxLength={120} placeholder="Es. Pollo al curry con riso" onChange={e => setTitle(e.target.value)} /></label>
      <div className="chips" role="radiogroup" aria-label="Categoria">
        {CATEGORIES.map(([k, l]) => (
          <button key={k} type="button" role="radio" aria-checked={cat === k} className={`chip${cat === k ? " on" : ""}`} onClick={() => setCat(k)}>{l}</button>
        ))}
      </div>
      <div className="editor-pair">
        <label className="field"><span>Minuti</span>
          <input className="input num" inputMode="numeric" value={minutes} onChange={e => setMinutes(e.target.value.replace(/\D/g, "").slice(0, 3))} /></label>
        <label className="field"><span>Cottura</span>
          <input className="input" value={tool} maxLength={80} placeholder="Padella, forno, friggitrice…" onChange={e => setTool(e.target.value)} /></label>
      </div>

      <h3 className="ios-header">Ingredienti per una porzione</h3>
      <input className="input ios-search-input" type="search" placeholder="Aggiungi un alimento dal catalogo" aria-label="Aggiungi un alimento"
        value={q} onChange={e => setQ(e.target.value)} />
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
              <span className="meal-food"><strong>{f.name}</strong></span>
              <input className="input grams-input num" type="number" inputMode="numeric" min="1" max="1000" aria-label={`Grammi di ${f.name}`}
                value={f.grams} onChange={e => setGrams(i, Number(e.target.value) || 0)} />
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
      {!home.isCoach && !row && (
        <p className="muted hint" style={{ margin: 0 }}>La vedete tu e {home.professionalName}. Se la condivide, la trovano anche gli altri atleti, con il tuo nome sopra.</p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="btn" disabled={!valid || busy} onClick={save}>{busy ? "Salvo…" : row ? "Salva le modifiche" : "Aggiungi al ricettario"}</button>
    </div>
  );
}
