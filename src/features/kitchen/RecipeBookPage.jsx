// Ricette (Nave 7/12, unito alle "ricette e cotture" l'8/12): ricette vere, ricalibrate sul pasto del piano scelto,
// e cotture semplici con gli alimenti del pasto.
// Le grammature cambiano per centrare il target del pasto; se una ricetta non ci arriva, lo scostamento è scritto.
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { BookMarked, Check, ChevronRight, Clock, ExternalLink, Flame, Inbox, Pencil, Plus, Search, Send, Share2, Trash2, User, UtensilsCrossed, Utensils } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { chosenComponents, planDays, shortDay } from "../../lib/kitchen/planDays.js";
import { recipeIdeas } from "../../lib/recipes.js";
import { formatQty } from "../../lib/fiber/planDay.js";
import { CATEGORIES, catLabel, RECIPES } from "../../lib/recipeBook/recipes.js";
import { MEALS, avoidedIn, fitRecipe, mealKind, mealTargetOf, recipeMeals, searchRecipes } from "../../lib/recipeBook/fit.js";
import { hiddenReason } from "../../lib/recipeBook/limits.js";
import { usePractice } from "../../lib/practice.js";
import { filterRecipes, sourceOptions, toApprove } from "../../lib/recipeBook/filters.js";
import FilterMenu from "../../ui/FilterMenu.jsx";
import "../../styles/contenuti-1212.css";
import { pieceHint } from "../../lib/recipeBook/foods.js";
import { useKitchen } from "./useKitchen.js";
import { deleteCollection, deleteRecipe, loadCollections, loadRecipes, proposeRecipe, recipeHome, saveCollection, shareRecipe } from "./recipeApi.js";
import RecipeEditor from "./RecipeEditor.jsx";
import Band from "../../ui/Band.jsx";
import Sheet from "../../ui/Sheet.jsx";
import DataTable from "../../ui/desk/DataTable.jsx";
import SplitView from "../../ui/desk/SplitView.jsx";
import { useDesk } from "../../ui/desk/useDesk.js";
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
  if (!row.shared && row.proposed) out.push({ label: isCoach ? "Da approvare" : "Proposta al coach", tone: "warn" });
  else if (!row.shared) out.push({ label: isCoach ? "Da condividere" : "Solo tu e il coach", tone: "warn" });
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
const mealLabel = k => MEALS.find(([x]) => x === k)?.[1] || k;
const listText = names => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;

export function RecipeDetail({ recipe, target, mealName, avoid = null, badges = null, actions = null, collectionName = "" }) {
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
      <p className="book-meals muted">Va bene per {recipeMeals(recipe).map(k => mealLabel(k).toLowerCase()).join(", ") || "qualsiasi pasto"}{collectionName ? ` · ${collectionName}` : ""}</p>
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
      {!base && target && fit.core?.length > 0 && (
        <p className="hint book-core">Il cuore della ricetta ({listText(fit.core)}) resta nelle sue proporzioni: si ritoccano solo gli altri ingredienti.{fit.level !== "ok" ? " Per restare questa ricetta non centra del tutto il pasto." : ""}</p>
      )}
      {!base && target && fit.changed?.length > 0 && (
        <p className="hint muted book-core">Per stare nel pasto cambia di più: {fit.changed.map(c => `${c.name} ${c.to ? `${c.from} → ${c.to} g` : "tolto"}`).join(", ")}.</p>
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
              <span className="meal-food"><strong>{cap(r.name)}</strong>{(pieceHint(r.name, g) || r.core) && <small>{[r.core && "Cuore della ricetta", pieceHint(r.name, g)].filter(Boolean).join(" · ")}</small>}</span>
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
  const target = useMemo(() => mealTargetOf(meal), [meal]);
  // Ricette e cotture (Nave 8/12: un solo posto per le ricette): idee semplici con gli alimenti e i grammi del pasto scelto.
  const ideas = useMemo(() => {
    if (!meal) return [];
    const components = meal.groups.flatMap(g => chosenComponents(g, new Map(), k.habits, k.avoid).components);
    return recipeIdeas(components, 5);
  }, [meal, k.habits, k.avoid]);
  // Filtri a menu (Nave 12/12): pasto, tipo di piatto, da chi, raccolta del coach. "auto" = il pasto scelto sopra.
  const [mealF, setMealF] = useState("auto");
  const [catF, setCatF] = useState("");
  const [sourceF, setSourceF] = useState("");
  const [collectionF, setCollectionF] = useState("");
  const [approveF, setApproveF] = useState(false);
  const [collections, setCollections] = useState([]);
  const [manage, setManage] = useState(false);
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
  // Coach da computer e tablet: ricette in tabella, la ricetta scelta si apre accanto.
  const table = useDesk() !== "phone" && isCoach;

  useEffect(() => {
    if (actor.assisting) { setHome(null); }
    else recipeHome(actor).then(setHome).catch(() => setHome(null));
    loadRecipes().then(list => {
      setMine(list);
      // Ricetta suggerita dal coach come alternativa nel piano (Nave 19/12): ?ricetta=<id> la apre subito.
      const want = params.get("ricetta");
      const hit = want && list.find(r => r.id === want);
      if (hit) setOpen(hit);
    }).catch(() => setMine([]));
    loadCollections().then(setCollections).catch(() => setCollections([]));
  }, [actor.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const { nutrition: rules } = usePractice();
  // Le regole del coach sul ricettario di base (Nave 21/12): l'atleta non vede quelle tolte, il coach le vede segnate.
  const all = useMemo(() => [...mine, ...(isCoach ? RECIPES : RECIPES.filter(r => !hiddenReason(r, { target, rules })))], [mine, isCoach, target, rules]);
  const canAdd = home && (isCoach || rules.athleteRecipes);
  const pendingApproval = isCoach ? toApprove(mine) : [];
  const canEdit = r => Boolean(r?.row) && !actor.assisting && (r.row.author_id === actor.id || r.row.professional_id === actor.id);
  const replace = saved => { setMine(list => [saved, ...list.filter(x => x.id !== saved.id)]); setOpen(o => (o?.id === saved.id ? saved : o)); };
  const onSaved = saved => { replace(saved); setEditing(null); setOpen(saved); };
  const toggleShare = async r => { setError(""); try { replace(await shareRecipe(r.id, !r.row.shared)); } catch (e) { setError(e.message); } };
  const togglePropose = async r => { setError(""); try { replace(await proposeRecipe(r.id, !r.row.proposed)); } catch (e) { setError(e.message); } };
  const remove = async r => {
    setError("");
    try { await deleteRecipe(r.id); setMine(list => list.filter(x => x.id !== r.id)); setOpen(null); } catch (e) { setError(e.message); }
  };

  const autoMeal = mealKind(meal?.name);
  const mealValue = mealF === "auto" ? (approveF ? "" : autoMeal || "") : mealF; // "Da approvare" mostra tutte le proposte
  const sources = useMemo(() => sourceOptions(all, actor.id, isCoach), [all, actor.id, isCoach]);
  const list = useMemo(() => {
    const found = filterRecipes(searchRecipes(q, all), { meal: mealValue, cat: catF, source: sourceF, collection: collectionF, approve: approveF }, actor.id)
      .map(recipe => ({ recipe, fit: fitRecipe(recipe, target), avoided: avoidedIn(recipe, k.avoid) }))
      .map(x => ({ ...x, hidden: isCoach ? hiddenReason(x.recipe, { target, fit: x.fit, rules }) : null }));
    // Prima le ricette che centrano il pasto, poi le altre; quelle con alimenti da evitare in fondo.
    return found.sort((a, b) => (a.avoided.length > 0) - (b.avoided.length > 0) || a.fit.score - b.fit.score);
  }, [q, mealValue, catF, sourceF, collectionF, approveF, target, k.avoid, all, actor.id, isCoach, rules]);
  const filtersOn = [mealF !== "auto" && mealF, catF, sourceF, collectionF, approveF].filter(Boolean).length;
  const collectionName = id => collections.find(c => c.id === id)?.name || "";

  const head = (
    <Band back={isCoach ? undefined : { to: "/alimentazione", label: "Il tuo piano" }} eyebrow={isCoach ? "Alimentazione" : "Il tuo assistente"} title="Ricette"
      actions={canAdd && (table ? <button type="button" className="btn primary" onClick={() => setEditing("new")}><Plus strokeWidth={2} aria-hidden="true" />Nuova ricetta</button> : <button type="button" className="icon-btn on-band" aria-label="Nuova ricetta" onClick={() => setEditing("new")}><Plus size={22} strokeWidth={2} /></button>)} />
  );
  const closeOpen = () => { setOpen(null); setConfirmDelete(false); };
  const pick = recipe => { setOpen(recipe); setConfirmDelete(false); setError(""); };
  const detail = open && (
    <RecipeDetail key={`${open.key}-${meal?.name}-${open.row?.updated_at || ""}`} recipe={open} target={target} mealName={meal?.name} avoid={k.avoid}
      collectionName={collectionName(open.collectionId)}
      badges={recipeBadges(open, actor.id, isCoach)}
      actions={canEdit(open) && (
        <div className="book-actions">
          {error && <p className="error" role="alert">{error}</p>}
          {isCoach && open.row.professional_id === actor.id && (open.row.proposed && !open.row.shared ? (
            <button type="button" className="btn" onClick={() => toggleShare(open)}>
              <Check size={16} strokeWidth={2} aria-hidden="true" />Approva: nel ricettario dello studio</button>
          ) : (
            <button type="button" className="btn secondary" onClick={() => toggleShare(open)}>
              <Share2 size={16} strokeWidth={2} aria-hidden="true" />{open.row.shared ? "Non mostrarla più agli atleti" : "Condividi con gli atleti"}</button>
          ))}
          {!isCoach && open.row.author_id === actor.id && !open.row.shared && (
            <button type="button" className="btn secondary" onClick={() => togglePropose(open)}>
              <Send size={16} strokeWidth={2} aria-hidden="true" />{open.row.proposed ? "Ritira la proposta" : "Proponi al coach per lo studio"}</button>
          )}
          <button type="button" className="btn secondary" onClick={() => setEditing(open)}><Pencil size={16} strokeWidth={2} aria-hidden="true" />Modifica</button>
          {confirmDelete
            ? <button type="button" className="btn danger" onClick={() => { setConfirmDelete(false); remove(open); }}><Trash2 size={16} strokeWidth={2} aria-hidden="true" />Elimina davvero</button>
            : <button type="button" className="btn link danger" onClick={() => setConfirmDelete(true)}>Elimina la ricetta</button>}
        </div>
      )} />
  );
  const columns = [
    { key: "title", label: "Ricetta", width: "45%", sort: x => x.recipe.title, render: ({ recipe, hidden }) => (
      <span className="recipe-cell"><strong className="dt-strong">{recipe.title}</strong>{recipe.row && <Badges list={recipeBadges(recipe, actor.id, isCoach)} />}{hidden && <span className="badge soft">Nascosta: {hidden}</span>}</span>) },
    { key: "cat", label: "Tipo", sort: x => catLabel(x.recipe.cat), render: x => catLabel(x.recipe.cat) },
    { key: "minutes", label: "Tempo", align: "right", sort: x => x.recipe.minutes, render: x => (x.recipe.minutes ? `${x.recipe.minutes} min` : "—") },
    ...[["kcal", "Kcal"], ["protein_g", "Proteine"], ["carbs_g", "Carbo"], ["fat_g", "Grassi"]].map(([key, label]) => (
      { key, label, align: "right", first: "desc", sort: x => x.fit.total[key], render: x => `${r0(x.fit.total[key])}${key === "kcal" ? "" : " g"}` })),
  ];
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
          <div className="chips book-cats" role="radiogroup" aria-label="Pasto" ref={el => {
            // Il pasto scelto è sempre in vista, anche quando sta in fondo alla fila.
            const on = el?.querySelector(".chip.on");
            if (on) el.scrollLeft = Math.max(0, on.offsetLeft - el.offsetLeft - (el.clientWidth - on.offsetWidth) / 2);
          }}>
            {meals.map(m => (
              <button key={m.key || m.name} type="button" role="radio" className={`chip${m === meal ? " on" : ""}`} aria-checked={m === meal}
                onClick={() => { setMealName(m.name); setMealF("auto"); }}>{m.name}</button>
            ))}
            <button type="button" role="radio" className={`chip${!meal ? " on" : ""}`} aria-checked={!meal} onClick={() => { setMealName(""); setMealF("auto"); }}>Porzione base</button>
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

      <SplitView className="book-split" open={table && Boolean(open) && !editing} onClose={closeOpen} title={open?.title || ""} detail={table && detail} width={420}>
      <div className="book-tools">
      <label className="book-search">
        <Search size={18} strokeWidth={2} aria-hidden="true" />
        <input className="input ios-search-input" type="search" placeholder="Cerca: pollo, friggitrice…" aria-label="Cerca una ricetta"
          value={q} onChange={e => setQ(e.target.value)} />
      </label>
      <div className="ex-toolbar book-filters">
        <FilterMenu label="Pasto" icon={Utensils} anyLabel="Tutti i pasti" value={mealF === "auto" ? (autoMeal ? "auto" : "") : mealF}
          onChange={v => setMealF(v || "")}
          options={[...(autoMeal ? [{ value: "auto", label: `Per ${meal.name.toLowerCase()}` }, "-"] : []), ...MEALS.map(([value, label]) => ({ value, label, count: all.filter(r => recipeMeals(r).includes(value)).length }))]} />
        <FilterMenu label="Tipo" icon={UtensilsCrossed} anyLabel="Tutti i piatti" value={catF} onChange={setCatF}
          options={CATEGORIES.map(([value, label]) => ({ value, label, count: all.filter(r => r.cat === value).length }))} />
        <FilterMenu label="Da chi" icon={User} anyLabel="Tutte le ricette" value={sourceF} onChange={setSourceF} options={sources} />
        {(collections.length > 0 || isCoach) && (
          <FilterMenu label="Raccolta" icon={BookMarked} anyLabel="Tutte le raccolte" value={collectionF}
            onChange={v => (v === "@gestisci" ? setManage(true) : setCollectionF(v))}
            options={[...collections.map(c => ({ value: c.id, label: c.name, count: all.filter(r => r.collectionId === c.id).length })),
              ...(isCoach && !actor.assisting ? [...(collections.length ? ["-"] : []), { value: "@gestisci", label: collections.length ? "Gestisci le raccolte" : "Crea una raccolta" }] : [])]} />
        )}
        {pendingApproval.length > 0 && (
          <button type="button" className={`fm-btn${approveF ? " on" : ""}`} aria-pressed={approveF} onClick={() => setApproveF(v => !v)}>
            <Inbox size={16} strokeWidth={1.75} aria-hidden="true" /><span>Da approvare <span className="num">{pendingApproval.length}</span></span>
          </button>
        )}
      </div>
      </div>
      {filtersOn > 0 && (
        <p className="muted ex-count" role="status">{list.length} ricette
          <button type="button" className="btn link" onClick={() => { setMealF("auto"); setCatF(""); setSourceF(""); setCollectionF(""); setApproveF(false); }}>Togli i filtri</button>
        </p>
      )}

      {target && list.some(x => x.fit.level === "ok" && !x.avoided.length) && (
        <div className="book-legend muted"><span className="badge ok book-fit" aria-hidden="true"><Check size={14} strokeWidth={3} /></span>Dosi già giuste per {meal ? meal.name.toLowerCase() : "il tuo pasto"}</div>
      )}
      {list.length === 0 && <p className="muted">Nessuna ricetta trovata: prova un'altra parola.</p>}
      {table && list.length > 0 && <DataTable label="Ricette" columns={columns} rows={list} rowKey={x => x.recipe.key} activeKey={open?.key} onOpen={x => pick(x.recipe)} />}
      {!table && <div className="ios-group book-list">
        {list.map(({ recipe, fit, avoided, hidden }) => (
          <button key={recipe.key} type="button" className={`ios-row book-row${avoided.length ? " book-off" : ""}`} onClick={() => setOpen(recipe)}>
            <span className="meal-food">
              <strong>{recipe.title}</strong>
              {recipe.row && <Badges list={recipeBadges(recipe, actor.id, isCoach)} />}
              <small>{recipe.minutes ? <><Clock size={12} strokeWidth={2} aria-hidden="true" /> {recipe.minutes} min · </> : null}{catLabel(recipe.cat)}
                {" · "}<span className="num">{r0(fit.total.kcal)}&nbsp;kcal · P&nbsp;{r0(fit.total.protein_g)}</span></small>
            </span>
            {hidden ? <span className="badge soft">Nascosta: {hidden}</span>
              : avoided.length ? <span className="badge soft">Da evitare</span>
              : target && (fit.level === "ok"
                ? <span className="badge ok book-fit" title={fitNote(fit)}><Check size={14} strokeWidth={3} aria-hidden="true" /><span className="sr-only">{fitNote(fit)}</span></span>
                : <span className="badge soft">{fitNote(fit)}</span>)}
            <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />
          </button>
        ))}
      </div>}
      </SplitView>
      {canAdd && !table && (
        <button type="button" className="btn secondary" onClick={() => setEditing("new")}><Plus size={16} strokeWidth={2} aria-hidden="true" />Aggiungi una ricetta, anche da un link</button>
      )}
      <p className="muted hint" style={{ margin: 0 }}>
        {isCoach
          ? "Le ricette che aggiungi le vedono i tuoi atleti. Quelle dei tuoi atleti restano tra te e loro finché non le approvi: allora entrano nel ricettario dello studio con il loro nome sopra."
          : "Le dosi si adattano al pasto che scegli: se il coach ti ha dato un pasto preciso, quello resta il riferimento. Una tua ricetta puoi proporla al coach: se la approva la trovano anche gli altri atleti dello studio."}
      </p>

      {!table && <Sheet open={Boolean(open) && !editing} onClose={closeOpen} title={open?.title || ""}>{detail}</Sheet>}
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
        {editing && home && <RecipeEditor key={editing === "new" ? "new" : editing.id} home={home} initial={editing === "new" ? null : editing} onSaved={onSaved}
          importText={editing === "new" ? importText : ""} collections={collections} />}
      </Sheet>
      <CollectionsSheet open={manage} onClose={() => setManage(false)} collections={collections} onChange={setCollections}
        countOf={id => mine.filter(r => r.collectionId === id).length} />
    </section>
  );
}

// Raccolte del coach (Nave 12/12): categorie di ricette che suggerisce lui, lette dai suoi atleti.
function CollectionsSheet({ open, onClose, collections, onChange, countOf }) {
  const [name, setName] = useState("");
  const [editing, setEditing] = useState(null); // { id, name }
  const [error, setError] = useState("");
  const add = async event => {
    event.preventDefault();
    if (name.trim().length < 2) return;
    setError("");
    try { const c = await saveCollection(null, name); onChange([...collections, c]); setName(""); }
    catch (e) { setError(/duplicate|unique/i.test(e.message || "") ? "Hai già una raccolta con questo nome." : "Non riesco a salvarla. Riprova."); }
  };
  const rename = async () => {
    setError("");
    try { const c = await saveCollection(editing.id, editing.name); onChange(collections.map(x => (x.id === c.id ? c : x))); setEditing(null); }
    catch { setError("Non riesco a salvarla. Riprova."); }
  };
  const remove = async id => {
    setError("");
    try { await deleteCollection(id); onChange(collections.filter(x => x.id !== id)); setEditing(null); } catch { setError("Non riesco a eliminarla. Riprova."); }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Raccolte di ricette">
      <div className="stack">
        <p className="muted hint" style={{ margin: 0 }}>Le tue categorie, che i tuoi atleti vedono nel filtro Raccolta: per esempio «Pre-gara», «Svuota frigo», «Pasti da ufficio». Ogni ricetta ne ha una, la scegli quando la scrivi o la modifichi.</p>
        {error && <p className="error" role="alert">{error}</p>}
        {collections.length > 0 && (
          <ul className="ios-group">
            {collections.map(c => (
              <li key={c.id} className="ios-row">
                {editing?.id === c.id ? (
                  <>
                    <input className="ios-input" aria-label="Nome della raccolta" value={editing.name} maxLength={40} onChange={e => setEditing({ ...editing, name: e.target.value })} />
                    <button type="button" className="btn sm" onClick={rename}>Salva</button>
                    <button type="button" className="icon-btn" aria-label={`Elimina ${c.name}`} onClick={() => remove(c.id)}><Trash2 size={16} strokeWidth={2} /></button>
                  </>
                ) : (
                  <>
                    <span className="ios-label">{c.name}<small>{countOf(c.id)} ricette</small></span>
                    <button type="button" className="icon-btn" aria-label={`Modifica ${c.name}`} onClick={() => setEditing({ id: c.id, name: c.name })}><Pencil size={16} strokeWidth={2} /></button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        <form className="book-coll-add" onSubmit={add}>
          <input className="input" placeholder="Nuova raccolta" aria-label="Nuova raccolta" value={name} maxLength={40} onChange={e => setName(e.target.value)} />
          <button type="submit" className="btn" disabled={name.trim().length < 2}><Plus size={16} strokeWidth={2} aria-hidden="true" />Aggiungi</button>
        </form>
      </div>
    </Sheet>
  );
}
