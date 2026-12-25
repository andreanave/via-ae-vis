import { useEffect, useState } from "react";
import Band from "../../ui/Band.jsx";
import Ring from "../../ui/Ring.jsx";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import Menu from "../../ui/Menu.jsx";
import Sheet from "../../ui/Sheet.jsx";
import useMinuteTick from "../../ui/useMinuteTick.js";
import { Apple, BookOpen, Check, ChevronRight, Clock, CookingPot, Droplet, Drumstick, Eye, FileText, Info, Pill, ScanBarcode, Search, Table2, Wheat } from "lucide-react";
import { freeTextGroup, groupTitle, textOf } from "../../lib/mealChecklist.js";
import ChangeDaySheet from "../athlete/ChangeDaySheet.jsx";
import TodayTimesSheet from "../athlete/TodayTimesSheet.jsx";
import SeasonalPortions from "./SeasonalPortions.jsx";
import TomorrowSupplements from "./TomorrowSupplements.jsx";
import useFruits from "./useFruits.js";
import { tomorrowSupplements } from "../../lib/tomorrowSupplements.js";
import { useTrainingData } from "../training/useTrainingData.js";
import { addDays } from "../../lib/checkinMath.js";
import { useDayOverrides } from "../../lib/dayOverrides.js";
import { useActor } from "../../lib/assist.jsx";
import { addedSwaps, aheadChoices, buildDay, composedMacros, composedOf, dayOnlyTimes, eatenTotals, effectiveMeal, isWorkoutSupplement, mealsAt, mealTime, toMinutes, splitKey, splitTimes, suggestSplit, suppTimeKey, supplementsAuto, SUPP_MODE_KEY, timesForDay, sameFood, swapQty, swapsOf, withAhead, withParts } from "../../lib/dayPlan.js";
import SupplementModePicker from "../athlete/SupplementModePicker.jsx";
import SupplementShop from "./SupplementShop.jsx";
import PlanSearch from "./PlanSearch.jsx";
import { mainOptions, shortFood, splitNote } from "../../lib/fiber/tidyPlan.js";
import NoteText from "../../ui/NoteText.jsx";
import { dayShortLabel, dayTypeFor, formatQty, supplementsFor, withAlternation } from "../../lib/fiber/planDay.js";
import { todayIso } from "../../lib/format.js";
import { listPlans, pdfUrl } from "./nutritionApi.js";
import { supplementSchedule, syncSupplementPushes } from "../../lib/push.js";
import { supabase } from "../../lib/supabase.js";
import { inLabel, nearestMeal, readMealNowFirst, writeMealNowFirst } from "../../lib/nearestMeal.js";
import { deleteMealLog, loadDayTimes, loadMealLogs, saveDayTimes, saveMealLog, setSupplementTaken, syncDaySummary } from "./mealLogApi.js";
import ChangeNoteCard from "../athlete/ChangeNoteCard.jsx";
import OffPlanSheet from "./OffPlanSheet.jsx";
import ExtraMeals from "./ExtraMeals.jsx";
import DayVariationSheet from "./DayVariationSheet.jsx";
import { changeText, dayChanges, replacedMeal, signedKcal } from "../../lib/dayVariations.js";
import { newExtraKey } from "../../lib/offPlan.js";
import { offPlanNote, withEstimateNote } from "../../lib/mealVariations.js";
import PickerInput from "../../ui/PickerInput.jsx";
import { ownsModule } from "../../lib/soloState.js";

const MACROS = [["carbs", "carbo g"], ["protein", "prot g"], ["fat", "grassi g"], ["kcal", "kcal"]];
const optionLabel = o => o.components.map(c => c.name).join(" + ");
// Senza l'elenco fra parentesi ("Pesce bianco magro (cernia, merluzzo…)"): sta nella pagina del pasto.
const shownLabel = o => o.components.map(c => shortFood(c.name).name).join(" + ");
const optionQty = o => o.components.map(formatQty).filter(Boolean).join(" + ");

// Calorie e macro del giorno, compatte (prove iPhone 5/12 sera): una riga di kcal e tre colonne allineate
// con icona, fatte/obiettivo e barra. Fatte = pasti dati per fatti oggi, con sostituzioni.
const MACRO_COLS = [["carbs", "Carboidrati", Wheat], ["protein", "Proteine", Drumstick], ["fat", "Grassi", Droplet]];
const fmtKcal = v => Number(v).toLocaleString("it-IT", { useGrouping: "always" });

function DayMacros({ values, eaten }) {
  if (!values) return null;
  const goal = Number(values.kcal) || 0;
  const done = eaten ? Math.round(eaten.kcal) : null;
  return (
    <section className="hf-card kcal-compact" aria-label="Calorie e macro del giorno">
      <div className="kc-top">
        <span className="kc-main">
          <span className="kc-big num">{fmtKcal(done !== null ? done : goal)}<small>{done !== null ? ` di ${fmtKcal(goal)} kcal` : " kcal"}</small></span>
          {done !== null && goal > 0 && <span className="kc-left num">{done > goal ? `${fmtKcal(done - goal)} oltre il piano` : `Ne restano ${fmtKcal(goal - done)}`}</span>}
        </span>
        {done !== null && goal > 0 && <Ring value={done} total={goal} size={64} stroke={7}><b className="num">{Math.round((done / goal) * 100)}%</b></Ring>}
      </div>
      <div className="kc-cols">
        {MACRO_COLS.map(([k, l, Icon]) => {
          const g = Math.round(Number(values[k]) || 0), e = eaten ? Math.round(eaten[k]) : null;
          return (
            <div key={k} className={`kc-col ${k}`}>
              <span className="kc-label"><Icon size={14} strokeWidth={2} aria-hidden="true" />{l}</span>
              <span className="kc-val num">{e !== null ? <>{e}<small>/{g} g</small></> : <>{g}<small> g</small></>}</span>
              <span className="kc-bar" aria-hidden="true"><span style={{ width: `${g && e !== null ? Math.min(100, (e / g) * 100) : 0}%` }} /></span>
            </div>
          );
        })}
      </div>
      {eaten?.assumed > 0 && <small className="muted kc-note">{eaten.assumed === eaten.meals ? "Pasti" : `${eaten.assumed} ${eaten.assumed === 1 ? "pasto" : "pasti"} su ${eaten.meals}`} {eaten.assumed === 1 && eaten.meals > 1 ? "dato per fatto" : "dati per fatti"} dall'orario.</small>}
    </section>
  );
}

// Un pasto come scheda: orario, nome, alimenti con grammature in colonna, e si apre sulla pagina del pasto.
// compact: pasto già fatto, solo la riga del titolo. next: il prossimo, con le alternative già nel piano
// ("oppure") e la frutta o verdura scelta (revisione 6/12).
// ahead: il piatto deciso il giorno prima, finché il pasto non è registrato.
// content: serve quando oggi si fa il pasto dell'altro giorno, che ha altri alimenti.
function MealCard({ meal: planned, content, time, to, log, done, next, compact, badge, when, macros = null, ahead = null }) {
  const choices = log ? log.choices : ahead;
  const meal = effectiveMeal(content, planned, choices);
  // Un piatto al posto del pasto (Nave 24/12): si vede quello, non gli alimenti del piano che non si mangiano più.
  const composed = log?.status === "skipped" ? null : composedOf(choices);
  const replaced = composed && replacedMeal(planned, choices);
  const alts = composed ? 0 : meal.groups.reduce((n, g) => n + mainOptions(g).length - 1, 0);
  const p = macros || (composed ? composedMacros(composed) : meal.printed);
  // Alimenti tolti, ridotti o sostituiti: la scheda mostra quello che si mangia davvero (Nave 24/12).
  const swaps = composed ? [] : swapsOf(meal, log?.choices);
  const onlyLess = swaps.length > 0 && !log.note && swaps.every(sw => sw.skipped || sameFood(sw));
  const picked = g => log?.choices?.[g.key];
  return (
    <li>
      <Link to={to} state={{ from: "/alimentazione" }} className={`plan-meal${done ? " done" : ""}${next ? " next" : ""}${compact ? " compact" : ""}`}>
        <div className="plan-meal-head">
          <span className="time">{time}</span>
          <div className="plan-meal-title">
            <strong>{meal.name}</strong>
            {next && <span className="badge plan-next">{badge || "Prossimo"}</span>}
            {composed ? <span className="badge soft">{replaced.offPlan ? "Fuori piano" : "Il tuo pasto"}</span>
              : log && log.status !== "skipped" && (log.note || Object.values(log.choices || {}).some(v => v && typeof v === "object" && v.custom)) && <span className="badge soft">{onlyLess ? "Variato" : "Fuori piano"}</span>}
          </div>
          {done && <span className="plan-meal-tick" aria-label="Fatto"><Check size={14} strokeWidth={2} aria-hidden="true" /></span>}
          {log?.status === "skipped" && <span className="badge">Saltato</span>}
          <ChevronRight size={18} strokeWidth={1.5} className="plan-meal-go" aria-hidden="true" />
        </div>
        {/* Pasto già fatto: resta una riga sola, ma con quello che è cambiato rispetto al piano. */}
        {compact && (composed || swaps.length > 0) && <p className="plan-meal-done">{composed ? replaced.names.join(", ") : swaps.map(changeText).join(", ").replace(/^./u, x => x.toUpperCase())}</p>}
        <ul className="plan-meal-foods">
          {composed && composed.items.map((x, i) => <li key={i}><span>{x.name}</span><span className="qty">{x.grams ? `${x.grams} g` : ""}</span></li>)}
          {!composed && meal.groups.map(g => {
            const sw = picked(g)?.custom;
            if (sw) return <li key={g.key} className="varied"><span>{sw.name}<small>{sw.skipped ? "Tolto oggi" : `${sameFood(sw) || sw.by === "ricalibra" ? "Nel piano" : `Al posto di ${sw.replaces?.name}`} ${swapQty(sw)}`}</small></span><span className="qty">{sw.skipped ? "—" : `${sw.grams} g`}</span></li>;
            if (freeTextGroup(g)) {
              const text = textOf(picked(g));
              return <li key={g.key}><span>{groupTitle(g)} · {optionQty(g.options[0])}</span><span className="plan-produce">{text || (next ? "Scegli" : "")}</span></li>;
            }
            const option = g.options.find(o => o.key === picked(g)) || g.options[0];
            const chosen = withParts(g, option, log?.choices);
            const others = next ? mainOptions(g).filter(o => o.key !== (option.variantOf || option.key)) : [];
            return [
              <li key={g.key}><span>{shownLabel(chosen)}</span><span className="qty">{optionQty(chosen)}</span></li>,
              // Alternative già nel piano in una riga sola: la lista resta quella degli alimenti da mangiare (24/12).
              // Al massimo tre: con dieci alternative diventava un muro di testo. Le altre sono nella pagina del pasto.
              ...(others.length ? [<li key={`${g.key}-or`} className="plan-or">oppure {others.slice(0, others.length > 4 ? 3 : 4).map((o, i) => (
                <span key={o.key}>{i > 0 ? ", " : ""}{shownLabel(o).replace(/^\p{Lu}(?=\p{Ll})/u, c => c.toLowerCase())} <span className="num">{optionQty(o)}</span></span>))}{others.length > 4 && <span className="plan-or-more"> e altre {others.length - 3}</span>}</li>] : []),
            ];
          })}
          {!composed && addedSwaps(log?.choices).map(sw => <li key={`+${sw.name}`} className="varied"><span>{sw.name}<small>Aggiunto per compensare</small></span><span className="qty">{sw.grams} g</span></li>)}
        </ul>
        <div className="plan-meal-foot">
          {p && <span className="num">{p.kcal} kcal · C {p.carbs} · P {p.protein} · G {p.fat}</span>}
          {composed && <span>Al posto del pasto del piano{replaced.delta ? <span className="num"> · {signedKcal(replaced.delta.kcal)}</span> : null}</span>}
          {when && <span className="plan-when-left">{when}</span>}
          {!next && alts > 0 && <span>{alts} {alts === 1 ? "alternativa" : "alternative"}</span>}
        </div>
      </Link>
    </li>
  );
}

// Il piano alimentare visto dall'atleta: si apre sul giorno di oggi (A/B), con l'altro giorno a un tocco.
export default function AthletePlan() {
  const actor = useActor();
  useMinuteTick();
  const overrides = useDayOverrides(actor.id);
  const today = todayIso();
  const [data, setData] = useState(undefined);
  const [changing, setChanging] = useState(false);
  const [moving, setMoving] = useState(false);
  const training = useTrainingData(actor.id);
  const [panel, setPanel] = useState(null);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // Vista e giorno guardato stanno nell'indirizzo: tornando indietro da un pasto si ritrova la stessa vista (Nave 6/12).
  const view = params.get("vista") === "domani" ? "tomorrow" : "today"; // today | tomorrow (Guarda domani: solo da consultare)
  const dayKey = params.get("guarda") || null;
  const fruitTable = (data?.plan?.content.portionTables || []).find(t => /frutt/i.test(t.key) || /frutt/i.test(t.title || ""));
  const fruits = useFruits(actor.id, fruitTable, actor.assisting);
  const setParam = (k, v) => setParams(prev => { const n = new URLSearchParams(prev); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });
  const setView = v => setParam("vista", v === "tomorrow" ? "domani" : null);
  const setDayKey = k => setParam("guarda", k);
  const [busy, setBusy] = useState(null);
  const [version, setVersion] = useState(0);
  const [varying, setVarying] = useState(false);
  const [extraOpen, setExtraOpen] = useState(null); // {} nuovo pasto extra, { log } per correggerne uno
  // Pasto dell'ora in cima (Nave 10/12): si accende e si spegne, e il telefono se lo ricorda.
  const [nowFirst, setNowFirst] = useState(readMealNowFirst);
  const toggleNowFirst = on => { setNowFirst(on); writeMealNowFirst(on); };

  // La notifica degli integratori apre direttamente il pannello, dove si segnano come presi.
  useEffect(() => {
    if (params.get("integratori") && data?.plan) { setPanel("supps"); setParam("integratori", null); }
  }, [params, data?.plan]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let active = true;
    (async () => {
      let [plans, logs, times] = await Promise.all([
        listPlans(actor.id),
        loadMealLogs(actor.id, today).catch(() => []),
        loadDayTimes(actor.id).catch(() => null),
      ]);
      if (!active) return;
      const timesOk = times !== null;
      if (!timesOk) times = {};
      const plan = plans.find(p => p.status === "active") || null;
      setData({ plan, plans: plans.filter(p => p.source_path), logs, times });
      // Orari degli integratori per le notifiche push (anche da qui, oltre che dalla home); mai quando il coach assiste.
      const { data: { session } } = await supabase.auth.getSession();
      if (timesOk && session?.user?.id === actor.id) { try { syncSupplementPushes(actor.id, plan?.content ? supplementSchedule({ content: plan.content, times }) : []); } catch { /* */ } }
    })().catch(() => active && setData({ plan: null }));
    return () => { active = false; };
  }, [actor.id, today, version]);

  const tools = (
    <div className="plan-tools">
      <Link to="/catalogo?scan=1" className="btn secondary"><ScanBarcode strokeWidth={1.5} aria-hidden="true" />Leggi un codice a barre</Link>
      <Link to="/catalogo" className="btn ghost"><Search strokeWidth={1.5} aria-hidden="true" />Cerca un alimento</Link>
    </div>
  );
  const head = <Band eyebrow="Nutrizione" title="Il tuo piano" />;

  if (data === undefined) return <section className="hf-page plan-page">{head}<div className="hf-cards"><div className="hf-card"><p className="muted" style={{ margin: 0 }}>Caricamento…</p></div></div></section>;
  // In fondo al piano (Nave 8/12): spesa e meal prep in una voce (dentro le due sezioni, con il crudo e cotto
  // nel meal prep), le ricette e "Dove lo uso?" per un alimento cercato o scansionato.
  const kitchen = (
    <nav className="hf-quick plan-kitchen" aria-label="Cucina e ricette">
      {[["/cucina", CookingPot, "Spesa e meal prep", "Lista per reparto, cucina più giorni, crudo e cotto", " wide"],
        ["/cucina/ricette", BookOpen, "Ricette", "Ricette fit e cotture con i grammi del pasto", ""],
        ["/catalogo", ScanBarcode, "Alimenti", "Cerca o scansiona: ti dico dove usarlo", ""]].map(([to, Icon, title, detail, wide]) => (
        <Link key={to} to={to} className={`hf-q${wide}`}>
          <span className="hf-head-icon" aria-hidden="true"><Icon size={16} strokeWidth={2} /></span>
          <strong>{title}</strong><small>{detail}</small>
        </Link>
      ))}
    </nav>
  );
  // PDF originali del nutrizionista: il piano attivo e quelli precedenti (storico).
  const openPdf = async plan => { const url = await pdfUrl(plan.source_path); if (url) window.open(url, "_blank", "noopener"); };
  const pdfs = (data.plans || []).length > 0 && (
    <div className="plan-pdfs">
      <ul>
        {data.plans.map(p => (
          <li key={p.id}>
            <span>{p.title || "Piano"} · v{p.version}{p.valid_from ? <small className="muted"> · dal {new Date(`${p.valid_from}T12:00:00`).toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric" })}</small> : null}
              {p.status === "active" && <span className="badge">in uso</span>}</span>
            <button type="button" className="btn ghost sm" onClick={() => openPdf(p)}>Apri</button>
          </li>
        ))}
      </ul>
    </div>
  );
  if (!data.plan) return <section className="hf-page plan-page">{head}<div className="hf-cards"><div className="hf-card"><p style={{ margin: 0 }}>Non hai ancora un piano alimentare attivo.</p>{ownsModule("nutrition") && !actor.assisting && <Link to="/alimentazione/piano" className="btn block" style={{ marginTop: "0.75rem" }}>Carica la tua dieta</Link>}</div>{tools}</div></section>;

  const { content } = data.plan;
  const days = content.dayTypes || [];
  const todayType = dayTypeFor(content, new Date(), overrides);
  const plannedType = dayTypeFor(content, new Date());
  const todayRow = overrides.find(o => o.day === today);
  const tomorrow = addDays(today, 1);
  const tomorrowType = dayTypeFor(content, new Date(`${tomorrow}T12:00:00`), overrides);
  const day = view === "tomorrow" ? tomorrowType : days.find(d => d.key === dayKey) || todayType;
  const isToday = view === "today" && day?.key === todayType?.key;
  const vegTable = (content.portionTables || []).find(t => /verdur|ortagg/i.test(t.key) || /verdur|ortagg/i.test(t.title || ""));
  // Verdura che il piano prevede nel giorno guardato, per il pannello di stagione.
  const vegPlan = (day?.meals || []).flatMap(m => m.groups.filter(g => freeTextGroup(g) && groupTitle(g) === "Verdura")
    .map(g => ({ meal: m.name, qty: optionQty(g.options[0]) }))).filter(p => p.qty);
  const supplements = supplementsFor(content, new Date(), data.times);
  // Integratori di oggi con orario e stato (presi o no), per segnarli dal pannello.
  // Integratori di oggi con orario e stato (presi o no), per segnarli dal pannello. Una dose divisa ha più righe.
  const suppItems = buildDay({ content, times: data.times, logs: data.logs, overrides }).items.filter(i => i.kind === "supplement");
  const suppToday = Object.fromEntries(suppItems.map(i => [i.supplementKey, i]));
  // Orari di oggi: le fasce di sempre più quelli spostati solo per oggi (allenamento spostato, pasti scambiati).
  const todayTimes = timesForDay(data.times, today);
  const shownTimes = view === "tomorrow" ? timesForDay(data.times, tomorrow) : isToday ? todayTimes : data.times;
  const mealTimesToday = mealsAt(todayType?.meals, todayTimes).map(m => ({ name: m.name, time: mealTime(m, todayTimes) }));
  const setSplit = async (x, n) => {
    if (actor.assisting) return;
    const times = { ...data.times };
    if (n > 1) times[splitKey(x.name)] = suggestSplit(n, mealTimesToday, x, data.times?.training); else delete times[splitKey(x.name)];
    setData(d => ({ ...d, times }));
    try { await saveDayTimes(actor.id, times); } catch { setVersion(v => v + 1); }
  };
  const setSplitTime = async (x, i, value) => {
    const list = [...(data.times[splitKey(x.name)] || [])]; list[i] = value;
    const times = { ...data.times, [splitKey(x.name)]: list };
    setData(d => ({ ...d, times }));
    try { await saveDayTimes(actor.id, times); } catch { setVersion(v => v + 1); }
  };
  // Orario di un integratore preso tutto insieme: null torna a quello del piano (Nave 7/12).
  const setSuppTime = async (x, value) => {
    if (actor.assisting) return;
    const times = { ...data.times };
    if (value) times[suppTimeKey(x.name)] = value; else delete times[suppTimeKey(x.name)];
    setData(d => ({ ...d, times }));
    try { await saveDayTimes(actor.id, times); } catch { setVersion(v => v + 1); }
  };
  // Integratore a giorni alterni capitato nel giorno sbagliato (Nave 8/12): da oggi l'alternanza riparte da qui.
  const flipAlternate = async x => {
    if (actor.assisting) return;
    const times = withAlternation(data.times, x, today, !x.today);
    setData(d => ({ ...d, times }));
    try { await saveDayTimes(actor.id, times); } catch { setVersion(v => v + 1); }
  };
  // Spunta a mano o in automatico (Nave 7/12): l'avviso arriva in tutti e due i casi.
  const setSuppMode = async auto => {
    if (actor.assisting) return;
    const times = { ...data.times };
    if (auto) times[SUPP_MODE_KEY] = "auto"; else delete times[SUPP_MODE_KEY];
    setData(d => ({ ...d, times }));
    try { await saveDayTimes(actor.id, times); } catch { setVersion(v => v + 1); }
  };
  const takenCount = Object.values(suppToday).filter(i => i.done).length;
  const markSupp = async (item, done) => {
    if (actor.assisting) return;
    setBusy(item.id);
    try {
      await setSupplementTaken({ athleteId: actor.id, day: today, item, taken: done, logs: data.logs, planId: data.plan.id });
      setVersion(v => v + 1);
    } finally { setBusy(null); }
  };
  const logFor = key => data.logs.find(l => l.kind === "meal" && l.item_key === key && l.day === today);

  // I pasti si danno per fatti: passato l'orario contano, a meno che siano segnati saltati. Stesso calcolo della Home
  // (buildDay + eatenTotals): sostituzioni e pasto dell'altro giorno cambiano il totale, un saltato vale 0.
  const todayBuilt = isToday ? buildDay({ content, times: data.times, logs: data.logs.filter(l => l.day === today), overrides }) : null;
  const todayItems = todayBuilt?.items || [];
  const extras = todayBuilt?.extras || []; // pasti extra di oggi (Nave 13/12), sommati ai valori del giorno
  const mealItem = key => todayItems.find(i => i.kind === "meal" && i.meal?.key === key);
  const isDone = m => Boolean(mealItem(m.key)?.done);
  const eaten = isToday && day ? eatenTotals(todayItems, extras) : null;
  const nextMeal = isToday ? todayItems.find(i => i.kind === "meal" && !i.done && !i.skipped)?.meal?.key : null;
  const clock = new Date();
  const nowLabel = clock.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  const nearest = isToday ? nearestMeal(todayItems, clock.getHours() * 60 + clock.getMinutes()) : null;
  const featuredKey = nowFirst && nearest ? nearest.item.meal.key : null;
  // Il pasto extra può prendere il posto di un pasto di oggi (Nave 20/12): si propone l'ultimo già passato.
  const extraMeals = isToday && day ? mealsAt(day.meals, shownTimes).sort((a, b) => toMinutes(mealTime(a, shownTimes)) - toMinutes(mealTime(b, shownTimes)))
    .map(m => ({ key: m.key, name: m.name, time: mealTime(m, shownTimes),
      planned: m.printed ? { kcal: Number(m.printed.kcal) || 0, carbs: Number(m.printed.carbs) || 0, protein: Number(m.printed.protein) || 0, fat: Number(m.printed.fat) || 0 } : null })) : [];
  const nowMin = clock.getHours() * 60 + clock.getMinutes();
  const lastPast = [...extraMeals].reverse().find(m => toMinutes(m.time) <= nowMin) || extraMeals[0] || null;
  const mealLink = meal => `/alimentazione/pasto/${encodeURIComponent(meal.key)}${isToday ? "" : `?giorno=${encodeURIComponent(day.key)}${view === "tomorrow" ? "&sola=1" : ""}`}`;
  return (
    <section className="hf-page plan-page">
      <Band eyebrow={`${new Date().toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" })}`} title="Il tuo piano">
        <PlanSearch content={content} onSupplements={supplements.length ? () => setPanel("supps") : null}
          aside={<Menu label="Altro del piano" buttonClass="icon-btn on-band" items={[
          ...(supplements.length ? [{ label: "Integrazione", icon: Pill, onSelect: () => setPanel("supps") }] : []),
          ...(content.portionTables || []).map(t => ({ label: t.title, icon: Table2, onSelect: () => setPanel(t === fruitTable || t === vegTable ? "season" : `table:${t.key}`) })),
          ...((content.notes || []).length ? [{ label: "Note del nutrizionista", icon: Info, onSelect: () => setPanel("notes") }] : []),
          ...(pdfs ? [{ label: "PDF del piano e storico", icon: FileText, onSelect: () => setPanel("pdf") }] : []),
          ...(days.length > 1 ? ["-", ...days.map(d => ({ label: `Guarda il giorno ${d.key} · ${dayShortLabel(d).toLowerCase()}`, icon: Eye, onSelect: () => setParams(prev => { const n = new URLSearchParams(prev); n.delete("vista"); n.set("guarda", d.key); return n; }, { replace: true }) }))] : []),
          "-",
          { label: "Leggi un codice a barre", icon: ScanBarcode, onSelect: () => navigate("/catalogo?scan=1") },
          { label: "Cerca un alimento", icon: Search, onSelect: () => navigate("/catalogo") },
        ]} />} />
        <div className="seg plan-when" role="tablist" aria-label="Giorno">
          <button type="button" role="tab" className="seg-btn" aria-selected={view === "today" && isToday} onClick={() => setParams(prev => { const n = new URLSearchParams(prev); n.delete("vista"); n.delete("guarda"); return n; }, { replace: true })}>Oggi</button>
          <button type="button" role="tab" className="seg-btn" aria-selected={view === "tomorrow"} onClick={() => setView("tomorrow")}><Eye size={16} strokeWidth={1.75} aria-hidden="true" />Guarda domani</button>
        </div>
      </Band>
      <div className="hf-cards">
      <ChangeNoteCard athleteId={actor.id} area="nutrition" />
      {view === "tomorrow" && <p className="notice plan-other" role="status">Domani, {new Date(`${tomorrow}T12:00:00`).toLocaleDateString("it-IT", { weekday: "long", day: "numeric" })}: giorno {tomorrowType?.key} ({dayShortLabel(tomorrowType).toLowerCase()}). Solo da guardare: qui non si registra niente e oggi resta il giorno {todayType?.key}.</p>}
      {view === "today" && !isToday && <p className="notice plan-other">Stai guardando il giorno {day.key} ({dayShortLabel(day).toLowerCase()}), solo da consultare. Oggi segui il giorno {todayType.key}.</p>}
      {view === "today" && (
        <button type="button" className="hf-card plan-today-type" onClick={() => setChanging(true)} disabled={actor.assisting}>
          <span className="ios-label"><small>{todayRow ? (todayRow.source === "shift" ? "Oggi · settimana spostata" : "Oggi · scelto da te") : "Oggi · come da piano"}</small><strong>{dayShortLabel(todayType)}</strong></span>
          {!actor.assisting && <span className="btn secondary sm">Cambia giornata</span>}
        </button>
      )}
      {day && <DayMacros values={day.printed} eaten={eaten} />}
      {isToday && (
        <section className="meal-now" aria-label="Pasto dell'ora">
          <label className="meal-now-toggle">
            <input type="checkbox" role="switch" className="ios-switch" checked={nowFirst} onChange={e => toggleNowFirst(e.target.checked)} />
            <span>Pasto dell'ora per primo</span>
            <span className="num muted">ore {nowLabel}</span>
          </label>
          {featuredKey && (
            <ol className="plan-meals meal-now-card">
              <MealCard meal={nearest.item.meal} content={content} macros={nearest.item.macros} time={nearest.item.time} log={logFor(featuredKey)} ahead={aheadChoices(data.times, today, featuredKey)} done={false} next
                badge={nearest.when === "now" ? "Adesso" : "Prossimo"}
                when={nearest.when === "next" ? inLabel(nearest.in) : null} to={mealLink(nearest.item.meal)} />
            </ol>
          )}
          {nowFirst && !nearest && <p className="muted meal-now-empty">{nextMeal ? "Non ci sono altri pasti in arrivo. Ne resta uno da segnare qui sotto." : "Per oggi i pasti sono finiti."}</p>}
        </section>
      )}
      {view === "today" && isToday && (
        <nav className="hf-card plan-quick" aria-label="Porzioni e integrazione">
          <ul className="hf-rows">
            {(
              <li><button type="button" className="hf-row" onClick={() => setPanel("season")}>
                <span className="hf-head-icon" aria-hidden="true"><Apple size={16} strokeWidth={2} /></span>
                <span className="hf-row-text"><strong>Frutta e verdura di stagione</strong><small className="muted">{fruitTable ? "Porzioni del piano e calcolo del mix" : "Cosa scegliere in questo periodo"}</small></span>
                <ChevronRight size={18} strokeWidth={2} className="ios-chev" aria-hidden="true" />
              </button></li>
            )}
            {/* Pasti fatti a un altro orario o scambiati, allenamento spostato: solo per oggi (Nave 10/12). */}
            {!actor.assisting && (
              <li><button type="button" className="hf-row" onClick={() => setMoving(true)}>
                <span className="hf-head-icon" aria-hidden="true"><Clock size={16} strokeWidth={2} /></span>
                <span className="hf-row-text"><strong>Orari di oggi</strong><small className="muted">{Object.keys(dayOnlyTimes(data.times, today)).length ? "Cambiati solo per oggi" : "Sposta o scambia i pasti di oggi"}</small></span>
                <ChevronRight size={18} strokeWidth={2} className="ios-chev" aria-hidden="true" />
              </button></li>
            )}
            {supplements.length > 0 && (
              <li><button type="button" className="hf-row" onClick={() => setPanel("supps")}>
                <span className="hf-head-icon" aria-hidden="true"><Pill size={16} strokeWidth={2} /></span>
                <span className="hf-row-text"><strong>Integrazione</strong>
                  <small className="muted">{Object.keys(suppToday).length ? <>Presi <span className="num">{takenCount}</span> di <span className="num">{Object.keys(suppToday).length}</span>{(() => { const n = suppItems.find(i => !i.done && !i.workout); return n ? <> · prossimo {n.name} alle <span className="num">{n.time}</span></> : null; })()}</> : supplements.filter(x => x.today).map(x => x.name).join(", ")}</small></span>
                <ChevronRight size={18} strokeWidth={2} className="ios-chev" aria-hidden="true" />
              </button></li>
            )}
          </ul>
        </nav>
      )}
      {day && (
        <ol className="plan-meals" aria-label={`Pasti del giorno ${dayShortLabel(day).toLowerCase()}`}>
          {mealsAt(day.meals, shownTimes).filter(m => m.key !== featuredKey).sort((a, b) => toMinutes(mealTime(a, shownTimes)) - toMinutes(mealTime(b, shownTimes))).map(meal => (
            <MealCard key={meal.key} meal={meal} content={content} macros={mealItem(meal.key)?.macros} time={mealTime(meal, shownTimes)} log={isToday ? logFor(meal.key) : null} ahead={isToday || view === "tomorrow" ? aheadChoices(data.times, isToday ? today : tomorrow, meal.key) : null} done={isDone(meal)}
              next={!featuredKey && meal.key === nextMeal} badge={isToday && toMinutes(mealTime(meal, shownTimes)) <= nowMin ? "Da segnare" : null}
              compact={isToday && isDone(meal) && (featuredKey || meal.key !== nextMeal)}
              to={mealLink(meal)} />
          ))}
        </ol>
      )}
      {view === "tomorrow" && <TomorrowSupplements data={tomorrowSupplements({ content, times: data.times, overrides, today, tomorrow, todayType, tomorrowType })} />}
      {isToday && view === "today" && (extras.length > 0 || !actor.assisting) && (
        <ExtraMeals extras={extras} disabled={actor.assisting} changes={dayChanges(content, day.meals, withAhead(data.logs.filter(l => l.day === today), data.times, today, day.meals))} onVary={() => setVarying(true)} onAdd={() => setExtraOpen({})} onOpen={x => setExtraOpen(x)}
          onRemove={async x => { await deleteMealLog(x.log); setVersion(v => v + 1); }} />
      )}
      {kitchen}
      {!actor.assisting && (
        <OffPlanSheet open={Boolean(extraOpen)} onClose={() => setExtraOpen(null)} allowReplace={false} mealName="Pasto extra"
          subtitle={`${new Date().toLocaleDateString("it-IT", { weekday: "long" })} · Pasto extra`}
          initial={extraOpen?.log ? extraOpen.log.choices["@composto"] : null}
          meals={extraMeals} defaultMeal={lastPast?.key || null}
          onConfirm={async ({ mode, composed, mealKey }) => {
            const names = composed.items.map(i => (i.grams ? `${i.name} ${i.grams} g` : i.name));
            const meal = mode === "replace" ? extraMeals.find(m => m.key === mealKey) : null;
            if (meal) {
              // Al posto di un pasto del piano: lo stesso salvataggio di «Pasto fuori piano» dentro il pasto,
              // con la stima scritta come nota per il coach. L'extra da cui si partiva, se c'era, non serve più.
              const prev = logFor(meal.key);
              const c = { ...composed, offPlan: { ...composed.offPlan, from: "extra" } };
              const other = prev?.choices?.["@giorno"] ? { "@giorno": prev.choices["@giorno"] } : {};
              const saved = await saveMealLog({ athleteId: actor.id, day: today, key: meal.key, name: meal.name, planId: data.plan?.id || null, status: "done",
                choices: { ...other, "@composto": c }, choiceNames: names, note: withEstimateNote(prev?.note, offPlanNote(c, { mealName: meal.name })) });
              if (extraOpen?.log) await deleteMealLog(extraOpen.log);
              await syncDaySummary({ athleteId: actor.id, day: today, plan: data.plan, meals: todayType?.meals || [], times: data.times, logs: [...data.logs.filter(l => l.day === today && l !== prev), saved] }).catch(() => {});
            } else {
              const key = extraOpen?.log?.item_key || newExtraKey();
              await saveMealLog({ athleteId: actor.id, day: today, key, name: extraOpen?.log?.item_name || "Pasto extra", planId: data.plan?.id || null,
                status: "done", choices: { "@composto": composed }, choiceNames: names, note: withEstimateNote(extraOpen?.log?.note, offPlanNote(composed, { extra: true })) });
            }
            setExtraOpen(null); setVersion(v => v + 1);
          }} />
      )}
      <Sheet open={Boolean(panel)} onClose={() => setPanel(null)} title={panel === "season" ? "Frutta e verdura" : panel === "supps" ? "Integrazione" : panel === "pdf" ? "PDF del piano e storico" : panel === "notes" ? "Note del nutrizionista"
        : (content.portionTables || []).find(t => `table:${t.key}` === panel)?.title || ""}>
        {panel === "supps" && (
          <div className="stack supp-sheet">
            <SupplementModePicker times={data.times} disabled={actor.assisting} onChange={setSuppMode} />
            {supplements.map(x => {
              const rows = suppItems.filter(i => i.name === x.name);
              const split = splitTimes(data.times, x.name);
              const canSplit = !actor.assisting && x.today && !isWorkoutSupplement(x) && x.dose?.qty > 1;
              return (
                <section key={x.raw || x.name} className={`ios-group supp-block${x.today ? "" : " muted"}`} aria-label={x.name}>
                  <div className="ios-row supp-head">
                    <span className="ios-label"><strong>{x.name}{x.dose ? ` · ${formatQty(x.dose)}` : ""}{x.schedule === "alternate" && actor.assisting ? ` · ${x.today ? "oggi sì" : "oggi no"}` : ""}</strong>
                      <small>{[isWorkoutSupplement(x) ? (supplementsAuto(data.times) ? "Segnato preso quando inizi la seduta" : "Si spunta nella seduta") : x.moment, [x.product, x.brand].filter(Boolean).join(" – "), x.instructions, ...(x.alternatives || []).map(a => `oppure ${a.product}${a.dose ? ` ${formatQty(a.dose)}` : ""}`)].filter(Boolean).join(" · ")}</small></span>
                    <SupplementShop content={content} supplement={x} />
                  </div>
                  {/* A giorni alterni (Nave 13/12, grafica da sistemare): oggi sì/no come scelta a due, su una riga sua. */}
                  {x.schedule === "alternate" && !actor.assisting && (
                    <div className="ios-row supp-split-row supp-alt-row">
                      <span className="supp-split-label">A giorni alterni · oggi</span>
                      <div className="seg supp-split" role="radiogroup" aria-label={`${x.name}: oggi la prendi?`}>
                        {[true, false].map(on => (
                          <button key={String(on)} type="button" role="radio" className="seg-btn" aria-checked={x.today === on} aria-selected={x.today === on}
                            onClick={() => x.today !== on && flipAlternate(x)}>{on ? "Sì, la prendo" : "No, salto"}</button>
                        ))}
                      </div>
                    </div>
                  )}
                  {canSplit && (
                    <div className="ios-row supp-split-row">
                      <span className="supp-split-label">Quando lo prendi</span>
                      <div className="seg supp-split" role="radiogroup" aria-label={`${x.name}: in quante volte`}>
                        {[1, 2, 3, 4].filter(n => n <= x.dose.qty).map(n => (
                          <button key={n} type="button" role="radio" className="seg-btn" aria-checked={(split ? split.length : 1) === n}
                            aria-selected={(split ? split.length : 1) === n} onClick={() => setSplit(x, n)}>{n === 1 ? "Tutto insieme" : `In ${n}`}</button>
                        ))}
                      </div>
                    </div>
                  )}
                  {rows.map((r, i) => (
                    <div key={r.supplementKey} className="ios-row supp-row">
                      {split && !actor.assisting ? (
                        <PickerInput className="supp-time num" value={r.time} aria-label={`Orario ${i + 1} di ${split.length}`} onCommit={v => setSplitTime(x, i, v)} />
                      ) : !actor.assisting && !r.workout ? (
                        <PickerInput className="supp-time num" value={r.time} aria-label={`Orario di ${x.name}`} onCommit={v => setSuppTime(x, v)} />
                      ) : r.workout ? <span className="supp-time supp-seduta">Seduta</span> : <span className="supp-time num">{r.time}</span>}
                      <span className="ios-label">{r.dose || x.name}{r.part ? <small>{r.part} di {r.parts}</small> : null}</span>
                      {r.done ? (
                        <button type="button" className="supp-done" disabled={Boolean(busy) || actor.assisting} onClick={() => markSupp(r, false)}
                          aria-label={`${x.name} preso: tocca per annullare`}><Check size={14} strokeWidth={3} aria-hidden="true" /></button>
                      ) : (
                        <button type="button" className="btn sm" disabled={Boolean(busy) || actor.assisting} onClick={() => markSupp(r, true)}>
                          <Check size={16} strokeWidth={2.25} aria-hidden="true" />Preso</button>
                      )}
                    </div>
                  ))}
                  {!split && !actor.assisting && data.times?.[suppTimeKey(x.name)] && (
                    <button type="button" className="ios-row supp-reset" onClick={() => setSuppTime(x, null)}>Torna all'orario del piano</button>
                  )}
                </section>
              );
            })}
          </div>
        )}
        {panel === "season" && <SeasonalPortions fruits={fruits} vegTable={vegTable} vegPlan={vegPlan} />}
        {panel === "pdf" && pdfs}
        {panel === "notes" && <div className="stack plan-notes">{(content.notes || []).map(n => {
          const { title, text } = splitNote(n);
          return <section key={n} className={n.startsWith("• ") ? "plan-note-item" : undefined}>{title && <h3>{title}</h3>}<NoteText text={text} /></section>;
        })}</div>}
        {(content.portionTables || []).filter(t => `table:${t.key}` === panel).map(t => (
          <div key={t.key} className="stack">
            {t.rule && <p className="muted" style={{ margin: 0 }}>{t.rule}</p>}
            <div className="ios-group">
              {t.entries.map(e => (
                <div key={e.name} className="ios-row"><span className="ios-label">{e.name}{e.household ? <small>{e.household.raw}</small> : null}</span>
                  <span className="ios-value num">{e.qty} {e.unit}</span></div>
              ))}
            </div>
          </div>
        ))}
      </Sheet>
      {isToday && !actor.assisting && (
        <DayVariationSheet open={varying} onClose={() => setVarying(false)} athleteId={actor.id} plan={data.plan} meals={day.meals}
          logs={data.logs.filter(l => l.day === today)} times={data.times} fruitTable={fruits.table} onSaved={() => setVersion(v => v + 1)} />
      )}
      {isToday && !actor.assisting && (
        <TodayTimesSheet open={moving} onClose={() => setMoving(false)} athleteId={actor.id} times={data.times || {}}
          meals={todayType?.meals || []} items={todayItems} content={content} training={todayType?.training !== false}
          onChanged={() => setVersion(v => v + 1)} />
      )}
      <ChangeDaySheet open={changing} onClose={() => setChanging(false)} athleteId={actor.id} content={content}
        weekdays={training.program?.training_weekdays || []} overrides={overrides} />
      </div>
    </section>
  );
}
