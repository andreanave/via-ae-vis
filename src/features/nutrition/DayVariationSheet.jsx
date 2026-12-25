import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, ChevronDown, ChevronLeft, RotateCcw } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import Stepper from "../../ui/Stepper.jsx";
import SubstitutePanel from "./SubstitutePanel.jsx";
import { referenceOrEqual } from "../../lib/foodReference.js";
import { aheadChoices, effectiveMeal, isoOf, mealSummary, mealsAt, mealTime, sameFood, skippedLabel, swapQty, swapsOf, timesForDay, toMinutes } from "../../lib/dayPlan.js";
import { stepGrams } from "../../lib/substitution.js";
import { DAY_KEY, DAY_NAME, dayDelta, dayNote, daySummary, foodChange, halfOf, kcalOf, kcalText, lacksValues, mealFoods, ownNote, replacedMeal, signedKcal, withChanges, withinMeal } from "../../lib/dayVariations.js";
import { deleteMealLog, saveMealLog } from "./mealLogApi.js";
import { isAlone } from "../../lib/soloState.js";

const id = (meal, food) => `${meal.key}|${food.key}`;

// «Variazioni di oggi» (Nave 24/12): tutti i pasti del giorno in una finestra, per ridurre, togliere o sostituire
// gli alimenti e lasciare una nota al coach. Vale solo per oggi: il piano non cambia. Si salva tutto insieme.
// meals: pasti del tipo di giorno di oggi; logs: diario di oggi; focus: chiave del pasto da aprire per primo.
export default function DayVariationSheet({ open, ...props }) {
  return (
    <Sheet open={open} onClose={props.onClose} title="Variazioni di oggi">
      {open && <Body {...props} />}
    </Sheet>
  );
}

function Body({ athleteId, plan, meals, logs, times, fruitTable = null, focus = null, onClose, onSaved }) {
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const dayTimes = useMemo(() => timesForDay(times || {}, isoOf(new Date())), [times]);
  const list = useMemo(() => mealsAt(meals, dayTimes).map(meal => {
    const log = logs.find(l => l.kind === "meal" && l.item_key === meal.key) || null;
    const choices = log ? log.choices : aheadChoices(times, isoOf(new Date()), meal.key);
    const time = mealTime(meal, dayTimes);
    return { key: meal.key, name: meal.name, meal, log, time, reached: toMinutes(time) <= nowMin,
      skipped: log?.status === "skipped", replaced: log?.status === "skipped" ? null : replacedMeal(meal, choices),
      foods: log?.status === "skipped" ? [] : mealFoods(effectiveMeal(plan.content, meal, choices), choices || {}, fruitTable) };
  }).sort((a, b) => toMinutes(a.time) - toMinutes(b.time)), [meals, logs, dayTimes, plan, fruitTable]); // eslint-disable-line react-hooks/exhaustive-deps
  const [shown, setShown] = useState(() => focus || (list.find(m => !m.reached && m.foods.length) || list.find(m => m.foods.length))?.key || null);
  const [edits, setEdits] = useState({}); // "pasto|alimento" → null (come da piano) | { skipped } | { grams } | { swap }
  const [refs, setRefs] = useState({});
  const [swapping, setSwapping] = useState(null); // { meal, food }
  const dayLog = logs.find(l => l.item_key === DAY_KEY) || null;
  const [note, setNote] = useState(ownNote(dayLog?.note));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Aperta da un pasto della sera: si parte da quello, non dalla colazione.
  const first = useRef(null);
  useEffect(() => { first.current?.scrollIntoView?.({ block: "start" }); }, []);

  // Valori degli alimenti del pasto aperto, per dire subito quante calorie cambiano.
  // Anche quelli delle variazioni già salvate senza valori: si completano da sole.
  const openMeal = list.find(m => m.key === shown);
  useEffect(() => {
    let active = true;
    for (const f of [...(openMeal?.foods || []), ...list.flatMap(m => m.foods.filter(x => lacksValues(x.sw)))]) {
      if (f.noValues || refs[f.name] !== undefined) continue;
      referenceOrEqual(f.name, f.grams, f.equals).catch(() => null).then(r => active && setRefs(prev => ({ ...prev, [f.name]: r })));
    }
    return () => { active = false; };
  }, [openMeal, list]); // eslint-disable-line react-hooks/exhaustive-deps

  const result = (from = refs) => list.map(m => {
    const changes = m.foods.map(f => [f, foodChange(f, edits[id(m, f)], from[f.name])]);
    // Dalle scelte finali, non dalle righe: ci sono anche gli alimenti aggiunti per compensare una sostituzione.
    const choices = m.foods.length ? withChanges(m.log?.choices || {}, changes) : {};
    return { ...m, changes, swaps: swapsOf(effectiveMeal(plan.content, m.meal, choices), choices), touched: changes.some(([f, sw]) => edits[id(m, f)] !== undefined || sw !== (f.sw || null)) };
  });
  const varied = result();
  const delta = dayDelta(varied);
  const count = varied.reduce((n, m) => n + (m.replaced ? 1 : m.swaps.length), 0);
  const dirty = Object.keys(edits).length > 0 || varied.some(m => m.touched) || note.trim() !== ownNote(dayLog?.note);
  const edit = (m, f, value) => { setError(""); setEdits(prev => ({ ...prev, [id(m, f)]: value })); };

  const save = async () => {
    setBusy(true); setError("");
    try {
      // I valori ancora in arrivo si aspettano: senza, le calorie resterebbero quelle del piano.
      const all = { ...refs };
      await Promise.all(list.flatMap(m => m.foods.filter(f => edits[id(m, f)] && !f.noValues && all[f.name] === undefined)
        .map(async f => { all[f.name] = await referenceOrEqual(f.name, f.grams, f.equals).catch(() => null); })));
      const final = result(all);
      const day = isoOf(new Date());
      const summary = daySummary(final);
      const text = dayNote(note, summary);
      // Prima il riassunto del giorno: così al coach arriva un avviso solo, non uno per pasto.
      if (text) await saveMealLog({ athleteId, day, key: DAY_KEY, name: DAY_NAME, planId: plan.id, note: text });
      else if (dayLog) await deleteMealLog(dayLog);
      for (const m of final.filter(x => x.touched)) {
        const choices = withChanges(m.log?.choices || {}, m.changes);
        // Un pasto non ancora mangiato resta da confermare con Fatto: la variazione è decisa, il pasto no.
        const status = m.log?.status || (m.reached ? "done" : "open");
        if (!Object.keys(choices).length && !m.log?.note && (!m.log || status === "open")) { if (m.log) await deleteMealLog(m.log); continue; }
        const eaten = effectiveMeal(plan.content, m.meal, choices);
        const names = [mealSummary(eaten, choices)];
        await saveMealLog({ athleteId, day, key: m.key, name: m.name, planId: plan.id, status, choices, choiceNames: names, note: m.log?.note || "" });
      }
      onSaved?.();
      onClose();
    } catch { setError("Non sono riuscito a salvare. Controlla la connessione e riprova."); setBusy(false); }
  };

  if (swapping) {
    const { meal, food } = swapping;
    return (
      <div className="stack food-sheet">
        <button type="button" className="btn link" style={{ alignSelf: "flex-start" }} onClick={() => setSwapping(null)}>
          <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />Torna alle variazioni
        </button>
        <h3 className="ios-header"><ArrowLeftRight size={14} strokeWidth={2} aria-hidden="true" /> Al posto di {food.name.toLowerCase()}</h3>
        <SubstitutePanel inSheet noSkip mealName={meal.name} groupTitle={food.title} athleteId={athleteId} component={food.component} grams={food.grams} equals={food.equals}
          onClose={() => setSwapping(null)} onPick={sw => { edit(meal, food, { swap: sw }); setSwapping(null); }} />
      </div>
    );
  }

  return (
    <div className="stack day-var">
      <p className="muted day-var-intro">Cambia solo oggi: domani il piano torna com'è.</p>
      {varied.map(m => {
        const isOpen = m.key === shown;
        const state = m.skipped ? "Saltato" : m.replaced ? `${m.replaced.offPlan ? "Fuori piano" : "Composto da te"}${m.replaced.delta ? ` · ${signedKcal(m.replaced.delta.kcal)}` : ""}` : m.swaps.length ? `${m.swaps.length} ${m.swaps.length === 1 ? "variazione" : "variazioni"} · ${kcalText(m.swaps)}` : "Come da piano";
        return (
          <section key={m.key} ref={isOpen && !first.current ? first : undefined} className="ios-group day-var-meal" aria-label={m.name}>
            <button type="button" className={`ios-row day-var-head${m.replaced ? " replaced" : ""}`} aria-expanded={isOpen} disabled={!m.foods.length} onClick={() => setShown(isOpen ? null : m.key)}>
              <span className="time num">{m.time}</span>
              <span className="meal-food"><strong>{m.name}</strong><small className={m.swaps.length || m.replaced ? "day-var-on" : "muted"}>{state}</small>{m.replaced && <small className="muted">{m.replaced.names.join(", ")}</small>}</span>
              {m.foods.length > 0 && <ChevronDown size={18} strokeWidth={2} aria-hidden="true" className="day-var-chev" />}
            </button>
            {isOpen && m.changes.map(([f, sw]) => {
              const other = sw && !sw.skipped && !sameFood(sw);
              const grams = sw && !sw.skipped ? sw.grams : f.grams;
              const name = other ? sw.name : f.name;
              const ref = refs[f.name];
              return (
                <div key={f.key} className="day-var-food" role="group" aria-label={f.name}>
                  <div className="day-var-name">
                    <span className="meal-food">
                      <strong>{sw?.skipped ? skippedLabel(sw) : name}</strong>
                      <small className="muted num">
                        {!sw ? [f.qty, ref && f.grams ? `${ref.estimated ? "circa " : ""}${kcalOf(withinMeal(ref.per100, f.grams, f.printed), f.grams)} kcal` : ""].filter(Boolean).join(" · ")
                          : [other ? `Al posto di ${f.name} ${swapQty(sw)}` : `Nel piano ${swapQty(sw)}`, kcalText([sw])].join(" · ")}
                      </small>
                    </span>
                    {!sw?.skipped && f.grams && !f.noValues && (
                      <button type="button" className="icon-btn" aria-label={`Sostituisci ${name}`} onClick={() => setSwapping({ meal: m, food: f })}>
                        <ArrowLeftRight size={18} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    )}
                    {sw && (
                      <button type="button" className="icon-btn" aria-label={`Rimetti ${f.name} come da piano`} onClick={() => edit(m, f, null)}>
                        <RotateCcw size={18} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  {!sw?.skipped && (
                    <div className="day-var-tools">
                      {f.grams && <Grams value={grams} label={`Grammi di ${name}`} onChange={v => edit(m, f, { grams: v })} />}
                      {f.grams && <button type="button" className="btn secondary sm" disabled={grams === halfOf(f.grams)} onClick={() => edit(m, f, { grams: halfOf(other ? sw.grams : f.grams) })}>Metà</button>}
                      <button type="button" className="btn secondary sm" onClick={() => edit(m, f, { skipped: true })}>Togli</button>
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        );
      })}
      <label className="day-var-note">
        <span>{isAlone() ? "Nota" : "Nota per il coach"}</span>
        <textarea className="input ios-area" rows={2} maxLength={300} value={note} onChange={e => setNote(e.target.value)}
          placeholder="Es. stasera cena della vigilia, alleggerisco il pranzo" />
      </label>
      {error && <div className="notice error" role="alert">{error}</div>}
      <div className="sheet-cta">
        <small className="num" role="status">
          {count ? <><strong>{delta.missing === count ? "Calorie non calcolate" : signedKcal(delta.kcal)}</strong> sul piano di oggi · C {gr(delta.carbs_g)} · P {gr(delta.protein_g)} · G {gr(delta.fat_g)}</> : "Nessuna variazione: oggi segui il piano."}
        </small>
        <button type="button" className="btn" disabled={busy || !dirty} onClick={save}>{busy ? "Salvo…" : "Salva le variazioni"}</button>
      </div>
    </div>
  );
}

// Grammi con − e +. Mentre si riscrive il numero il campo può restare vuoto: conta solo una quantità vera.
function Grams({ value, label, onChange }) {
  const [draft, setDraft] = useState(null);
  return (
    <span onBlur={() => setDraft(null)}>
      <Stepper value={draft ?? value} min={0} max={2000} suffix="g" label={label} stepFn={dir => stepGrams(value, dir)}
        onChange={v => { if (v === "" || v === 0) { setDraft(v); return; } setDraft(null); onChange(v); }} />
    </span>
  );
}
const gr = v => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)} g`;
