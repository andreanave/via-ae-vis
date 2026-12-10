// Ricette (Nave 7/12, unito alle "ricette e cotture" l'8/12): ricette vere, ricalibrate sul pasto del piano scelto,
// e cotture semplici con gli alimenti del pasto.
// Le grammature cambiano per centrare il target del pasto; se una ricetta non ci arriva, lo scostamento è scritto.
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Check, ChevronRight, Clock, ExternalLink, Flame, Pencil, Plus, Search, Share2, Trash2 } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { chosenComponents, planDays, shortDay } from "../../lib/kitchen/planDays.js";
import { recipeIdeas } from "../../lib/recipes.js";
import { formatQty } from "../../lib/fiber/planDay.js";
import { CATEGORIES, catLabel, RECIPES } from "../../lib/recipeBook/recipes.js";
import { avoidedIn, categoriesFor, fitRecipe, mealTargetOf, searchRecipes } from "../../lib/recipeBook/fit.js";
import { pieceHint } from "../../lib/recipeBook/foods.js";
import { useKitchen } from "./useKitchen.js";
import { deleteRecipe, loadRecipes, recipeHome, shareRecipe } from "./recipeApi.js";
import RecipeEditor from "./RecipeEditor.jsx";
import Band from "../../ui/Band.jsx";
import Sheet from "../../ui/Sheet.jsx";
import Stepper from "../../ui/Stepper.jsx";

const r0 = v => Math.round(v || 0);
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const MACROS = [["carbs_g", "carbo g"], ["protein_g", "prot g"], ["fat_g", "grassi g"], ["kcal", "kcal"]];
const NAMES = { carbs_g: "carboidrati", protein_g: "proteine", fat_g: "grassi", kcal: "kcal" };

// Lo scostamento più grande, in parole: "proteine −12 g".
export function fitNote(fit) {
  if (!fit.diff) return "Porzione base";
  if (fit.level === "ok") return "Sul tuo pasto";
  const [k, v] = ["carbs_g", "protein_g", "fat_g"].map(x => [x, fit.diff[x]]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
  return `${NAMES[k]} ${v > 0 ? "+" : "−"}${Math.abs(r0(v))} g`;
}

// Badge di una ricetta (Nave 7/12): chi l'ha caricata, chi l'ha suggerita, se è ancora da condividere.
export function recipeBadges(recipe, viewerId, isCoach = false) {
  const row = recipe.row;
  if (!row) return [{ label: "Ricettario fit", tone: "brand" }];
  const mine = row.author_id === viewerId;
  const byCoach = row.author_id === row.professional_id;
  const out = [{ label: mine ? "Tua" : byCoach ? `Coach · ${row.author_name}` : `Di ${row.author_name}`, tone: byCoach ? "coach" : "athlete" }];
  if (row.suggested_name) out.push({ label: `Suggerita da ${row.suggested_by === viewerId ? "te" : row.suggested_name}`, tone: "athlete" });
  if (!row.shared) out.push({ label: isCoach ? "Da condividere" : "Solo tu e il coach", tone: "warn" });
  return out;
}

export function Badges({ list }) {
  return <span className="book-badges">{list.map(b => <span key={b.label} className={`book-badge ${b.tone}`}>{b.label}</span>)}</span>;
}

// Pasto proposto all'apertura: quello dell'ora (colazione al mattino, pranzo a mezzogiorno, cena la sera).
function mealForNow(meals) {
  const h = new Date().getHours();
  const want = h < 10 ? /colazion/i : h < 15 ? /pranzo/i : h < 19 ? /spuntin|merend/i : /cena/i;
  return meals.find(m => want.test(m.name)) || meals.find(m => /pranzo|cena/i.test(m.name)) || meals[0] || null;
}

/** Contenuto del pannello di una ricetta: ingredienti ricalibrati, valori, passaggi, porzioni. */
export function RecipeDetail({ recipe, target, mealName, avoid = null, badges = null, actions = null }) {
  const [portions, setPortions] = useState(1);
  const [base, setBase] = useState(false);
  const fit = useMemo(() => fitRecipe(recipe, base ? null : target), [recipe, target, base]);
  const real = fit.rows.filter(r => !r.qb);
  const free = fit.rows.filter(r => r.qb).map(r => r.name);
  const avoided = avoidedIn(recipe, avoid);
  return (
    <div className="stack recipe-sheet book-sheet">
      <p className="muted" style={{ margin: 0 }}>{[catLabel(recipe.cat), recipe.tool, recipe.minutes && `${recipe.minutes} min`].filter(Boolean).join(" · ")}</p>
      {badges && <Badges list={badges} />}
      {target && (
        <div className="seg" role="tablist" aria-label="Dosi">
          <button type="button" role="tab" className="seg-btn" aria-selected={!base} onClick={() => setBase(false)}>Dosi del tuo pasto</button>
          <button type="button" role="tab" className="seg-btn" aria-selected={base} onClick={() => setBase(true)}>Ricetta base</button>
        </div>
      )}
      {avoided.length > 0 && <p className="freq-warn hint" style={{ margin: 0 }}>Contiene {avoided.join(", ")}, che il tuo piano ti chiede di evitare.</p>}
      <div className="day-macros">
        {MACROS.map(([k, l]) => (
          <div key={k}><span className="num">{r0(fit.total[k] * portions)}</span><small>{l}</small>{!base && target && <small className="book-plan">piano {r0(target[k] * portions)}</small>}</div>
        ))}
      </div>
      {!base && target && (
        <p className={`hint ${fit.level === "ok" ? "muted" : "freq-warn"}`} style={{ margin: 0 }}>
          {fit.level === "ok"
            ? "Dosi ricalibrate sul pasto del piano, dentro la tolleranza."
            : `La ricetta si avvicina al pasto ma resta uno scostamento (${fitNote(fit)}): scegline un'altra o chiedi al coach.`}
        </p>
      )}
      <div className="ios-group">
        <div className="ios-row"><span className="ios-label">Porzioni</span><Stepper value={portions} onChange={v => setPortions(v || 1)} min={1} max={8} label="Porzioni" /></div>
      </div>
      <h3 className="ios-header">Ingredienti{portions > 1 ? ` per ${portions} porzioni` : ""}</h3>
      <div className="ios-group">
        {real.map(r => {
          const g = r.grams * portions;
          return (
            <div key={r.name} className={`ios-row${g ? "" : " book-off"}`}>
              <span className="meal-food"><strong>{cap(r.name)}</strong>{pieceHint(r.name, g) && <small>{pieceHint(r.name, g)}</small>}</span>
              <span className="qty num">{g ? `${r0(g)} g` : "non serve"}</span>
            </div>
          );
        })}
        {free.length > 0 && (
          <div className="ios-row"><span className="meal-food"><strong>A piacere</strong><small>{cap(free.join(", "))}</small></span></div>
        )}
      </div>
      <h3 className="ios-header">Come si fa</h3>
      {recipe.steps.length ? <ol className="recipe-steps">{recipe.steps.map(st => <li key={st}>{st}</li>)}</ol> : <p className="muted" style={{ margin: 0 }}>Nessun passaggio scritto.</p>}
      {recipe.sourceUrl && (
        <a className="btn link book-source" href={recipe.sourceUrl} target="_blank" rel="noopener noreferrer">
          <ExternalLink size={16} strokeWidth={2} aria-hidden="true" />Fonte originale</a>
      )}
      {actions}
      <p className="muted hint" style={{ margin: 0 }}>
        Grammi a crudo. {recipe.row ? "Valori dal catalogo alimenti." : "Valori medi da tabelle ed etichette tipiche."} Se usi un prodotto diverso i numeri cambiano un po'.
      </p>
    </div>
  );
}

export default function RecipeBookPage() {
  const actor = useActor();
  const k = useKitchen(actor.id);
  const [params] = useSearchParams();
  const days = useMemo(() => (k.content ? planDays(k.content, k.today, 2) : []), [k.content, k.today]);
  const [dayIndex, setDayIndex] = useState(params.get("giorno") === "1" ? 1 : 0);
  const meals = days[dayIndex]?.meals || [];
  const [mealName, setMealName] = useState(params.get("pasto"));
  const meal = mealName === "" ? null : meals.find(m => m.name === mealName) || mealForNow(meals);
  const target = mealTargetOf(meal);
  // Ricette e cotture (Nave 8/12: un solo posto per le ricette): idee semplici con gli alimenti e i grammi del pasto scelto.
  const ideas = useMemo(() => {
    if (!meal) return [];
    const components = meal.groups.flatMap(g => chosenComponents(g, new Map(), k.habits, k.avoid).components);
    return recipeIdeas(components, 5);
  }, [meal, k.habits, k.avoid]);
  const [cat, setCat] = useState(params.get("pasto") ? "adatte" : null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(null);
  const [idea, setIdea] = useState(null); // cottura semplice con gli alimenti del pasto
  const [mine, setMine] = useState([]); // ricette inserite a mano visibili all'utente
  const [home, setHome] = useState(null); // ricettario in cui l'utente può scrivere
  const [editing, setEditing] = useState(() => (params.get("importa") ? "new" : null)); // null, "new" o la ricetta da modificare
  const importText = params.get("importa") || "";
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");
  const isCoach = actor.role === "professional";

  useEffect(() => {
    if (actor.assisting) { setHome(null); }
    else recipeHome(actor).then(setHome).catch(() => setHome(null));
    loadRecipes().then(setMine).catch(() => setMine([]));
  }, [actor.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const all = useMemo(() => [...mine, ...RECIPES], [mine]);
  const toShare = mine.filter(r => isCoach && !r.row.shared);
  const canEdit = r => Boolean(r?.row) && !actor.assisting && (r.row.author_id === actor.id || r.row.professional_id === actor.id);
  const replace = saved => { setMine(list => [saved, ...list.filter(x => x.id !== saved.id)]); setOpen(o => (o?.id === saved.id ? saved : o)); };
  const onSaved = saved => { replace(saved); setEditing(null); setOpen(saved); };
  const toggleShare = async r => { setError(""); try { replace(await shareRecipe(r.id, !r.row.shared)); } catch (e) { setError(e.message); } };
  const remove = async r => {
    setError("");
    try { await deleteRecipe(r.id); setMine(list => list.filter(x => x.id !== r.id)); setOpen(null); } catch (e) { setError(e.message); }
  };

  const cats = categoriesFor(meal?.name);
  const filter = cat || (meal && cats ? "adatte" : "tutte");
  const list = useMemo(() => {
    const found = searchRecipes(q, all)
      .filter(r => filter === "tutte" || (filter === "voi" ? Boolean(r.row) : filter === "condividere" ? r.row && !r.row.shared
        : filter === "adatte" ? !cats || cats.includes(r.cat) : r.cat === filter))
      .map(recipe => ({ recipe, fit: fitRecipe(recipe, target), avoided: avoidedIn(recipe, k.avoid) }));
    // Prima le ricette che centrano il pasto, poi le altre; quelle con alimenti da evitare in fondo.
    return found.sort((a, b) => (a.avoided.length > 0) - (b.avoided.length > 0) || a.fit.score - b.fit.score);
  }, [q, filter, cats?.join(), target, k.avoid, all]); // eslint-disable-line react-hooks/exhaustive-deps

  const head = (
    <Band back={isCoach ? { to: "/", label: "Atleti" } : { to: "/alimentazione", label: "Il tuo piano" }} eyebrow={isCoach ? "Alimentazione" : "Il tuo assistente"} title="Ricette"
      actions={home && <button type="button" className="icon-btn on-band" aria-label="Nuova ricetta" onClick={() => setEditing("new")}><Plus size={22} strokeWidth={2} /></button>} />
  );
  if (k.loading) return <section className="hf-page hf-flow kitchen">{head}<p className="muted">Caricamento…</p></section>;

  return (
    <section className="hf-page hf-flow kitchen book">
      {head}
      {days.length > 0 && (
        <div className="hf-card book-context">
          <span className="ios-label"><strong>Dosi sul pasto del piano</strong>
            <small>{target ? `${meal.name}: ${r0(target.kcal)} kcal · C ${r0(target.carbs_g)} · P ${r0(target.protein_g)} · G ${r0(target.fat_g)}` : "Porzione base delle ricette"}</small></span>
          <div className="seg" role="tablist" aria-label="Giorno">
            {days.map((x, i) => (
              <button key={x.day} type="button" role="tab" className="seg-btn" aria-selected={i === dayIndex}
                onClick={() => { setDayIndex(i); setMealName(null); }}>{i === 0 ? "Oggi" : `Domani · ${shortDay(x.day)}`}</button>
            ))}
          </div>
          <div className="chips book-cats" role="radiogroup" aria-label="Pasto">
            {meals.map(m => (
              <button key={m.key || m.name} type="button" role="radio" className={`chip${m === meal ? " on" : ""}`} aria-checked={m === meal}
                onClick={() => { setMealName(m.name); setCat(null); }}>{m.name}</button>
            ))}
            <button type="button" role="radio" className={`chip${!meal ? " on" : ""}`} aria-checked={!meal} onClick={() => { setMealName(""); setCat(null); }}>Porzione base</button>
          </div>
        </div>
      )}

      {!isCoach && ideas.length > 0 && (
        <section className="hf-card recipes" aria-labelledby="idee-pasto">
          <div className="hf-head">
            <span className="hf-head-icon alt" aria-hidden="true"><Flame size={16} strokeWidth={2} /></span>
            <h2 id="idee-pasto">Con gli alimenti di {meal.name.toLowerCase()}</h2>
          </div>
          <div className="recipe-scroll">
            {ideas.map(r => (
              <button key={r.key} type="button" className="recipe-tile plan-idea" onClick={() => setIdea(r)}>
                <strong>{r.title}</strong>
                <small>{r.method}</small>
                <span className="recipe-time"><Clock size={13} strokeWidth={2} aria-hidden="true" />{r.minutes} min</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <label className="book-search">
        <Search size={18} strokeWidth={2} aria-hidden="true" />
        <input className="input ios-search-input" type="search" placeholder="Cerca: pollo, friggitrice, senza cottura…" aria-label="Cerca una ricetta"
          value={q} onChange={e => setQ(e.target.value)} />
      </label>
      <div className="chips book-cats" role="radiogroup" aria-label="Categoria">
        {[...(meal && cats ? [["adatte", `Per ${meal.name.toLowerCase()}`]] : []), ["tutte", "Tutte"],
          ...(toShare.length ? [["condividere", `Da condividere · ${toShare.length}`]] : []),
          ...(mine.length ? [["voi", isCoach ? "Inserite da voi" : "Inserite da te e dal coach"]] : []), ...CATEGORIES].map(([key, label]) => (
          <button key={key} type="button" role="radio" className={`chip${filter === key ? " on" : ""}`} aria-checked={filter === key}
            onClick={() => setCat(key)}>{label}</button>
        ))}
      </div>

      {list.length === 0 && <p className="muted">Nessuna ricetta trovata: prova un'altra parola.</p>}
      <div className="ios-group book-list">
        {list.map(({ recipe, fit, avoided }) => (
          <button key={recipe.key} type="button" className={`ios-row book-row${avoided.length ? " book-off" : ""}`} onClick={() => setOpen(recipe)}>
            <span className="meal-food">
              <strong>{recipe.title}</strong>
              {recipe.row && <Badges list={recipeBadges(recipe, actor.id, isCoach)} />}
              <small>{recipe.minutes ? <><Clock size={12} strokeWidth={2} aria-hidden="true" /> {recipe.minutes} min · </> : null}{catLabel(recipe.cat)}
                {" · "}<span className="num">{r0(fit.total.kcal)} kcal · P {r0(fit.total.protein_g)}</span></small>
            </span>
            {avoided.length ? <span className="badge soft">Da evitare</span>
              : target && <span className={`badge ${fit.level === "ok" ? "ok" : "soft"}`}>{fit.level === "ok" && <Check size={12} strokeWidth={3} aria-hidden="true" />}{fitNote(fit)}</span>}
            <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />
          </button>
        ))}
      </div>
      {home && (
        <button type="button" className="btn secondary" onClick={() => setEditing("new")}><Plus size={16} strokeWidth={2} aria-hidden="true" />Aggiungi una ricetta, anche da un link</button>
      )}
      <p className="muted hint" style={{ margin: 0 }}>
        {isCoach
          ? "Le ricette che aggiungi le vedono i tuoi atleti. Quelle dei tuoi atleti restano tra te e loro finché non le condividi: il badge dice chi l'ha caricata o suggerita."
          : "Le ricette del ricettario fit prendono spunto dai ricettari raccolti dal coach. Le dosi si adattano al pasto che scegli: se il coach ti ha dato un pasto preciso, quello resta il riferimento."}
      </p>

      <Sheet open={Boolean(open) && !editing} onClose={() => { setOpen(null); setConfirmDelete(false); }} title={open?.title || ""}>
        {open && (
          <RecipeDetail key={`${open.key}-${meal?.name}-${open.row?.updated_at || ""}`} recipe={open} target={target} mealName={meal?.name} avoid={k.avoid}
            badges={recipeBadges(open, actor.id, isCoach)}
            actions={canEdit(open) && (
              <div className="book-actions">
                {error && <p className="error" role="alert">{error}</p>}
                {isCoach && open.row.professional_id === actor.id && (
                  <button type="button" className="btn secondary" onClick={() => toggleShare(open)}>
                    <Share2 size={16} strokeWidth={2} aria-hidden="true" />{open.row.shared ? "Non mostrarla più agli atleti" : "Condividi con gli atleti"}</button>
                )}
                <button type="button" className="btn secondary" onClick={() => setEditing(open)}><Pencil size={16} strokeWidth={2} aria-hidden="true" />Modifica</button>
                {confirmDelete
                  ? <button type="button" className="btn danger" onClick={() => { setConfirmDelete(false); remove(open); }}><Trash2 size={16} strokeWidth={2} aria-hidden="true" />Elimina davvero</button>
                  : <button type="button" className="btn link danger" onClick={() => setConfirmDelete(true)}>Elimina la ricetta</button>}
              </div>
            )} />
        )}
      </Sheet>
      <Sheet open={Boolean(idea)} onClose={() => setIdea(null)} title={idea?.title || ""}>
        {idea && (
          <div className="stack recipe-sheet">
            <p className="muted" style={{ margin: 0 }}>{idea.method} · {idea.minutes} min. Alimenti e grammi del pasto: i valori restano quelli del piano.</p>
            <h3 className="ios-header">Ingredienti</h3>
            <div className="ios-group">
              {idea.ingredients.map((c, i) => (
                <div key={`${c.name}-${i}`} className="ios-row"><span className="meal-food"><strong>{c.name}</strong></span>
                  <span className="qty num">{formatQty(c)}</span></div>
              ))}
            </div>
            <h3 className="ios-header">Come si fa</h3>
            <ol className="recipe-steps">{idea.steps.map(st => <li key={st}>{st}</li>)}</ol>
            <p className="muted hint" style={{ margin: 0 }}>Spezie, erbe, aceto e limone sono liberi. Olio e condimenti solo quelli del pasto.</p>
          </div>
        )}
      </Sheet>
      <Sheet open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === "new" ? "Nuova ricetta" : "Modifica ricetta"}>
        {editing && home && <RecipeEditor key={editing === "new" ? "new" : editing.id} home={home} initial={editing === "new" ? null : editing} onSaved={onSaved} importText={editing === "new" ? importText : ""} />}
      </Sheet>
    </section>
  );
}
