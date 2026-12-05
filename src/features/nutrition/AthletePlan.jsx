import { useEffect, useState } from "react";
import Band from "../../ui/Band.jsx";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import Menu from "../../ui/Menu.jsx";
import Sheet from "../../ui/Sheet.jsx";
import useMinuteTick from "../../ui/useMinuteTick.js";
import { CalendarDays, Check, ChefHat, ChevronRight, FileText, Info, Pill, ScanBarcode, Search, ShoppingBasket, Table2 } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { buildDay, eatenTotals, mealTime } from "../../lib/dayPlan.js";
import { dayShortLabel, dayTypeFor, formatQty, supplementsFor } from "../../lib/fiber/planDay.js";
import { todayIso } from "../../lib/format.js";
import { listPlans, pdfUrl } from "./nutritionApi.js";
import { supplementSchedule, syncSupplementPushes } from "../../lib/push.js";
import { supabase } from "../../lib/supabase.js";
import { deleteMealLog, loadDayTimes, loadMealLogs, saveMealLog } from "./mealLogApi.js";

const MACROS = [["carbs", "carbo g"], ["protein", "prot g"], ["fat", "grassi g"], ["kcal", "kcal"]];
const optionLabel = o => o.components.map(c => c.name).join(" + ");
const optionQty = o => o.components.map(formatQty).filter(Boolean).join(" + ");

// Stile HubFit: anello delle kcal (fatte / obiettivo del giorno) e una barra colorata per macro.
// Fatte = somma dei pasti segnati come fatti oggi, con i valori del piano.
const MACRO_BARS = [["carbs", "Carboidrati", "carbs"], ["fat", "Grassi", "fat"], ["protein", "Proteine", "protein"]];
function DayMacros({ values, eaten }) {
  if (!values) return null;
  const goal = Number(values.kcal) || 0;
  const done = eaten ? Math.round(eaten.kcal) : null;
  const ratio = goal && done !== null ? Math.min(done / goal, 1) : 0;
  const R = 52, C = 2 * Math.PI * R, ARC = 0.75; // anello aperto in basso
  return (
    <section className="hf-card kcal-card" aria-label="Calorie e macro del giorno">
      <div className="kcal-row">
        <div className="kcal-side"><span className="num">{done ?? "—"}</span><small>fatte</small></div>
        <div className="kcal-gauge">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r={R} className="track" strokeDasharray={`${C * ARC} ${C}`} transform="rotate(135 60 60)" />
            {ratio > 0 && <circle cx="60" cy="60" r={R} className="bar" strokeDasharray={`${C * ARC * ratio} ${C}`} transform="rotate(135 60 60)" />}
          </svg>
          <span className="kcal-center"><span className="num">{goal ? goal - (done || 0) : "—"}</span><small>{done ? "restano" : "kcal"}</small></span>
        </div>
        <div className="kcal-side"><span className="num">{goal || "—"}</span><small>obiettivo</small></div>
      </div>
      {eaten?.assumed > 0 && <small className="muted kcal-note">{eaten.assumed === eaten.meals ? "Pasti" : `${eaten.assumed} pasti su ${eaten.meals}`} dati per fatti dall'orario, non registrati.</small>}
      <div className="macro-bars">
        {MACRO_BARS.map(([k, l, c]) => {
          const g = Number(values[k]) || 0, e = eaten ? Math.round(eaten[k]) : null;
          return (
            <div key={k} className={`macro ${c}`}>
              <span className="macro-label">{l} <small className="num">{e !== null ? `${e}/` : ""}{g} g</small></span>
              <span className="macro-track"><span style={{ width: `${g && e !== null ? Math.min(100, (e / g) * 100) : 0}%` }} /></span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// Un pasto come scheda: orario, nome, alimenti con grammature in colonna, e si apre sulla pagina del pasto.
function MealCard({ meal, time, to, log, done }) {
  const alts = meal.groups.reduce((n, g) => n + g.options.length - 1, 0);
  const p = meal.printed;
  return (
    <li>
      <Link to={to} state={{ from: "/alimentazione" }} className={`plan-meal${done ? " done" : ""}`}>
        <div className="plan-meal-head">
          <span className="time">{time}</span>
          <strong>{meal.name}</strong>
          {log && log.status !== "skipped" && (log.note || Object.keys(log.choices || {}).length > 0) && <span className="badge soft">Modificato</span>}
          {done && <span className="plan-meal-tick" aria-label="Fatto"><Check size={14} strokeWidth={2} aria-hidden="true" /></span>}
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
  useMinuteTick();
  const today = todayIso();
  const [data, setData] = useState(undefined);
  const [dayKey, setDayKey] = useState(null);
  const [panel, setPanel] = useState(null);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [busy, setBusy] = useState(null);
  const [version, setVersion] = useState(0);

  // La notifica degli integratori apre direttamente il pannello, dove si segnano come presi.
  useEffect(() => {
    if (params.get("integratori") && data?.plan) { setPanel("supps"); setParams({}, { replace: true }); }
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
      setDayKey(plan ? dayTypeFor(plan.content, new Date())?.key : null);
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
  // Scorciatoie della settimana (vocale 30/11): menu che ripete gli alimenti, spesa da quel menu, cucina.
  const kitchen = (
    <nav className="hf-quick" aria-label="Cucina">
      {[["/cucina/prep", CalendarDays, "Meal prep", "Cucina più giorni in una volta"],
        ["/cucina/spesa", ShoppingBasket, "Spesa", "Dai pasti che scegli"],
        ["/cucina/crudo-cotto", ChefHat, "Crudo e cotto", "Le tue pesate"],
        ["/catalogo", Search, "Alimenti", "Cerca o leggi un codice"]].map(([to, Icon, title, detail]) => (
        <Link key={to} to={to} className="hf-q">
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
  if (!data.plan) return <section className="hf-page plan-page">{head}<div className="hf-cards"><div className="hf-card"><p style={{ margin: 0 }}>Non hai ancora un piano alimentare attivo.</p></div>{tools}</div></section>;

  const { content } = data.plan;
  const days = content.dayTypes || [];
  const todayType = dayTypeFor(content, new Date());
  const day = days.find(d => d.key === dayKey) || todayType;
  const isToday = day?.key === todayType?.key;
  const supplements = supplementsFor(content, new Date());
  // Integratori di oggi con orario e stato (presi o no), per segnarli dal pannello.
  const suppToday = Object.fromEntries(buildDay({ content, times: data.times, logs: data.logs }).items
    .filter(i => i.kind === "supplement").map(i => [i.supplementKey, i]));
  const takenCount = Object.values(suppToday).filter(i => i.done).length;
  const markSupp = async (item, done) => {
    if (actor.assisting) return;
    setBusy(item.id);
    try {
      if (done) await saveMealLog({ athleteId: actor.id, day: today, kind: "supplement", key: item.supplementKey, name: item.title, planId: data.plan.id });
      else { const log = data.logs.find(l => l.kind === "supplement" && l.item_key === item.supplementKey && l.day === today); if (log) await deleteMealLog(log.id); }
      setVersion(v => v + 1);
    } finally { setBusy(null); }
  };
  const logFor = key => data.logs.find(l => l.kind === "meal" && l.item_key === key && l.day === today);

  // I pasti si danno per fatti: passato l'orario contano, a meno che siano segnati saltati. Stesso calcolo della Home
  // (buildDay + eatenTotals): sostituzioni e pasto dell'altro giorno cambiano il totale, un saltato vale 0.
  const todayItems = isToday ? buildDay({ content, times: data.times, logs: data.logs.filter(l => l.day === today) }).items : [];
  const mealItem = key => todayItems.find(i => i.kind === "meal" && i.meal?.key === key);
  const isDone = m => Boolean(mealItem(m.key)?.done);
  const eaten = isToday && day ? eatenTotals(todayItems) : null;

  return (
    <section className="hf-page plan-page">
      <Band eyebrow={`Nutrizione · ${isToday ? "oggi" : "altro giorno"}`} title="Il tuo piano"
        actions={<Menu label="Altro del piano" buttonClass="icon-btn on-band" items={[
          ...(supplements.length ? [{ label: "Integrazione", icon: Pill, onSelect: () => setPanel("supps") }] : []),
          ...(content.portionTables || []).map(t => ({ label: t.title, icon: Table2, onSelect: () => setPanel(`table:${t.key}`) })),
          ...((content.notes || []).length ? [{ label: "Note del nutrizionista", icon: Info, onSelect: () => setPanel("notes") }] : []),
          ...(pdfs ? [{ label: "PDF del piano e storico", icon: FileText, onSelect: () => setPanel("pdf") }] : []),
          "-",
          { label: "Leggi un codice a barre", icon: ScanBarcode, onSelect: () => navigate("/catalogo?scan=1") },
          { label: "Cerca un alimento", icon: Search, onSelect: () => navigate("/catalogo") },
        ]} />}>
      {days.length > 1 && (
        <div className="plan-days">
          <div className="seg" role="tablist" aria-label="Tipo di giorno">
            {days.map(d => (
              <button key={d.key} type="button" role="tab" className="seg-btn" aria-selected={d.key === day.key} onClick={() => setDayKey(d.key)}>
                {dayShortLabel(d)}{d.key === todayType?.key && <span className="seg-today"> · oggi</span>}
              </button>
            ))}
          </div>
        </div>
      )}
      </Band>
      <div className="hf-cards">
      {!isToday && <p className="notice plan-other">Stai guardando il giorno {day.key} ({dayShortLabel(day).toLowerCase()}). Oggi segui il giorno {todayType.key}: apri un pasto per consultarlo o per farlo oggi al posto del tuo.</p>}
      {day && <DayMacros values={day.printed} eaten={eaten} />}
      {kitchen}
      {day && (
        <ol className="plan-meals" aria-label={`Pasti del giorno ${dayShortLabel(day).toLowerCase()}`}>
          {day.meals.map(meal => (
            <MealCard key={meal.key} meal={meal} time={mealTime(meal, data.times)} log={isToday ? logFor(meal.key) : null} done={isDone(meal)}
              to={`/alimentazione/pasto/${encodeURIComponent(meal.key)}${isToday ? "" : `?giorno=${encodeURIComponent(day.key)}`}`} />
          ))}
        </ol>
      )}

      {supplements.length > 0 && (
        <button type="button" className="hf-card tomorrow-card" onClick={() => setPanel("supps")}>
          <span className="hf-head-icon" aria-hidden="true"><Pill size={16} strokeWidth={2} /></span>
          <span className="ios-label"><strong>Integrazione</strong><small>{supplements.filter(x => x.today).map(x => x.name).join(", ")}</small></span>
          {Object.keys(suppToday).length > 0 && <span className="ios-value num">{takenCount}/{Object.keys(suppToday).length} presi</span>}
          <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />
        </button>
      )}
      <Sheet open={Boolean(panel)} onClose={() => setPanel(null)} title={panel === "supps" ? "Integrazione" : panel === "pdf" ? "PDF del piano e storico" : panel === "notes" ? "Note del nutrizionista"
        : (content.portionTables || []).find(t => `table:${t.key}` === panel)?.title || ""}>
        {panel === "supps" && (
          <div className="ios-group">
            {supplements.map(x => (
              <div key={x.raw} className={`ios-row${x.today ? "" : " muted"}`}>
                <span className="ios-label"><strong>{x.name}{x.schedule === "alternate" ? ` · ${x.today ? "oggi sì" : "oggi no"}` : ""}</strong>
                  <small>{[x.moment, [x.product, x.brand].filter(Boolean).join(" – "), x.instructions].filter(Boolean).join(" · ")}</small></span>
                <span className="ios-value num">{[suppToday[x.name]?.time, x.dose ? formatQty(x.dose) : ""].filter(Boolean).join(" · ")}</span>
                {x.today && suppToday[x.name] && (suppToday[x.name].done ? (
                  <button type="button" className="supp-done" disabled={Boolean(busy) || actor.assisting} onClick={() => markSupp(suppToday[x.name], false)}
                    aria-label={`${x.name} preso: tocca per annullare`}><Check size={14} strokeWidth={3} aria-hidden="true" /></button>
                ) : (
                  <button type="button" className="btn sm" disabled={Boolean(busy) || actor.assisting} onClick={() => markSupp(suppToday[x.name], true)}>
                    <Check size={16} strokeWidth={2.25} aria-hidden="true" />Preso</button>
                ))}
              </div>
            ))}
          </div>
        )}
        {panel === "pdf" && pdfs}
        {panel === "notes" && <div className="stack">{(content.notes || []).map(n => <p key={n} style={{ margin: 0 }}>{n}</p>)}</div>}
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
      </div>
    </section>
  );
}
