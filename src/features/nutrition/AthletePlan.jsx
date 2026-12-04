import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, Check, ChefHat, ChevronRight, FileText, ScanBarcode, Search, ShoppingBasket } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { mealTime } from "../../lib/dayPlan.js";
import { dayShortLabel, dayTypeFor, formatQty, supplementsFor } from "../../lib/fiber/planDay.js";
import { todayIso } from "../../lib/format.js";
import { listPlans, pdfUrl } from "./nutritionApi.js";
import { loadDayTimes, loadMealLogs } from "./mealLogApi.js";

const MACROS = [["carbs", "carbo g"], ["protein", "prot g"], ["fat", "grassi g"], ["kcal", "kcal"]];
const optionLabel = o => o.components.map(c => c.name).join(" + ");
const optionQty = o => o.components.map(formatQty).filter(Boolean).join(" + ");

function DayMacros({ values }) {
  if (!values) return null;
  return (
    <div className="day-macros">
      {MACROS.map(([k, l]) => <div key={k}><span className="num">{values[k] ?? "—"}</span><small>{l}</small></div>)}
    </div>
  );
}

// Un pasto come scheda: orario, nome, alimenti con grammature in colonna, e si apre sulla pagina del pasto.
function MealCard({ meal, time, to, log }) {
  const alts = meal.groups.reduce((n, g) => n + g.options.length - 1, 0);
  const p = meal.printed;
  return (
    <li>
      <Link to={to} state={{ from: "/alimentazione" }} className={`plan-meal${log?.status === "done" ? " done" : ""}`}>
        <div className="plan-meal-head">
          <span className="time">{time}</span>
          <strong>{meal.name}</strong>
          {log?.status === "done" && <span className="plan-meal-tick" aria-label="Fatto"><Check size={14} strokeWidth={2} aria-hidden="true" /></span>}
          {log?.status === "skipped" && <span className="badge">Saltato</span>}
          <ChevronRight size={18} strokeWidth={1.5} className="plan-meal-go" aria-hidden="true" />
        </div>
        <ul className="plan-meal-foods">
          {meal.groups.map(g => (
            <li key={g.key}><span>{optionLabel(g.options[0])}</span><span className="qty">{optionQty(g.options[0])}</span></li>
          ))}
        </ul>
        <div className="plan-meal-foot">
          {p && <span className="num">{p.kcal} kcal · C {p.carbs} · P {p.protein} · G {p.fat}</span>}
          {alts > 0 && <span>{alts} {alts === 1 ? "alternativa" : "alternative"}</span>}
        </div>
      </Link>
    </li>
  );
}

// Il piano alimentare visto dall'atleta: si apre sul giorno di oggi (A/B), con l'altro giorno a un tocco.
export default function AthletePlan() {
  const actor = useActor();
  const today = todayIso();
  const [data, setData] = useState(undefined);
  const [dayKey, setDayKey] = useState(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const [plans, logs, times] = await Promise.all([
        listPlans(actor.id),
        loadMealLogs(actor.id, today).catch(() => []),
        loadDayTimes(actor.id).catch(() => ({})),
      ]);
      if (!active) return;
      const plan = plans.find(p => p.status === "active") || null;
      setData({ plan, plans: plans.filter(p => p.source_path), logs, times });
      setDayKey(plan ? dayTypeFor(plan.content, new Date())?.key : null);
    })().catch(() => active && setData({ plan: null }));
    return () => { active = false; };
  }, [actor.id, today]);

  const tools = (
    <div className="plan-tools">
      <Link to="/catalogo?scan=1" className="btn secondary"><ScanBarcode strokeWidth={1.5} aria-hidden="true" />Leggi un codice a barre</Link>
      <Link to="/catalogo" className="btn ghost"><Search strokeWidth={1.5} aria-hidden="true" />Cerca un alimento</Link>
    </div>
  );
  const head = (
    <div>
      <div className="page-head">
        <span className="eyebrow">Nutrizione</span>
        <h1>Il tuo piano</h1>
      </div>
    </div>
  );

  if (data === undefined) return <section className="stack plan-page">{head}<p className="muted">Caricamento…</p></section>;
  // Scorciatoie della settimana (vocale 30/11): menu che ripete gli alimenti, spesa da quel menu, cucina.
  const kitchen = (
    <div className="plan-shortcuts">
      {[["/cucina/menu", CalendarDays, "Menu della settimana", "Meno alimenti, spesa più corta"],
        ["/cucina/spesa", ShoppingBasket, "Lista della spesa", "Per reparto, da spuntare"],
        ["/cucina", ChefHat, "Cucina", "Meal prep, crudo e cotto"]].map(([to, Icon, title, detail]) => (
        <Link key={to} to={to} className="kitchen-tile">
          <span className="row-icon" aria-hidden="true"><Icon size={18} strokeWidth={1.5} /></span>
          <span className="kitchen-tile-text"><strong>{title}</strong><small>{detail}</small></span>
          <ChevronRight size={18} strokeWidth={1.5} aria-hidden="true" />
        </Link>
      ))}
    </div>
  );
  // PDF originali del nutrizionista: il piano attivo e quelli precedenti (storico).
  const openPdf = async plan => { const url = await pdfUrl(plan.source_path); if (url) window.open(url, "_blank", "noopener"); };
  const pdfs = (data.plans || []).length > 0 && (
    <details className="panel plan-pdfs">
      <summary><FileText size={16} strokeWidth={1.5} aria-hidden="true" /> PDF del piano e storico</summary>
      <ul>
        {data.plans.map(p => (
          <li key={p.id}>
            <span>{p.title || "Piano"} · v{p.version}{p.valid_from ? <small className="muted"> · dal {new Date(`${p.valid_from}T12:00:00`).toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric" })}</small> : null}
              {p.status === "active" && <span className="badge">in uso</span>}</span>
            <button type="button" className="btn ghost sm" onClick={() => openPdf(p)}>Apri</button>
          </li>
        ))}
      </ul>
    </details>
  );
  if (!data.plan) return <section className="stack plan-page">{head}<p className="muted">Non hai ancora un piano alimentare attivo.</p>{tools}</section>;

  const { content } = data.plan;
  const days = content.dayTypes || [];
  const todayType = dayTypeFor(content, new Date());
  const day = days.find(d => d.key === dayKey) || todayType;
  const isToday = day?.key === todayType?.key;
  const supplements = supplementsFor(content, new Date());
  const logFor = key => data.logs.find(l => l.kind === "meal" && l.item_key === key && l.day === today);

  return (
    <section className="stack plan-page">
      {head}
      {days.length > 1 && (
        <div className="plan-days">
          <div className="seg" role="tablist" aria-label="Tipo di giorno">
            {days.map(d => (
              <button key={d.key} type="button" role="tab" className="seg-btn" aria-selected={d.key === day.key} onClick={() => setDayKey(d.key)}>
                {dayShortLabel(d)}{d.key === todayType?.key && <span className="seg-today"> · oggi</span>}
              </button>
            ))}
          </div>
          {!isToday && <p className="muted plan-other">Stai guardando il giorno {day.key} ({dayShortLabel(day).toLowerCase()}). Oggi segui il giorno {todayType.key}: apri un pasto per consultarlo o per farlo oggi al posto del tuo.</p>}
        </div>
      )}
      {day && <DayMacros values={day.printed} />}
      {kitchen}
      {day && (
        <ol className="plan-meals" aria-label={`Pasti del giorno ${dayShortLabel(day).toLowerCase()}`}>
          {day.meals.map(meal => (
            <MealCard key={meal.key} meal={meal} time={mealTime(meal, data.times)} log={isToday ? logFor(meal.key) : null}
              to={`/alimentazione/pasto/${encodeURIComponent(meal.key)}${isToday ? "" : `?giorno=${encodeURIComponent(day.key)}`}`} />
          ))}
        </ol>
      )}

      {supplements.length > 0 && (
        <section className="panel">
          <h2 className="panel-title">Integrazione</h2>
          <ul className="plan-supps">
            {supplements.map(s => (
              <li key={s.raw} className={s.today ? "" : "off"}>
                <div>
                  <strong>{s.name}</strong>
                  {s.schedule === "alternate" && <span className="badge">{s.today ? "oggi sì" : "oggi no"}</span>}
                  <small>{[s.moment, [s.product, s.brand].filter(Boolean).join(" – "), s.instructions].filter(Boolean).join(" · ")}</small>
                </div>
                <span className="qty">{s.dose ? formatQty(s.dose) : ""}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(content.portionTables || []).map(t => (
        <details key={t.key} className="panel plan-portions">
          <summary>{t.title}</summary>
          {t.rule && <p className="muted" style={{ fontSize: "0.9rem" }}>{t.rule}</p>}
          <ul>
            {t.entries.map(e => (
              <li key={e.name}><span>{e.name}{e.household ? <small> · {e.household.raw}</small> : null}</span><span className="qty">{e.qty} {e.unit}</span></li>
            ))}
          </ul>
        </details>
      ))}

      {pdfs}
      {tools}
      {(content.notes || []).map(n => <p key={n} className="muted" style={{ fontSize: "0.9rem", margin: 0 }}>{n}</p>)}
    </section>
  );
}
