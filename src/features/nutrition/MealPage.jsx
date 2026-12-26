import { Fragment, Suspense, lazy, useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeftRight, Calculator, CalendarCheck, Check, ChefHat, ChevronLeft, ChevronRight, Circle, CircleCheck, CircleSlash, Clock, Info, Minus, MessageSquare, Pencil, Plus, RotateCcw, SlidersHorizontal, Sparkles, UtensilsCrossed } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import useMinuteTick from "../../ui/useMinuteTick.js";
import { addedSwaps, aheadKey, COMPOSED, dropCompensation, isCompensation, settleCompensation, OTHER_DAY, composedMacros, composedOf, counterpart, effectiveMeal, mealsAt, mealTime, partKey, sameFood, skippedLabel, swapComponent, swapQty, toMinutes, partSwaps, timesChosen, timesForDay, weekStart, withParts } from "../../lib/dayPlan.js";
import TodayTimesSheet from "../athlete/TodayTimesSheet.jsx";
import { dayShortLabel, dayTypeFor, formatQty } from "../../lib/fiber/planDay.js";
import { todayIso } from "../../lib/format.js";
import { loadDayOverrides } from "../../lib/dayOverrides.js";
import { loadActivePlan, loadDietNotes } from "./nutritionApi.js";
import { makeAvoid } from "../../lib/kitchen/avoid.js";
import { suggestFor } from "../../lib/recipeBook/fit.js";
import { visibleRecipes } from "../../lib/recipeBook/limits.js";
import { usePractice } from "../../lib/practice.js";
import { RECIPES } from "../../lib/recipeBook/recipes.js";
import { loadRecipes } from "../kitchen/recipeApi.js";
import { fitNote } from "../../lib/recipeBook/fitNote.js";
// Resta nel CSS principale a questo punto della cascata anche se il ricettario si carica a richiesta.
import "../../styles/contenuti-1212.css";
import { deleteMealLog, loadDayTimes, loadMealLogs, saveDayTimes, saveMealLog, syncDaySummary } from "./mealLogApi.js";
import { equalKcalGrams, swapGrams, mealMacros, portion, stepGrams, swapKcalDelta, noSwap } from "../../lib/substitution.js";
import SubstitutePanel from "./SubstitutePanel.jsx";
import { MealComposer, RecalibrateCard, planSeed, useCompensation } from "./MealRecalc.jsx";
import PrepPortionHint from "../kitchen/PrepPortionHint.jsx";
import Band from "../../ui/Band.jsx";
import NoteText, { hasNote, noteLinks, noteText } from "../../ui/NoteText.jsx";
import Sheet from "../../ui/Sheet.jsx";
import Menu from "../../ui/Menu.jsx";
import Stepper from "../../ui/Stepper.jsx";
import { recipeIdeas, scaleMacros, scaleQty } from "../../lib/recipes.js";
import { mainOptions, ownComponents, shortFood, variantsOfOption } from "../../lib/fiber/tidyPlan.js";
import { freeTextGroup, fruitBase, groupTitle, textOf } from "../../lib/mealChecklist.js";
import ProducePicker from "./ProducePicker.jsx";
import useFruits from "./useFruits.js";
import OffPlanSheet from "./OffPlanSheet.jsx";
import { ESTIMATE_PREFIX, offPlanNote, withEstimateNote } from "../../lib/mealVariations.js";
import DayVariationSheet from "./DayVariationSheet.jsx";
import { CONFIDENCE_LABEL, SOURCE_LABEL, newExtraKey, offPlanOf } from "../../lib/offPlan.js";
import { isAlone } from "../../lib/soloState.js";
const RecipeDetail = lazy(() => import("../kitchen/RecipeBookPage.jsx").then(m => ({ default: m.RecipeDetail })));

const optionLabel = o => o.components.map(c => c.name).join(" + ");
const optionQty = o => o.components.map(formatQty).filter(Boolean).join(" + ");
const WEEKDAY = new Intl.DateTimeFormat("it-IT", { weekday: "long" });
const daysAgo = (iso, n) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
const signedKcal = v => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v)} kcal`;
// Le note del nutrizionista sugli alimenti sono spesso lunghe e con dentro un link: in riga teniamo
// solo quelle brevi e senza link, il resto si apre con la ⓘ (Nave, 7/12).
const optionNote = o => (o.notes || []).filter(Boolean).join(" ");
const inlineNote = note => (noteLinks(note).length || noteText(note).length > 72 ? "" : noteText(note));

// Un alimento scelto dall'atleta al posto di quello del piano: in choices[gruppo] = { custom: {...} }.
const customOf = v => (v && typeof v === "object" ? v.custom : null);
const customOption = sw => ({ key: sw.skipped ? "custom:skipped" : `custom:${sw.foodId}`, custom: sw, notes: [], components: [swapComponent(sw)] });
// Sostituibile se l'opzione è un solo alimento in grammi.
const swappable = o => o && !o.custom && o.components.length === 1 && swapGrams(o.components[0]) !== null && !noSwap(o.components[0].name);
// Opzione composta ("Tonno rosso 130g + Olive verdi 30g"): si cambia un alimento alla volta (Nave 10/12).
const partSwappable = c => swapGrams(c) !== null && !noSwap(c.name);
const swappableParts = o => (o && !o.custom && o.components.length > 1 ? o.components.map((c, i) => ({ c, i })).filter(({ c }) => partSwappable(c)) : []);
// Titolo del "gruppo" di un solo alimento, per dare al motore il ruolo giusto (le olive sono grassi, non pesce).
const partTitle = c => groupTitle({ options: [{ components: [c] }] });

// L'olio aggiunto a un alimento si può cambiare con un equivalente del nutrizionista (avocado, olive...).
function OilChoice({ list, current, disabled, onPick }) {
  const at = list.find(o => o.variantOf)?.variantPart || 0;
  return (
    <div className="oil-choice" role="group" aria-label="Al posto dell'olio">
      <small>Condimento, a scelta</small>
      <div>
        {list.map(o => {
          const c = o.components[at];
          return (
            <button key={o.key} type="button" className={`chip${o.key === current ? " on" : ""}`} aria-pressed={o.key === current} disabled={disabled}
              onClick={() => o.key !== current && onPick(o.key)}>{c.name.replace(/^olio\b.*/i, "Olio")} <span className="num">{formatQty(c)}</span></button>
          );
        })}
      </div>
    </div>
  );
}

// Un pasto del giorno. Si dà per fatto: l'atleta tocca solo se cambia qualcosa (alternativa, altro alimento,
// nota o pasto saltato) e ogni modifica si salva da sola.
const tomorrowIso = () => { const d = new Date(); d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
// Tiene solo i pasti decisi per oggi o dopo: quelli passati non servono più.
const dropOldAhead = (times, today) => Object.fromEntries(Object.entries(times || {}).filter(([k]) => !k.startsWith("ahead:") || k.slice(6, 16) >= today));

export default function MealPage() {
  const { mealKey } = useParams();
  const actor = useActor();
  const { nutrition: rules } = usePractice(); // regole del coach (sostituzioni e ricette)
  useMinuteTick(); // la spunta data dall'orario segue l'ora anche a pagina aperta
  const [params] = useSearchParams();
  const otherDay = params.get("giorno");
  const onlyLook = params.get("sola") === "1"; // Guarda domani: solo da consultare, anche se è lo stesso tipo di giorno
  // Indietro dal pasto porta sempre al piano (Nave 12/12: «deve rimanere sulla mia alimentazione»).
  const from = "/alimentazione";
  const backLabel = "Il tuo piano";
  const today = todayIso();
  const [data, setData] = useState(null);
  const [choices, setChoices] = useState({});
  const [open, setOpen] = useState(null);
  const [part, setPart] = useState(null); // alimento di un'opzione composta da cambiare, nel foglio "Cambia"
  const [note, setNote] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const [moving, setMoving] = useState(false);
  const [timesVersion, setTimesVersion] = useState(0);
  const [noteOf, setNoteOf] = useState(null); // nota del nutrizionista su un alimento, aperta dalla ⓘ
  const [draftNote, setDraftNote] = useState("");
  const [recipe, setRecipe] = useState(null);
  const [bookRecipe, setBookRecipe] = useState(null);
  const [avoid, setAvoid] = useState(undefined); // esclusioni dell'atleta per le ricette del ricettario
  const [diet, setDiet] = useState(undefined); // come avoid, ma resta undefined se la scheda non si è potuta leggere
  const [ownRecipes, setOwnRecipes] = useState([]); // ricette inserite a mano visibili all'atleta
  const [portions, setPortions] = useState(1);
  const [busy, setBusy] = useState(false);
  // Spunta di Fatto mentre si salva (Nave 21/12): il pulsante cambia subito e non si spegne durante il salvataggio.
  const [pendingDone, setPendingDone] = useState(null);
  const [composing, setComposing] = useState(false);
  const [offPlan, setOffPlan] = useState(null); // null | "replace" | "extra": foglio del pasto fuori piano (Nave 13/12)
  const [varying, setVarying] = useState(false); // Variazioni di oggi (Nave 24/12)
  const [savedExtra, setSavedExtra] = useState("");
  // Pasto di domani deciso in anticipo (Nave 19/12): si salva negli orari dell'atleta e domani si ritrova già pronto.
  const [ahead, setAhead] = useState(false);
  const [error, setError] = useState("");
  // Porzioni di frutta del nutrizionista, con i frutti aggiunti dal coach.
  const fruits = useFruits(actor.id, (data?.plan?.content.portionTables || []).find(t => /frutt/i.test(t.key) || /frutt/i.test(t.title || "")), actor.assisting);

  useEffect(() => {
    let active = true;
    loadDietNotes(actor.id).then(d => { if (active) { setAvoid(() => makeAvoid(d)); setDiet(() => makeAvoid(d)); } }).catch(() => active && setAvoid(null));
    loadRecipes().then(list => active && setOwnRecipes(list)).catch(() => {});
    return () => { active = false; };
  }, [actor.id]);

  useEffect(() => {
    let active = true;
    (async () => {
      // Ultime 4 settimane: la settimana serve per i limiti di frequenza, il resto per riproporre le sostituzioni.
      const [plan, logs, times, overrides] = await Promise.all([
        loadActivePlan(actor.id),
        loadMealLogs(actor.id, daysAgo(today, 28), today).catch(() => []),
        loadDayTimes(actor.id).catch(() => ({})),
        loadDayOverrides(actor.id).catch(() => []),
      ]);
      const todayType = plan ? dayTypeFor(plan.content, new Date(), overrides) : null;
      const dayType = (otherDay && plan?.content.dayTypes?.find(d => d.key === otherDay)) || todayType;
      const shown = dayType?.meals.find(m => m.key === mealKey) || null;
      const readOnly = dayType?.key !== todayType?.key || onlyLook;
      // Il pasto di oggi a cui si registra: lo stesso, o quello con lo stesso nome se si guarda l'altro giorno.
      const target = readOnly ? counterpart(todayType, shown) : shown;
      const todayLog = key => logs.find(l => l.day === today && l.kind === "meal" && l.item_key === key) || null;
      const log = !readOnly && target ? todayLog(target.key) : null;
      const meal = readOnly ? shown : effectiveMeal(plan?.content, shown, log?.choices);
      const mealLogs = logs.filter(l => l.kind === "meal" && l !== log);
      if (!active) return;
      setData({ plan, todayType, dayType: readOnly || !plan ? dayType : plan.content.dayTypes.find(d => d.meals.includes(meal)) || dayType,
        readOnly, meal, target, log, targetLog: readOnly && target ? todayLog(target.key) : null, times,
        dayLogs: logs.filter(l => l.day === today && l !== log), others: mealLogs.filter(l => l.day >= weekStart(today)), older: mealLogs });
      // Pasto deciso il giorno prima: se oggi non è ancora registrato, si propone già composto (da confermare con Fatto).
      const planned = !readOnly && target && !log ? times?.[aheadKey(today, target.key)] : null;
      setChoices(log?.choices || (planned ? { [COMPOSED]: planned } : {}));
      setNote(log?.note || "");
    })().catch(() => active && setData({ plan: null }));
    return () => { active = false; };
  }, [actor.id, mealKey, today, otherDay, onlyLook, timesVersion]);

  const frequency = useMemo(() => new Map((data?.plan?.content.frequencyRules || []).flatMap(r => r.appliesTo.map(k => [k, r.maxPerWeek]))), [data]);

  const comp = useCompensation(data?.meal || null, choices, { diet, allowExtras: rules.swaps === "free", active: Boolean(data) && !data.readOnly && !actor.assisting });

  if (!data) return <p className="muted">Caricamento…</p>;
  if (!data.meal) {
    return (
      <section className="stack" style={{ maxWidth: 560, margin: "0 auto" }}>
        <Link to={from} className="back"><ChevronLeft strokeWidth={1.5} aria-hidden="true" />{backLabel}</Link>
        <p className="muted">Questo pasto non è nel piano di oggi.</p>
      </section>
    );
  }
  const { meal, dayType, log, readOnly, target, todayType } = data;
  // Pranzo e cena scambiati dall'atleta: il nome segue l'orario (tidyPlan.js).
  const named = mealsAt(dayType?.meals, readOnly ? data.times : timesForDay(data.times, today));
  const mealName = named.find(m => m.key === meal.key)?.name || meal.name;
  const swappedIn = Boolean(choices[OTHER_DAY]) && meal !== target;
  const backToPlan = () => {
    const next = { ...data, meal: target, dayType: todayType };
    setData(next);
    persist({}, note, "done", next);
  };
  const chosen = g => {
    const sw = customOf(choices[g.key]);
    return sw ? customOption(sw) : withParts(g, g.options.find(o => o.key === choices[g.key]) || g.options[0], choices);
  };
  // L'opzione del piano da cui parte la sostituzione: quella scelta prima, o la prima.
  const planOption = g => g.options.find(o => o.key === (customOf(choices[g.key])?.optionKey || choices[g.key])) || g.options[0];
  // Sostituzioni usate di recente per questo gruppo (dal diario della settimana), da riproporre.
  const recent = g => {
    const seen = new Set();
    return data.older.map(l => customOf(l.choices?.[g.key])).filter(sw => sw && !sw.skipped && !sameFood(sw) && !isCompensation(sw) && !seen.has(sw.foodId) && seen.add(sw.foodId)).slice(0, 3);
  };
  const swaps = meal.groups.flatMap(g => [customOf(choices[g.key]), ...partSwaps(g, chosen(g), choices)]).filter(Boolean).concat(addedSwaps(choices));
  const composed = composedOf(choices);
  const off = offPlanOf(choices);
  const macros = composed ? composedMacros(composed) : mealMacros(meal.printed || {}, swaps);
  // Target del pasto nel piano, nelle chiavi del catalogo: serve a comporre un pasto nuovo.
  const mealTarget = meal.printed ? { carbs_g: Number(meal.printed.carbs) || 0, protein_g: Number(meal.printed.protein) || 0, fat_g: Number(meal.printed.fat) || 0, kcal: Number(meal.printed.kcal) || 0 } : null;
  const warning = option => {
    const limit = option.maxPerWeek || frequency.get(option.key);
    if (!limit) return null;
    const days = timesChosen(option.key, data.others);
    if (days.length < limit) return `Consigliato al massimo ${limit} ${limit === 1 ? "volta" : "volte"} a settimana.`;
    const when = days.map(d => WEEKDAY.format(new Date(`${d}T12:00:00`))).join(", ");
    return `Già scelto ${when}. Consigliato al massimo ${limit} ${limit === 1 ? "volta" : "volte"} a settimana.`;
  };

  // Salva subito ogni modifica. Senza modifiche né nota la riga del diario si toglie: vale il piano.
  // keep: la riga resta anche senza modifiche né nota = «fatto» confermato a mano (pulsante Fatto in alto).
  // Saltato e «non ancora fatto» (open) restano tali finché l'atleta non tocca Fatto.
  async function persist(nextChoices, nextNote = note, status = ["skipped", "open"].includes(log?.status) ? log.status : "done", base = data, keep = false) {
    // La stima scritta nella nota segue il pasto: corretta se cambiano i piatti, tolta se si torna al piano.
    if (nextNote.includes(ESTIMATE_PREFIX)) nextNote = withEstimateNote(nextNote, offPlanNote(composedOf(nextChoices), { mealName: base.target?.name || "" }));
    setChoices(nextChoices); setNote(nextNote);
    if (actor.assisting || base.readOnly || !base.target) return;
    setBusy(true); setError("");
    // Il riassunto «Variazioni di oggi» segue anche le modifiche fatte dal pasto; se non riesce, il pasto resta salvato.
    const sync = saved => syncDaySummary({ athleteId: actor.id, day: today, plan: base.plan, meals: base.todayType?.meals || [], times: base.times, logs: [...(base.dayLogs || []), ...(saved ? [saved] : [])] })
      .then(list => list.filter(l => l !== saved)).catch(() => base.dayLogs);
    try {
      const plain = !keep && status === "done" && !Object.keys(nextChoices).length && !nextNote.trim();
      if (plain) {
        if (base.log) await deleteMealLog(base.log);
        // Tornando al piano anche il piatto deciso il giorno prima se ne va, altrimenti ricomparirebbe.
        const key = aheadKey(today, base.target.key);
        if (base.times?.[key]) {
          const { [key]: _gone, ...times } = base.times;
          await saveDayTimes(actor.id, times);
          base = { ...base, times };
        }
        setData({ ...base, log: null, dayLogs: await sync(null) });
      } else {
        const m = effectiveMeal(base.plan.content, base.target, nextChoices);
        const pick = g => { const sw = customOf(nextChoices[g.key]); return sw ? customOption(sw) : withParts(g, g.options.find(o => o.key === nextChoices[g.key]) || g.options[0], nextChoices); };
        const comp = composedOf(nextChoices);
        const names = comp ? comp.items.map(i => `${i.name} ${i.grams} g`) : [...m.groups.map(g => textOf(nextChoices[g.key]) || optionLabel(pick(g))), ...addedSwaps(nextChoices).map(sw => `${sw.name} ${sw.grams} g`)];
        if (nextChoices[OTHER_DAY]) names.unshift(`Pasto del giorno ${nextChoices[OTHER_DAY]}`);
        const saved = await saveMealLog({ athleteId: actor.id, day: today, key: base.target.key, name: mealName, planId: base.plan.id,
          status, choices: nextChoices, choiceNames: names, note: nextNote });
        setData({ ...base, log: saved, dayLogs: await sync(saved) });
      }
    } catch { setError("Non sono riuscito a salvare. Controlla la connessione e riprova."); }
    setBusy(false);
  }
  const setChoice = (key, value) => {
    const next = { ...choices };
    // Cambiando alternativa del gruppo, le sostituzioni dei suoi singoli alimenti non valgono più.
    if (!key.includes("~")) for (const k of Object.keys(next)) if (k.startsWith(`${key}~`)) delete next[k];
    if (value === undefined) delete next[key]; else next[key] = value;
    return persist(settleCompensation(choices, next));
  };
  const resetChoices = () => persist(Object.fromEntries(Object.entries(choices).filter(([k]) => k === OTHER_DAY)));

  const p = macros;
  // Il pasto di oggi con l'orario di oggi (spostato o scambiato solo per oggi, Nave 10/12).
  const time = mealTime(meal, readOnly ? data.times : timesForDay(data.times, today));
  const skipped = log?.status === "skipped";
  // Fatto confermato: c'è la riga del diario con «fatto» (a mano, o perché hai scelto un'alternativa).
  const confirmed = log?.status === "done";
  // Spunta tolta: «non ancora fatto», non vale più l'orario (Nave 20/12).
  const notYet = log?.status === "open";
  const now = new Date();
  const timeReached = toMinutes(time) <= now.getHours() * 60 + now.getMinutes();
  // La spunta del pulsante Fatto: confermata a mano, o data per fatta dall'orario senza una riga del diario.
  const ticked = !skipped && (log ? confirmed : timeReached);
  // Un solo pulsante, sempre nello stesso posto: segna e toglie (Nave 20/12: prima spariva e si spostava).
  const shownTicked = pendingDone ?? ticked;
  const toggleDone = async () => {
    if (pendingDone !== null) return;
    setPendingDone(!ticked);
    try { await persist(choices, note, ticked ? "open" : "done", data, true); } finally { setPendingDone(null); }
  };
  const edited = Object.keys(choices).some(k => k !== OTHER_DAY);
  // Alternative già nel piano, frutta e verdura: specificano cosa hai mangiato, niente ricalcolo né avviso
  // (revisione 6/12). Solo un alimento fuori piano ricalcola i valori e lo segnala al coach.
  const outOfPlan = Object.values(choices).some(v => customOf(v)) || Boolean(composed);
  // Solo alimenti ridotti o tolti: è una variazione di oggi, non un alimento fuori piano (Nave 24/12).
  const onlyLess = !composed && swaps.length > 0 && swaps.every(sw => sw.skipped || sameFood(sw));
  const seen = isAlone() ? "" : ", il coach lo vede";
  const noteTitle = isAlone() ? "Nota del pasto" : "Nota per il coach";
  const status = skipped
    ? { icon: CircleSlash, tone: "warn", text: "Segnato come saltato.", action: ["Annulla", () => persist(choices, note, "done")] }
    : notYet
      ? { icon: Circle, tone: "warn", text: composed ? "In programma al posto del pasto del piano: tocca Fatto quando l'hai mangiato." : "Non ancora fatto: tocca Fatto quando l'hai mangiato.", action: edited ? ["Torna al piano", resetChoices] : null }
    : off
      ? { icon: UtensilsCrossed, tone: "edit", text: `Fuori piano${off.offPlan.aiUsed ? ", stimato con l'IA" : ""}: valori indicativi${seen}.`, action: ["Torna al piano", resetChoices] }
    : composed
      ? { icon: Calculator, tone: "edit", text: `Pasto composto da te sul target del piano${isAlone() ? "" : ": il coach lo vede"}.`, action: ["Torna al piano", resetChoices] }
    : outOfPlan || swappedIn
      ? { icon: Pencil, tone: "edit", text: onlyLess ? `Con le variazioni di oggi: valori ricalcolati${seen}.` : outOfPlan ? `Alimento fuori piano: valori ricalcolati${seen}.` : "Con le tue modifiche: valori ricalcolati.", action: edited ? ["Torna al piano", resetChoices] : null }
      : edited
      ? { icon: CircleCheck, tone: "ok", text: `Lo conto come fatto alle ${time}, con le scelte del piano.`, action: ["Torna alla prima riga", resetChoices] }
      : confirmed
      ? { icon: CircleCheck, tone: "ok", text: "Fatto: l'hai confermato tu.", action: null }
      : timeReached
      ? { icon: CircleCheck, tone: "ok", text: `Dato per fatto alle ${time}. Se non l'hai ancora mangiato, togli la spunta da Fatto.`, action: null }
      : { icon: Circle, tone: "ok", text: `Lo conto come fatto alle ${time}, oppure tocca Fatto se l'hai già mangiato. Spunta l\u2019alternativa che hai mangiato.`, action: null };
  const menuItems = actor.assisting || readOnly ? [] : [
    skipped ? { label: "L'ho fatto", icon: CircleCheck, onSelect: () => persist(choices, note, "done") }
      : { label: "Ho saltato questo pasto", icon: CircleSlash, onSelect: () => persist(choices, note, "skipped") },
    ...(composed ? [] : [{ label: "Variazioni di oggi", icon: SlidersHorizontal, onSelect: () => setVarying(true) }]),
    { label: off ? "Correggi il pasto fuori piano" : "Pasto fuori piano", icon: UtensilsCrossed, onSelect: () => setOffPlan("replace") },
    { label: "Aggiungi un pasto extra", icon: Plus, onSelect: () => setOffPlan("extra") },
    ...(mealTarget && !off && rules.swaps === "free" ? [{ label: composed ? "Modifica il pasto composto" : "Componi il pasto sul target", icon: Calculator, onSelect: () => setComposing(true) }] : []),
    { label: note ? "Modifica la nota" : noteTitle, icon: MessageSquare, onSelect: () => { setDraftNote(note); setNoteOpen(true); } },
    { label: "Cambia l'orario di oggi", icon: Clock, onSelect: () => setMoving(true) },
    ...(edited ? [{ label: "Torna al piano", icon: RotateCcw, onSelect: resetChoices }] : []),
  ];
  const components = composed ? composed.items.map(i => ({ name: i.name, qty: i.grams, unit: "g" })) : [...meal.groups.flatMap(g => chosen(g).components), ...addedSwaps(choices).map(swapComponent)];
  const ideas = recipeIdeas(components);
  // Dal ricettario: le ricette che si ricalibrano meglio sul target di questo pasto (Nave 7/12).
  const book = mealTarget && avoid !== undefined ? suggestFor({ target: mealTarget, mealName, avoid, limit: 3, recipes: visibleRecipes([...ownRecipes, ...RECIPES], { target: mealTarget, rules }) }) : [];
  const group = meal.groups.find(g => g.key === open);

  return (
    <section className="hf-page hf-flow meal-page">
      <Band back={{ to: from, label: backLabel }} eyebrow={`${data.plan?.content.dayTypes?.length > 1 ? `Giorno ${dayType.key} · ${dayShortLabel(dayType).toLowerCase()}` : dayShortLabel(dayType)} · ${time}`} title={mealName}
        actions={menuItems.length > 0 && <>
          {/* Conferma a un tocco (Nave 12/12): pasto anticipato o fatto con un'alternativa, senza aspettare l'orario. */}
          <button type="button" className="btn meal-done-btn" aria-pressed={shownTicked} aria-busy={pendingDone !== null || undefined} onClick={toggleDone}
            aria-label={shownTicked ? "Fatto: tocca per togliere la spunta" : "Segna come fatto"}>
            {shownTicked ? <Check size={18} strokeWidth={2.4} aria-hidden="true" /> : <Circle size={18} strokeWidth={2} aria-hidden="true" />}Fatto
          </button>
          <Menu items={menuItems} label="Altre azioni sul pasto" buttonClass="icon-btn on-band" />
        </>} />
      <div className="day-macros">
        {[["carbs", "carbo g"], ["protein", "prot g"], ["fat", "grassi g"], ["kcal", "kcal"]].map(([k, l]) => (
          <div key={k}><span className="num">{p[k] ?? "—"}</span><small>{l}</small></div>
        ))}
      </div>

      {!readOnly && (
        <div className={`meal-status ${status.tone}`} role="status">
          <status.icon size={18} strokeWidth={2} aria-hidden="true" />
          <span>{status.text}</span>
          {status.action && !actor.assisting && <button type="button" className="btn link" disabled={busy} onClick={status.action[1]}>{status.action[0]}</button>}
        </div>
      )}
      {error && <div className="notice error" role="alert">{error}</div>}
      {savedExtra && <div className="notice" role="status">{savedExtra} <Link to="/alimentazione">Vedi la giornata</Link></div>}
      {!readOnly && !actor.assisting && !off && !skipped && (
        <button type="button" className="hf-card offplan-entry" onClick={() => setOffPlan("replace")}>
          <Sparkles size={18} strokeWidth={1.75} aria-hidden="true" />
          <span className="meal-food"><strong>Hai mangiato altro?</strong><small className="muted">Pasto fuori piano: foto, descrizione o valori</small></span>
          <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />
        </button>
      )}
      {!readOnly && !actor.assisting && !composed && !skipped && (
        <button type="button" className="hf-card offplan-entry" onClick={() => setVarying(true)}>
          <SlidersHorizontal size={18} strokeWidth={1.75} aria-hidden="true" />
          <span className="meal-food"><strong>Hai ridotto o tolto qualcosa?</strong><small className="muted">Cambia le quantità solo per oggi</small></span>
          <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />
        </button>
      )}
      {readOnly && (
        <div className="notice" role="status">
          {onlyLook ? <>Pasto di domani (giorno {dayType.key}, {dayShortLabel(dayType).toLowerCase()}): solo da guardare. Se domani mangi altro, decidilo qui sotto.</> : <>
          Questo è il pasto del giorno {dayType.key} ({dayShortLabel(dayType).toLowerCase()}); oggi segui il giorno {todayType?.key}.
          {" "}Qui puoi solo consultarlo: se oggi segui un altro tipo di giorno, cambialo da Oggi › Cambia giornata.</>}
        </div>
      )}
      {onlyLook && !actor.assisting && (() => {
        const planned = data.times?.[aheadKey(tomorrowIso(), meal.key)];
        const kcal = planned ? Math.round(composedMacros(planned)?.kcal || 0) : 0;
        return planned ? (
          <div className="hf-card offplan-entry ahead-card">
            <CalendarCheck size={18} strokeWidth={1.75} aria-hidden="true" />
            <span className="meal-food"><strong>Domani: {planned.items.map(i => i.name).join(" + ")}</strong>
              <small className="muted">Circa {kcal} kcal. Domani lo trovi già pronto: confermalo con Fatto.</small></span>
            <button type="button" className="btn ghost sm" disabled={busy} onClick={() => setAhead(true)}>Cambia</button>
            <button type="button" className="btn ghost sm" disabled={busy} onClick={async () => {
              const next = { ...data.times }; delete next[aheadKey(tomorrowIso(), meal.key)];
              setBusy(true); try { await saveDayTimes(actor.id, next); setData({ ...data, times: next }); } catch { setError("Non sono riuscito a salvare."); } setBusy(false);
            }}>Togli</button>
          </div>
        ) : (
          <button type="button" className="hf-card offplan-entry" onClick={() => setAhead(true)}>
            <CalendarCheck size={18} strokeWidth={1.75} aria-hidden="true" />
            <span className="meal-food"><strong>Domani mangio altro</strong><small className="muted">Es. pinsa e fiocchi di latte: scrivilo, vedi la stima dei valori e domani è già pronto</small></span>
            <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />
          </button>
        );
      })()}
      {!readOnly && !log && composedOf(choices) && data.times?.[aheadKey(today, target?.key)] && (
        <p className="notice" role="status">L'hai deciso ieri: se l'hai mangiato tocca Fatto, altrimenti cambialo.</p>
      )}
      {swappedIn && (
        <div className="notice" role="status">
          Oggi fai il {mealName.toLowerCase()} del giorno {choices[OTHER_DAY]} al posto di quello del giorno {todayType?.key}.{" "}
          <button type="button" className="btn link" onClick={backToPlan} disabled={busy}>Torna al pasto di oggi</button>
        </div>
      )}
      {(meal.notes || []).filter(hasNote).map(n => <NoteText key={n} text={n} className="muted hint" />)}
      {meal.swapWith && !readOnly && (() => {
        const other = named.find(m => m.key === meal.swapWith);
        return other ? (
          <p className="muted hint" style={{ margin: 0 }}>
            Puoi scambiarlo con {/^cena$/i.test(other.name) ? "la cena" : /^pranzo$/i.test(other.name) ? "il pranzo" : `«${other.name}»`}. Se li fai sempre al contrario, inverti gli orari in <Link to="/orari">Orari della giornata</Link>.
          </p>
        ) : null;
      })()}
      {!readOnly && !composed && <PrepPortionHint athleteId={actor.id} day={today} mealKey={meal.key} />}

      {composed && (
        <section className="meal-check-group" aria-label={off ? "Pasto fuori piano" : "Pasto composto"}>
          <h3 className="ios-header">{off ? "Fuori piano" : "Il tuo pasto"}<span className="meal-check-hint">{off ? `Attendibilità ${CONFIDENCE_LABEL[off.offPlan.confidence] || "—"}` : "Grammature sul target del piano"}</span></h3>
          <div className="ios-group" role="list">
            {composed.items.map(i => (
              <div key={`${i.foodId}-${i.name}`} role="listitem" className="ios-row alt-row single">
                <span className="meal-food"><strong>{i.name}</strong>{off && <small className="muted">{SOURCE_LABEL[i.source] || i.source}</small>}</span>
                <span className="qty num">{i.total ? `${i.total.kcal} kcal` : `${i.grams} g`}</span>
              </div>
            ))}
            {off && !readOnly && !actor.assisting && (
              <button type="button" className="ios-row meal-other" onClick={() => setOffPlan("replace")}>
                <Pencil size={16} strokeWidth={1.75} aria-hidden="true" /><span>Correggi</span>
                <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />
              </button>
            )}
          </div>
          {/* Gli alimenti del piano non si elencano più (Nave 24/12): sembrava di mangiare il piatto e anche quelli. */}
          <p className="muted hint meal-replaced">Al posto di {meal.groups.map(g => (freeTextGroup(g) ? groupTitle(g) : optionLabel(planOption(g))).toLowerCase()).join(", ")}: non devi togliere altro.</p>
        </section>
      )}
      {!composed && <div className="meal-check">
        {meal.groups.map(g => {
          const current = chosen(g);
          const locked = readOnly || actor.assisting;
          const canSwap = !locked && (swappable(planOption(g)) || Boolean(current.custom) || swappableParts(planOption(g)).length > 0);
          // Frutta e verdura: si scrive cosa si è mangiato (una mela, i fagiolini).
          if (freeTextGroup(g)) {
            const fruit = !/verdur/i.test(optionLabel(g.options[0]));
            const sw = customOf(choices[g.key]);
            return (
              <section key={g.key} className="meal-check-group" aria-label={groupTitle(g)}>
                <h3 className="ios-header">{groupTitle(g)}<span className="qty num">{optionQty(g.options[0])}</span></h3>
                {sw ? (
                  <div className="ios-group">
                    <div className="ios-row alt-row single">
                      <span className="meal-food"><strong>{sw.skipped ? skippedLabel(sw) : sw.name}</strong><small>{sw.skipped ? "Tolto dal pasto di oggi" : sameFood(sw) ? `Nel piano ${swapQty(sw)}` : "Al posto della frutta, stessi carboidrati"}</small></span>
                      <span className="qty num">{sw.skipped ? "—" : `${sw.grams} g`}</span>
                    </div>
                    {!locked && (
                      <>
                        {fruit && <button type="button" className="ios-row meal-other" onClick={() => { setPart(null); setOpen(g.key); }}>
                          <ArrowLeftRight size={16} strokeWidth={1.75} aria-hidden="true" /><span>Un altro alimento</span>
                          <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />
                        </button>}
                        <button type="button" className="ios-row meal-other" onClick={() => setChoice(g.key, undefined)}>
                          <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" /><span>{fruit ? "Torna alla frutta" : "Rimetti la verdura"}</span>
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                  <ProducePicker kind={fruit ? "fruit" : "veg"} value={choices[g.key] && typeof choices[g.key] === "object" ? choices[g.key] : null}
                    fruits={fruits}
                    portions={g.options[0].components[0]?.unit === "porzione" ? Number(g.options[0].components[0].qty) || 1 : 1}
                    planned={g.options[0].components[0]?.unit === "g" ? Number(g.options[0].components[0].qty) || null : null}
                    disabled={locked} onSave={v => setChoice(g.key, v)} />
                )}
                {/* Anche la frutta si cambia per macronutrienti (Nave 11/12): un altro alimento con gli stessi carboidrati. */}
                {fruit && !sw && !locked && (
                  <div className="ios-group">
                    <button type="button" className="ios-row meal-other" onClick={() => { setPart(null); setOpen(g.key); }}>
                      <ArrowLeftRight size={16} strokeWidth={1.75} aria-hidden="true" /><span>Un altro alimento</span>
                      <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />
                    </button>
                  </div>
                )}
              </section>
            );
          }
          // Lista da spuntare come nelle Note di iPhone: si spunta quello che si è mangiato.
          // Le gemelle con l'equivalente dell'olio non fanno riga: si scelgono sotto l'alimento spuntato.
          const variants = current.custom ? [] : variantsOfOption(g, current);
          const main = mainOptions(g).map(o => (!current.custom && o.key === (current.variantOf || current.key) ? current : o));
          const list = current.custom ? [...main, current] : main;
          const single = list.length === 1;
          return (
            <section key={g.key} className="meal-check-group" aria-label={groupTitle(g)}>
              <h3 className="ios-header">{groupTitle(g)}{!single && <span className="meal-check-hint">Spunta quello che hai mangiato</span>}</h3>
              <div className="ios-group" role={single ? "list" : "radiogroup"} aria-label={groupTitle(g)}>
                {list.map(o => {
                  const selected = o.key === current.key;
                  const warn = !o.custom && !single ? warning(o) : null;
                  const note = o.custom ? "" : optionNote(o);
                  const short = inlineNote(note);
                  const long = o.components.length === 1 && shortFood(o.components[0].name).detail ? shortFood(o.components[0].name) : null;
                  const body = (
                    <>
                      {!single && <span className={`ios-tick${selected ? " on" : ""}`} aria-hidden="true">{selected && <Check size={14} strokeWidth={3} />}</span>}
                      <span className="meal-food">
                        <strong>{long ? long.name : optionLabel(o)}</strong>
                        {long && <small>{long.detail}</small>}
                        {o.custom ? <small>{o.custom.skipped ? `Tolto dal pasto: ${swapQty(o.custom)} nel piano` : sameFood(o.custom) ? `Nel piano ${swapQty(o.custom)}, cambiato solo oggi` : o.custom.by === "ricalibra" ? `Ricalibrato: nel piano ${o.custom.replaces.grams} g` : `Al posto di ${o.custom.replaces.name} ${o.custom.replaces.grams} g`}</small>
                          : o.parts?.length ? <small>{o.parts.map(sw => (sw.skipped ? `${skippedLabel(sw)} ${swapQty(sw)}` : sameFood(sw) || sw.by === "ricalibra" ? `${sw.name}: nel piano ${swapQty(sw)}` : `${sw.name} al posto di ${sw.replaces.name} ${sw.replaces.grams} g`)).join(" · ")}</small>
                          : short ? <small>{short}</small> : null}
                        {!selected && variantsOfOption(g, o).length > 0 && <small>Al posto dell'olio: {variantsOfOption(g, o).slice(1).flatMap(ownComponents).map(c => c.name.toLowerCase()).join(", ")}</small>}
                        {warn && selected && <small className="freq-warn">{warn}</small>}
                      </span>
                      <span className="qty num">{optionQty(o)}</span>
                    </>
                  );
                  // La nota per esteso (e il link al prodotto) si aprono da qui, senza occupare la riga.
                  // Ricetta consigliata dal coach come alternativa (Nave 19/12): si apre la ricetta.
                  const info = o.recipeId ? (
                    <Link to={`/cucina/ricette?ricetta=${o.recipeId}`} className="alt-info" aria-label={`Apri la ricetta ${optionLabel(o)}`}>
                      <ChefHat size={18} strokeWidth={1.75} aria-hidden="true" />
                    </Link>
                  ) : !short && hasNote(note) ? (
                    <button type="button" className="alt-info" aria-label={`Nota su ${optionLabel(o)}`} onClick={() => setNoteOf({ title: optionLabel(o), text: note })}>
                      <Info size={18} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  ) : null;
                  const row = single || locked
                    ? <div role={single ? "listitem" : "radio"} aria-checked={single ? undefined : selected} className={`ios-row alt-row${single ? " single" : ""}`}>{body}</div>
                    : <button type="button" role="radio" aria-checked={selected} className="ios-row alt-row"
                      onClick={() => selected || setChoice(g.key, o.key === g.options[0].key && !o.custom ? undefined : o.custom ? { custom: o.custom } : o.key)}>{body}</button>;
                  return (
                    <Fragment key={o.key}>
                      <div role="none" className={`alt-wrap${info ? " has-info" : ""}`}>{row}{info}</div>
                      {selected && variants.length > 0 && <OilChoice list={variants} current={current.key} disabled={locked || busy}
                        onPick={key => setChoice(g.key, key === g.options[0].key ? undefined : key)} />}
                    </Fragment>
                  );
                })}
                {canSwap && (
                  <button type="button" className="ios-row meal-other" onClick={() => { setPart(null); setOpen(g.key); }}>
                    <ArrowLeftRight size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>{current.custom || current.parts?.length ? "Cambia la sostituzione" : "Un altro alimento"}</span>
                    <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />
                  </button>
                )}
              </div>
            </section>
          );
        })}
        {addedSwaps(choices).length > 0 && (
          <section className="meal-check-group" aria-label="In più">
            <h3 className="ios-header">In più</h3>
            <div className="ios-group" role="list">
              {addedSwaps(choices).map(sw => (
                <div key={sw.name} role="listitem" className="ios-row alt-row single"><span className="meal-food"><strong>{sw.name}</strong><small>Aggiunto per compensare</small></span><span className="qty num">{sw.grams} g</span></div>
              ))}
            </div>
          </section>
        )}
      </div>}

      {!composed && !readOnly && !actor.assisting && (
        <RecalibrateCard comp={comp} disabled={busy}
          onApply={entries => persist({ ...choices, ...Object.fromEntries(entries) })} onUndo={() => persist(dropCompensation(choices))} />
      )}

      {note && (
        <button type="button" className="hf-card meal-note" onClick={() => { setDraftNote(note); setNoteOpen(true); }} disabled={actor.assisting || readOnly}>
          <MessageSquare size={18} strokeWidth={1.75} aria-hidden="true" />
          <span><small>{noteTitle}</small>{note}</span>
        </button>
      )}

      {!off && (book.length > 0 || ideas.length > 0) && (
        <section className="hf-card recipes" aria-labelledby="ricette">
          <div className="hf-head">
            <span className="hf-head-icon" aria-hidden="true"><ChefHat size={16} strokeWidth={2} /></span>
            <h2 id="ricette">Ricette</h2>
            <Link to={`/cucina/ricette?pasto=${encodeURIComponent(mealName)}`} className="hf-head-link">Tutte</Link>
          </div>
          {/* Una sola fila (Nave 8/12): prima le ricette del ricettario ricalibrate sul pasto, poi le cotture
              semplici con gli alimenti e i grammi del piano. */}
          <div className="recipe-scroll">
            {book.map(({ recipe: r, fit }) => (
              <button key={r.key} type="button" className="recipe-tile" onClick={() => setBookRecipe(r)}>
                <strong>{r.title}</strong>
                <small>{fitNote(fit)}</small>
                <span className="recipe-time"><Clock size={13} strokeWidth={2} aria-hidden="true" />{r.minutes} min</span>
              </button>
            ))}
            {ideas.map(r => (
              <button key={r.key} type="button" className="recipe-tile plan-idea" onClick={() => { setRecipe(r); setPortions(1); }}>
                <strong>{r.title}</strong>
                <small>Con gli alimenti del pasto · {r.method}</small>
                <span className="recipe-time"><Clock size={13} strokeWidth={2} aria-hidden="true" />{r.minutes} min</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {!actor.assisting && !readOnly && !note && (
        <button type="button" className="btn secondary meal-note-btn" onClick={() => { setDraftNote(""); setNoteOpen(true); }}>
          <MessageSquare size={16} strokeWidth={1.75} aria-hidden="true" />Scrivi una nota al coach
        </button>
      )}

      <Sheet open={Boolean(group)} onClose={() => { setOpen(null); setPart(null); }} title={group ? `Cambia ${(part !== null ? planOption(group).components[part]?.name || "" : optionLabel(chosen(group))).toLowerCase()}` : ""}>
        {group && freeTextGroup(group) && (() => {
          const base = fruitBase(group, choices[group.key], fruits.table);
          const sw = customOf(choices[group.key]);
          return (
            <div className="stack food-sheet">
              {sw && (
                <div className="ios-group">
                  <div className="ios-row"><span className="meal-food"><strong>{sw.skipped ? skippedLabel(sw) : sw.name}</strong><small>{sw.skipped ? "Tolto dal pasto di oggi" : sameFood(sw) ? `Nel piano ${swapQty(sw)}` : "Al posto della frutta"}</small></span></div>
                  {!sw.skipped && <div className="ios-row"><AdjustSwap sw={sw} onChange={next => setChoice(group.key, { custom: next })} /></div>}
                </div>
              )}
              <SubstitutePanel inSheet mealName={mealName} groupTitle="Frutta" athleteId={actor.id} component={base} grams={base.qty} waysFor={(d, name) => comp.waysFor(group.key, d, name)}
                onClose={() => setOpen(null)}
                onPick={next => { setChoice(group.key, { custom: { ...next, optionKey: group.options[0].key } }); setOpen(null); }} />
            </div>
          );
        })()}
        {group && !freeTextGroup(group) && (() => {
          const current = chosen(group);
          const base = planOption(group);
          const parts = swappableParts(base);
          // Un solo alimento dell'opzione composta: le sue sostituzioni, il resto dell'opzione resta.
          if (part !== null && base.components[part]) {
            const c = base.components[part];
            const key = partKey(group.key, part);
            const sw = customOf(choices[key]);
            return (
              <div className="stack food-sheet">
                <button type="button" className="btn link" style={{ alignSelf: "flex-start" }} onClick={() => setPart(null)}>
                  <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />{optionLabel(base)}
                </button>
                {sw && (
                  <div className="ios-group">
                    <div className="ios-row"><span className="meal-food"><strong>{sw.skipped ? skippedLabel(sw) : sw.name}</strong><small>{sw.skipped ? "Tolto dal pasto" : sameFood(sw) || isCompensation(sw) ? "Nel piano" : `Al posto di ${c.name}`} {formatQty(c)}</small></span></div>
                    {!sw.skipped && <div className="ios-row"><AdjustSwap sw={sw} onChange={next => setChoice(key, { custom: next })} /></div>}
                    <button type="button" className="ios-row meal-other" onClick={() => { setChoice(key, undefined); setPart(null); }}>
                      <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" /><span>Torna a {c.name} {formatQty(c)}</span>
                    </button>
                  </div>
                )}
                <h3 className="ios-header"><ArrowLeftRight size={14} strokeWidth={2} aria-hidden="true" /> Al posto di {c.name.toLowerCase()}</h3>
                <SubstitutePanel inSheet mealName={mealName} groupTitle={partTitle(c)} athleteId={actor.id} component={c} grams={swapGrams(c)} waysFor={(d, name) => comp.waysFor(key, d, name)}
                  onClose={() => setPart(null)}
                  onPick={next => { setChoice(key, { custom: { ...next, optionKey: base.key, part } }); setPart(null); setOpen(null); }} />
              </div>
            );
          }
          const list = [...mainOptions(group).map(o => (!current.custom && o.key === (current.variantOf || current.key) ? current : o)), ...recent(group).filter(sw => sw.foodId !== current.custom?.foodId).map(customOption)];
          return (
            <div className="stack food-sheet">
              {current.custom && (
                <div className="ios-group">
                  <div className="ios-row"><span className="meal-food"><strong>{current.custom.skipped ? skippedLabel(current.custom) : current.custom.name}</strong><small>{current.custom.skipped ? "Tolto dal pasto" : sameFood(current.custom) || isCompensation(current.custom) ? `Nel piano ${swapQty(current.custom)}` : "Tua sostituzione"}</small></span></div>
                  {!current.custom.skipped && <div className="ios-row"><AdjustSwap sw={current.custom} onChange={sw => setChoice(group.key, { custom: sw })} /></div>}
                  <button type="button" className="ios-row meal-other" onClick={() => { setChoice(group.key, undefined); setOpen(null); }}>
                    <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" /><span>Torna a {optionLabel(planOption(group))}</span>
                  </button>
                </div>
              )}
              {list.length > 1 && <h3 className="ios-header">Dal piano e usati di recente</h3>}
              {list.length > 1 && (
                <div className="ios-group" role="radiogroup" aria-label="Alternative">
                  {list.map(o => {
                    const warn = o.custom ? null : warning(o);
                    const selected = o.key === current.key;
                    return (
                      <button key={o.key} type="button" role="radio" aria-checked={selected} className="ios-row alt-row"
                        onClick={() => { if (!selected) setChoice(group.key, o.key === group.options[0].key && !o.custom ? undefined : o.custom ? { custom: o.custom } : o.key); setOpen(null); }}>
                        <span className={`ios-tick${selected ? " on" : ""}`} aria-hidden="true">{selected && <Check size={14} strokeWidth={3} />}</span>
                        <span className="meal-food">
                          <strong>{optionLabel(o)}</strong>
                          {o.custom ? <small>Tua sostituzione recente</small> : o === group.options[0] ? <small>Prima scelta del piano</small> : null}
                          {warn && <small className="freq-warn">{warn}</small>}
                        </span>
                        <span className="qty num">{optionQty(o)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {parts.length > 0 && (
                <>
                  <h3 className="ios-header"><ArrowLeftRight size={14} strokeWidth={2} aria-hidden="true" /> Cambia solo un alimento</h3>
                  <div className="ios-group">
                    {parts.map(({ c, i }) => {
                      const sw = customOf(choices[partKey(group.key, i)]);
                      return (
                        <button key={i} type="button" className="ios-row alt-row part-row" onClick={() => setPart(i)}>
                          <span className="meal-food"><strong>{sw ? (sw.skipped ? skippedLabel(sw) : sw.name) : c.name}</strong>{sw ? <small>{sw.skipped ? "Tolto dal pasto" : sameFood(sw) || isCompensation(sw) ? "Nel piano" : `Al posto di ${c.name}`} {formatQty(c)}</small> : null}</span>
                          <span className="qty num">{sw ? (sw.skipped ? "—" : `${sw.grams} g`) : formatQty(c)}</span>
                          <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
              {swappable(planOption(group)) && (
                <>
                  <h3 className="ios-header"><ArrowLeftRight size={14} strokeWidth={2} aria-hidden="true" /> Un altro alimento</h3>
                  <SubstitutePanel inSheet mealName={mealName} groupTitle={groupTitle(group)} athleteId={actor.id} component={planOption(group).components[0]} grams={swapGrams(planOption(group).components[0])} waysFor={(d, name) => comp.waysFor(group.key, d, name)}
                    equals={group.options.filter(o => o !== planOption(group) && o.components.length === 1).map(o => o.components[0])}
                    onClose={() => setOpen(null)}
                    onPick={sw => { setChoice(group.key, { custom: { ...sw, optionKey: planOption(group).key } }); setOpen(null); }} />
                </>
              )}
            </div>
          );
        })()}
      </Sheet>

      <Sheet open={Boolean(bookRecipe)} onClose={() => setBookRecipe(null)} title={bookRecipe?.title || ""}>
        {bookRecipe && <Suspense fallback={<p className="muted">Caricamento…</p>}><RecipeDetail recipe={bookRecipe} target={mealTarget} mealName={mealName} avoid={avoid} /></Suspense>}
      </Sheet>

      <Sheet open={Boolean(recipe)} onClose={() => setRecipe(null)} title={recipe?.title || ""}>
        {recipe && (() => {
          const m = scaleMacros(p, portions);
          return (
            <div className="stack recipe-sheet">
              <p className="muted" style={{ margin: 0 }}>{recipe.method} · {recipe.minutes} min. Usa gli alimenti del pasto con le loro grammature: i valori restano quelli del piano.</p>
              <div className="ios-group">
                <div className="ios-row"><span className="ios-label">Porzioni</span><Stepper value={portions} onChange={setPortions} min={1} max={8} label="Porzioni" /></div>
              </div>
              <div className="day-macros">
                {[["carbs", "carbo g"], ["protein", "prot g"], ["fat", "grassi g"], ["kcal", "kcal"]].map(([k, l]) => (
                  <div key={k}><span className="num">{m?.[k] ?? "—"}</span><small>{l}</small></div>
                ))}
              </div>
              <h3 className="ios-header">Ingredienti{portions > 1 ? ` per ${portions} porzioni` : ""}</h3>
              <div className="ios-group">
                {recipe.ingredients.map((c, i) => (
                  <div key={`${c.name}-${i}`} className="ios-row"><span className="meal-food"><strong>{c.name}</strong></span>
                    <span className="qty num">{formatQty({ ...c, qty: scaleQty(c.qty, portions) })}</span></div>
                ))}
              </div>
              <h3 className="ios-header">Come si fa</h3>
              <ol className="recipe-steps">{recipe.steps.map(st => <li key={st}>{st}</li>)}</ol>
              <p className="muted hint" style={{ margin: 0 }}>Spezie, erbe, aceto e limone sono liberi. Olio e condimenti solo quelli del pasto.</p>
            </div>
          );
        })()}
      </Sheet>

      <Sheet open={composing && Boolean(mealTarget)} onClose={() => setComposing(false)} title={`Componi: ${mealName.toLowerCase()}`}>
        {composing && mealTarget && (
          <MealComposer target={mealTarget} initial={composed} busy={busy} seed={() => planSeed(meal.groups, chosen)}
            onSave={c => { persist({ ...Object.fromEntries(Object.entries(choices).filter(([k]) => k === OTHER_DAY)), [COMPOSED]: c }); setComposing(false); }} />
        )}
      </Sheet>

      {!readOnly && !actor.assisting && (
        <OffPlanSheet open={Boolean(offPlan)} onClose={() => setOffPlan(null)} mealName={mealName}
          subtitle={`${new Date().toLocaleDateString("it-IT", { weekday: "long" })} · ${mealName}`}
          planned={meal.printed ? { kcal: Number(meal.printed.kcal) || 0, carbs: Number(meal.printed.carbs) || 0, protein: Number(meal.printed.protein) || 0, fat: Number(meal.printed.fat) || 0 } : null}
          defaultMode={offPlan || "replace"} initial={offPlan === "replace" && off ? off : null}
          onConfirm={async ({ mode, composed: c }) => {
            if (mode === "replace") {
              await persist({ ...Object.fromEntries(Object.entries(choices).filter(([k]) => k === OTHER_DAY)), [COMPOSED]: c }, note, "done", data, true);
              setSavedExtra("");
            } else {
              await saveMealLog({ athleteId: actor.id, day: today, key: newExtraKey(meal.key), name: `Extra dopo ${mealName.toLowerCase()}`, planId: data.plan?.id || null,
                status: "done", choices: { [COMPOSED]: c }, choiceNames: c.items.map(i => `${i.name} ${i.grams} g`) });
              setSavedExtra("Pasto extra registrato: si aggiunge ai valori di oggi.");
            }
            setOffPlan(null);
          }} />
      )}

      {onlyLook && !actor.assisting && (
        <OffPlanSheet future open={ahead} onClose={() => setAhead(false)} mealName={mealName} allowReplace
          subtitle={`Domani · ${mealName}`}
          planned={meal.printed ? { kcal: Number(meal.printed.kcal) || 0, carbs: Number(meal.printed.carbs) || 0, protein: Number(meal.printed.protein) || 0, fat: Number(meal.printed.fat) || 0 } : null}
          defaultMode="replace" initial={data.times?.[aheadKey(tomorrowIso(), meal.key)] || null}
          onConfirm={async ({ composed: c }) => {
            const next = { ...dropOldAhead(data.times, today), [aheadKey(tomorrowIso(), meal.key)]: c };
            await saveDayTimes(actor.id, next);
            setData({ ...data, times: next });
            setAhead(false);
          }} />
      )}

      {!readOnly && !actor.assisting && data.plan && todayType && (
        <DayVariationSheet open={varying} onClose={() => setVarying(false)} athleteId={actor.id} plan={data.plan} meals={todayType.meals}
          logs={[...(data.dayLogs || []), ...(log ? [log] : [])]} times={data.times} fruitTable={fruits.table} focus={target?.key || null}
          onSaved={() => setTimesVersion(v => v + 1)} />
      )}

      <Sheet open={Boolean(noteOf)} onClose={() => setNoteOf(null)} title={noteOf?.title || ""}>
        {noteOf && (
          <div className="stack">
            <small className="muted">Indicazione di chi ti segue</small>
            <NoteText text={noteOf.text} />
          </div>
        )}
      </Sheet>

      {/* Pasto fatto a un altro orario (Nave 10/12: spuntini scambiati): sposta o scambia solo per oggi. */}
      {!readOnly && !actor.assisting && (
        <TodayTimesSheet open={moving} onClose={() => setMoving(false)} athleteId={actor.id} times={data.times || {}}
          meals={data.todayType?.meals || []} content={data.plan?.content || null} focus={meal} training={false}
          onChanged={() => setTimesVersion(v => v + 1)} />
      )}
      <Sheet open={noteOpen} onClose={() => setNoteOpen(false)} title={noteTitle}>
        <div className="stack">
          <p className="muted" style={{ margin: 0 }}>Scrivi cosa hai cambiato o mangiato al posto del pasto. {isAlone() ? "La ritrovi nel tuo diario." : "Il coach la vede nel tuo diario."}</p>
          <textarea className="input ios-area big" rows={5} maxLength={1000} value={draftNote} onChange={e => setDraftNote(e.target.value)}
            placeholder="Es. oggi ero fuori, a pranzo bistecca e patate al forno" aria-label={noteTitle} />
          <div className="actions">
            {note && <button type="button" className="btn secondary" onClick={() => { persist(choices, ""); setNoteOpen(false); }}>Togli la nota</button>}
            <button type="button" className="btn" style={{ flex: 1 }} disabled={busy} onClick={() => { persist(choices, draftNote); setNoteOpen(false); }}>Salva</button>
          </div>
        </div>
      </Sheet>
    </section>
  );
}

// Grammi del sostituto aggiustabili a mano, con le calorie rispetto al piano e "Pareggia le kcal".
function AdjustSwap({ sw, onChange }) {
  const delta = swapKcalDelta(sw);
  const planKcal = portion(sw.replaces.per100, sw.replaces.grams).kcal;
  const even = equalKcalGrams(sw.per100, planKcal);
  const set = grams => onChange({ ...sw, grams, by: grams === sw.grams || sameFood(sw) ? sw.by : sw.by === "ricalibra" ? "quantita" : "manual" });
  return (
    <div className="sub-adjust">
      <div className="stepper" role="group" aria-label={`Grammi di ${sw.name}`}>
        <button type="button" className="btn secondary" aria-label="Meno" onClick={() => set(stepGrams(sw.grams, -1))}><Minus size={18} strokeWidth={1.5} /></button>
        <span className="num" aria-live="polite">{sw.grams} g</span>
        <button type="button" className="btn secondary" aria-label="Più" onClick={() => set(stepGrams(sw.grams, 1))}><Plus size={18} strokeWidth={1.5} /></button>
      </div>
      <small className="muted">
        {delta === null ? "" : delta === 0 ? "Stesse calorie del piano." : `${signedKcal(delta)} rispetto a ${sw.replaces.name} ${sw.replaces.grams} g.`}
      </small>
      {even && even !== sw.grams && Math.abs(delta) >= 10 && (
        <button type="button" className="btn link" onClick={() => set(even)}>Pareggia le kcal: {even} g</button>
      )}
    </div>
  );
}
