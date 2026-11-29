import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeftRight, Check, ChevronDown, ChevronLeft, ChevronUp } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { mealTime, timesChosen, weekStart } from "../../lib/dayPlan.js";
import { dayShortLabel, dayTypeFor, formatQty } from "../../lib/fiber/planDay.js";
import { formatDay, todayIso } from "../../lib/format.js";
import { loadActivePlan } from "./nutritionApi.js";
import { deleteMealLog, loadDayTimes, loadMealLogs, saveMealLog } from "./mealLogApi.js";
import { componentGrams, mealMacros } from "../../lib/substitution.js";
import SubstitutePanel from "./SubstitutePanel.jsx";
import PrepPortionHint from "../kitchen/PrepPortionHint.jsx";

const optionLabel = o => o.components.map(c => c.name).join(" + ");
const optionQty = o => o.components.map(formatQty).filter(Boolean).join(" + ");
const WEEKDAY = new Intl.DateTimeFormat("it-IT", { weekday: "long" });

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
      const [plan, weekLogs, times] = await Promise.all([
        loadActivePlan(actor.id),
        loadMealLogs(actor.id, weekStart(today), today).catch(() => []),
        loadDayTimes(actor.id).catch(() => ({})),
      ]);
      const todayType = plan ? dayTypeFor(plan.content, new Date()) : null;
      const dayType = (otherDay && plan?.content.dayTypes?.find(d => d.key === otherDay)) || todayType;
      const meal = dayType?.meals.find(m => m.key === mealKey) || null;
      const readOnly = dayType?.key !== todayType?.key;
      const log = readOnly ? null : weekLogs.find(l => l.day === today && l.kind === "meal" && l.item_key === mealKey) || null;
      if (!active) return;
      setData({ plan, dayType, readOnly, meal, log, times, others: weekLogs.filter(l => l.kind === "meal" && l !== log) });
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
  const { meal, dayType, log, readOnly } = data;
  const chosen = g => {
    const sw = customOf(choices[g.key]);
    return sw ? customOption(sw) : g.options.find(o => o.key === choices[g.key]) || g.options[0];
  };
  // L'opzione del piano da cui parte la sostituzione: quella scelta prima, o la prima.
  const planOption = g => g.options.find(o => o.key === (customOf(choices[g.key])?.optionKey || choices[g.key])) || g.options[0];
  // Sostituzioni usate di recente per questo gruppo (dal diario della settimana), da riproporre.
  const recent = g => {
    const seen = new Set();
    return data.others.map(l => customOf(l.choices?.[g.key])).filter(sw => sw && !seen.has(sw.foodId) && seen.add(sw.foodId)).slice(0, 3);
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
      const saved = await saveMealLog({ athleteId: actor.id, day: today, key: meal.key, name: meal.name, planId: data.plan.id,
        status, choices, choiceNames: names, note });
      setData({ ...data, log: saved });
      if (status === "done" || status === "skipped") navigate(from);
    } catch { setError("Non sono riuscito a salvare. Controlla la connessione e riprova."); }
    setBusy(false);
  };
  const undo = async () => {
    setBusy(true);
    try { await deleteMealLog(log.id); setData({ ...data, log: null }); } catch { setError("Non sono riuscito ad annullare."); }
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
      {readOnly && <div className="notice" role="status">Questo è il pasto del giorno {dayType.key} ({dayShortLabel(dayType).toLowerCase()}): oggi segui un altro giorno, quindi qui puoi solo consultarlo.</div>}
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
