import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeftRight, Check, ChevronDown, ChevronLeft, ChevronUp, Minus, Plus, Repeat } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { OTHER_DAY, counterpart, effectiveMeal, mealTime, timesChosen, weekStart } from "../../lib/dayPlan.js";
import { dayShortLabel, dayTypeFor, formatQty } from "../../lib/fiber/planDay.js";
import { formatDay, todayIso } from "../../lib/format.js";
import { loadActivePlan } from "./nutritionApi.js";
import { deleteMealLog, loadDayTimes, loadMealLogs, saveMealLog } from "./mealLogApi.js";
import { componentGrams, equalKcalGrams, mealMacros, portion, stepGrams, swapKcalDelta } from "../../lib/substitution.js";
import SubstitutePanel from "./SubstitutePanel.jsx";
import PrepPortionHint from "../kitchen/PrepPortionHint.jsx";

const optionLabel = o => o.components.map(c => c.name).join(" + ");
const optionQty = o => o.components.map(formatQty).filter(Boolean).join(" + ");
const WEEKDAY = new Intl.DateTimeFormat("it-IT", { weekday: "long" });
const daysAgo = (iso, n) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
const signedKcal = v => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v)} kcal`;

// Un alimento scelto dall'atleta al posto di quello del piano: in choices[gruppo] = { custom: {...} }.
const customOf = v => (v && typeof v === "object" ? v.custom : null);
const customOption = sw => ({ key: `custom:${sw.foodId}`, custom: sw, notes: [], components: [{ name: sw.name, qty: sw.grams, unit: "g" }] });
// Sostituibile se l'opzione è un solo alimento in grammi.
const swappable = o => o && !o.custom && o.components.length === 1 && componentGrams(o.components[0]) !== null;

// Un pasto del giorno: alimenti con le alternative del coach, avviso di frequenza, nota e "Ho fatto il pasto".
export default function MealPage() {
  const { mealKey } = useParams();
  const actor = useActor();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const otherDay = params.get("giorno");
  const from = location.state?.from || (otherDay ? "/alimentazione" : "/");
  const backLabel = from === "/alimentazione" ? "Alimentazione" : "Oggi";
  const today = todayIso();
  const [data, setData] = useState(null);
  const [choices, setChoices] = useState({});
  const [open, setOpen] = useState(null);
  const [subFor, setSubFor] = useState(null);
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      // Ultime 4 settimane: la settimana serve per i limiti di frequenza, il resto per riproporre le sostituzioni.
      const [plan, logs, times] = await Promise.all([
        loadActivePlan(actor.id),
        loadMealLogs(actor.id, daysAgo(today, 28), today).catch(() => []),
        loadDayTimes(actor.id).catch(() => ({})),
      ]);
      const todayType = plan ? dayTypeFor(plan.content, new Date()) : null;
      const dayType = (otherDay && plan?.content.dayTypes?.find(d => d.key === otherDay)) || todayType;
      const shown = dayType?.meals.find(m => m.key === mealKey) || null;
      const readOnly = dayType?.key !== todayType?.key;
      // Il pasto di oggi a cui si registra: lo stesso, o quello con lo stesso nome se si guarda l'altro giorno.
      const target = readOnly ? counterpart(todayType, shown) : shown;
      const todayLog = key => logs.find(l => l.day === today && l.kind === "meal" && l.item_key === key) || null;
      const log = !readOnly && target ? todayLog(target.key) : null;
      const meal = readOnly ? shown : effectiveMeal(plan?.content, shown, log?.choices);
      const mealLogs = logs.filter(l => l.kind === "meal" && l !== log);
      if (!active) return;
      setData({ plan, todayType, dayType: readOnly || !plan ? dayType : plan.content.dayTypes.find(d => d.meals.includes(meal)) || dayType,
        readOnly, meal, target, log, targetLog: readOnly && target ? todayLog(target.key) : null, times,
        others: mealLogs.filter(l => l.day >= weekStart(today)), older: mealLogs });
      setChoices(log?.choices || {});
      setNote(log?.note || "");
      setShowNote(Boolean(log?.note));
    })().catch(() => active && setData({ plan: null }));
    return () => { active = false; };
  }, [actor.id, mealKey, today, otherDay]);

  const rules = useMemo(() => new Map((data?.plan?.content.frequencyRules || []).flatMap(r => r.appliesTo.map(k => [k, r.maxPerWeek]))), [data]);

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
  const swappedIn = Boolean(choices[OTHER_DAY]) && meal !== target;
  // Fare oggi questo pasto dell'altro giorno: diventa modificabile e si registra sotto il pasto di oggi.
  const useToday = () => {
    setData({ ...data, readOnly: false, log: data.targetLog });
    setChoices({ [OTHER_DAY]: dayType.key });
  };
  const backToPlan = () => {
    setData({ ...data, meal: target, dayType: todayType });
    setChoices({});
  };
  const chosen = g => {
    const sw = customOf(choices[g.key]);
    return sw ? customOption(sw) : g.options.find(o => o.key === choices[g.key]) || g.options[0];
  };
  // L'opzione del piano da cui parte la sostituzione: quella scelta prima, o la prima.
  const planOption = g => g.options.find(o => o.key === (customOf(choices[g.key])?.optionKey || choices[g.key])) || g.options[0];
  // Sostituzioni usate di recente per questo gruppo (dal diario della settimana), da riproporre.
  const recent = g => {
    const seen = new Set();
    return data.older.map(l => customOf(l.choices?.[g.key])).filter(sw => sw && !seen.has(sw.foodId) && seen.add(sw.foodId)).slice(0, 3);
  };
  const swaps = meal.groups.map(g => customOf(choices[g.key])).filter(Boolean);
  const macros = mealMacros(meal.printed || {}, swaps);
  const warning = option => {
    const limit = option.maxPerWeek || rules.get(option.key);
    if (!limit) return null;
    const days = timesChosen(option.key, data.others);
    if (days.length < limit) return `Consigliato al massimo ${limit} ${limit === 1 ? "volta" : "volte"} a settimana.`;
    const when = days.map(d => WEEKDAY.format(new Date(`${d}T12:00:00`))).join(", ");
    return `Già scelto ${when}. Consigliato al massimo ${limit} ${limit === 1 ? "volta" : "volte"} a settimana.`;
  };

  const save = async status => {
    if (actor.assisting || readOnly) return;
    setBusy(true); setError("");
    try {
      const names = meal.groups.map(g => optionLabel(chosen(g)));
      if (swappedIn) names.unshift(`Pasto del giorno ${choices[OTHER_DAY]}`);
      const saved = await saveMealLog({ athleteId: actor.id, day: today, key: target.key, name: target.name, planId: data.plan.id,
        status, choices, choiceNames: names, note });
      setData({ ...data, log: saved });
      if (status === "done" || status === "skipped") navigate(from);
    } catch { setError("Non sono riuscito a salvare. Controlla la connessione e riprova."); }
    setBusy(false);
  };
  const undo = async () => {
    setBusy(true);
    try { await deleteMealLog(log.id); setData({ ...data, log: null, ...(swappedIn ? { meal: target, dayType: todayType } : {}) }); setChoices({}); } catch { setError("Non sono riuscito ad annullare."); }
    setBusy(false);
  };

  const p = macros;
  return (
    <section className="stack" style={{ maxWidth: 560, margin: "0 auto", gap: "1.5rem" }}>
      <Link to={from} className="back"><ChevronLeft strokeWidth={1.5} aria-hidden="true" />{backLabel}</Link>
      <div className="page-head">
        <span className="eyebrow">Giorno {dayType.key} · {dayShortLabel(dayType).toLowerCase()} · {mealTime(meal, data.times)}</span>
        <h1>{meal.name}</h1>
      </div>
      <div className="day-macros">
        {[["carbs", "carbo g"], ["protein", "prot g"], ["fat", "grassi g"], ["kcal", "kcal"]].map(([k, l]) => (
          <div key={k}><span className="num">{p[k] ?? "—"}</span><small>{l}</small></div>
        ))}
        {macros.changed && <span className="recalc">Ricalcolati con le tue sostituzioni.</span>}
      </div>
      {!readOnly && <PrepPortionHint athleteId={actor.id} day={today} mealKey={meal.key} />}

      {log && (
        <div className={`notice ${log.status === "done" ? "success" : "warning"}`} role="status">
          {log.status === "done" ? "Pasto registrato" : "Pasto segnato come saltato"} il {formatDay(log.day)} alle{" "}
          {new Date(log.updated_at).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}.{" "}
          <button type="button" className="btn link" onClick={undo} disabled={busy || actor.assisting}>Annulla</button>
        </div>
      )}
      {error && <div className="notice error" role="alert">{error}</div>}
      {readOnly && (
        <div className="notice" role="status">
          Questo è il pasto del giorno {dayType.key} ({dayShortLabel(dayType).toLowerCase()}); oggi segui il giorno {todayType?.key}.
          {target && !actor.assisting ? (
            <>
              {" "}Se preferisci, puoi farlo oggi al posto del tuo {target.name.toLowerCase()}.
              {data.targetLog && " Il pasto che hai già registrato verrà sostituito."}
              <div style={{ marginTop: "0.6rem" }}>
                <button type="button" className="btn secondary" onClick={useToday}>
                  <Repeat size={16} strokeWidth={1.5} aria-hidden="true" />Lo faccio oggi
                </button>
              </div>
            </>
          ) : " Qui puoi solo consultarlo."}
        </div>
      )}
      {swappedIn && (
        <div className="notice" role="status">
          Oggi fai il {meal.name.toLowerCase()} del giorno {choices[OTHER_DAY]} al posto di quello del giorno {todayType?.key}.{" "}
          <button type="button" className="btn link" onClick={backToPlan} disabled={busy}>Torna al pasto di oggi</button>
        </div>
      )}
      {!readOnly && !swappedIn && !actor.assisting && (data.plan.content.dayTypes || []).filter(d => d.key !== dayType.key && d.meals.some(m => m.name === meal.name)).map(d => (
        <Link key={d.key} className="btn link" style={{ justifySelf: "start" }}
          to={`/alimentazione/pasto/${encodeURIComponent(d.meals.find(m => m.name === meal.name).key)}?giorno=${encodeURIComponent(d.key)}`}
          state={{ from }}>
          Preferisci il {meal.name.toLowerCase()} del giorno {d.key}?
        </Link>
      ))}
      <p className="meal-hint">Tocca un alimento per vedere le alternative del coach o per sostituirlo con un altro del catalogo: la grammatura si ricalcola da sola.</p>

      <section aria-label="Alimenti" style={{ borderBottom: "1px solid var(--border)" }}>
        {meal.groups.map(g => {
          const current = chosen(g);
          const hasAlts = g.options.length > 1;
          const canSwap = !readOnly && swappable(planOption(g));
          const openable = hasAlts || canSwap || Boolean(current.custom);
          const isOpen = open === g.key;
          return (
            <div key={g.key} className="meal-group">
              <button type="button" className={openable ? "has-alts" : ""} aria-expanded={openable ? isOpen : undefined} disabled={!openable}
                onClick={() => { setOpen(isOpen ? null : g.key); setSubFor(null); }}>
                <span className="meal-food">
                  <span style={{ fontWeight: isOpen ? 600 : 400 }}>{optionLabel(current)}</span>
                  {current.notes?.[0] && <small>{current.notes[0]}</small>}
                  {current.custom && <small>Al posto di {current.custom.replaces.name} {current.custom.replaces.grams} g</small>}
                  {hasAlts && !isOpen && <span className="alt-chip">Cambia · {g.options.length - 1} {g.options.length === 2 ? "alternativa" : "alternative"}</span>}
                </span>
                <span className="qty">{optionQty(current)}</span>
                <span className="meal-chev" aria-hidden="true">
                  {openable && (isOpen ? <ChevronUp size={18} strokeWidth={1.5} /> : <ChevronDown size={18} strokeWidth={1.5} />)}
                </span>
              </button>
              {isOpen && current.custom && !readOnly && <AdjustSwap sw={current.custom} onChange={sw => setChoices({ ...choices, [g.key]: { custom: sw } })} />}
              {isOpen && (
                <div className="meal-alts" role="group" aria-label={`Alternative a ${optionLabel(g.options[0])}`}>
                  {[...g.options, ...(current.custom ? [current] : []),
                    ...recent(g).filter(sw => sw.foodId !== current.custom?.foodId).map(customOption)].map(o => {
                    const warn = o.custom ? null : warning(o);
                    const selected = o.key === current.key;
                    return (
                      <button key={o.key} type="button" aria-pressed={selected}
                        onClick={() => { setChoices({ ...choices, [g.key]: o.custom ? { custom: o.custom } : o.key }); setOpen(null); }}>
                        <span className="line">
                          <span>{selected && <Check size={14} strokeWidth={2} aria-hidden="true" style={{ marginRight: 6 }} />}{optionLabel(o)}</span>
                          <span className="qty">{optionQty(o)}</span>
                        </span>
                        {o.custom && <small className="muted">Tua sostituzione, al posto di {o.custom.replaces.name}</small>}
                        {warn && <span className="freq-warn">{warn}</span>}
                      </button>
                    );
                  })}
                  {canSwap && subFor !== g.key && (
                    <button type="button" className="sub-open" onClick={() => setSubFor(g.key)}>
                      <span className="line"><span><ArrowLeftRight size={14} strokeWidth={1.5} aria-hidden="true" style={{ marginRight: 6 }} />Sostituisci con un altro alimento</span></span>
                    </button>
                  )}
                </div>
              )}
              {isOpen && subFor === g.key && (
                <SubstitutePanel component={planOption(g).components[0]} grams={componentGrams(planOption(g).components[0])}
                  onClose={() => setSubFor(null)}
                  onPick={sw => { setChoices({ ...choices, [g.key]: { custom: { ...sw, optionKey: planOption(g).key } } }); setSubFor(null); setOpen(null); }} />
              )}
            </div>
          );
        })}
      </section>

      {showNote && (
        <div className="field">
          <label htmlFor="meal-note">Nota per il coach</label>
          <textarea id="meal-note" className="input" rows={3} maxLength={1000} value={note} onChange={e => setNote(e.target.value)}
            placeholder="Es. oggi ero fuori, a pranzo bistecca e patate al forno" />
          <button type="button" className="btn link" style={{ justifySelf: "start" }} disabled={busy || actor.assisting}
            onClick={() => save("skipped")}>Ho saltato questo pasto</button>
        </div>
      )}

      {!actor.assisting && !readOnly && (
        <div className="sticky-actions">
          {!showNote && <button type="button" className="btn secondary" onClick={() => setShowNote(true)}>Nota</button>}
          <button type="button" className="btn lg" style={{ flex: 1 }} disabled={busy} onClick={() => save("done")}>
            {log?.status === "done" ? "Aggiorna il pasto" : "Ho fatto il pasto"}
          </button>
        </div>
      )}
    </section>
  );
}

// Grammi del sostituto aggiustabili a mano, con le calorie rispetto al piano e "Pareggia le kcal".
function AdjustSwap({ sw, onChange }) {
  const delta = swapKcalDelta(sw);
  const planKcal = portion(sw.replaces.per100, sw.replaces.grams).kcal;
  const even = equalKcalGrams(sw.per100, planKcal);
  const set = grams => onChange({ ...sw, grams, by: grams === sw.grams ? sw.by : "manual" });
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
