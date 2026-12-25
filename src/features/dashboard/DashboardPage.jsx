import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChartLine, ChevronRight, PartyPopper, ClipboardCheck, ClipboardList } from "lucide-react";
import Band from "../../ui/Band.jsx";
import { useActor } from "../../lib/assist.jsx";
import { supabase } from "../../lib/supabase.js";
import { todayIso } from "../../lib/format.js";
import { formatDuration } from "../../lib/checkinFields.js";
import { addDays, weekEndFor } from "../../lib/checkinMath.js";
import { dayProgress } from "../../lib/dayReport.js";
import { dailyPoints, weeklySeries, workoutsPerWeek } from "../../lib/progress.js";
import { foodDayState } from "../../lib/foodDay.js";
import { trainingOn, upcomingDays } from "../../lib/trainingRotation.js";
import { loadDueWeekly, loadEntries, loadSettings } from "../checkin/checkinApi.js";
import { loadActivePlan } from "../nutrition/nutritionApi.js";
import { loadDayTimes, loadMealLogs } from "../nutrition/mealLogApi.js";
import { useTrainingData } from "../training/useTrainingData.js";
import { BarChart, LineChart } from "../progress/Charts.jsx";
import { isAlone } from "../../lib/soloState.js";

const fmt = (n, d = 1) => (n === null || n === undefined ? "—" : n.toLocaleString("it-IT", { minimumFractionDigits: d, maximumFractionDigits: d }));
const shortDay = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { day: "numeric", month: "short" });
const dow = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { weekday: "narrow" });
const WEEKS = 8;

// Un pallino della griglia della settimana: pieno, mezzo, vuoto, saltato o niente in programma.
function Dot({ state, label }) {
  return <span className={`dash-dot is-${state}`} role="img" aria-label={label} title={label} />;
}

// Dashboard dell'atleta (Nave 6/12: "la schermata in più rispetto al check-in"): la settimana in un colpo d'occhio,
// con allenamenti, pasti e check-in giorno per giorno, i numeri principali e i grafici delle ultime settimane.
export default function DashboardPage() {
  const actor = useActor();
  const training = useTrainingData(actor.id);
  const [data, setData] = useState(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const today = todayIso();
      const config = await loadSettings(actor.id).catch(() => null);
      const weekEnd = weekEndFor(today, config?.weekday ?? 0);
      // La settimana del calendario, da lunedì a domenica (il check settimanale resta sul suo giorno di consegna).
      const start = addDays(today, -((new Date(`${today}T12:00:00`).getDay() + 6) % 7));
      const from = addDays(today, -7 * WEEKS);
      const [entries, workouts, plan, logs, weekly, times] = await Promise.all([
        loadEntries(actor.id, from, today).catch(() => []),
        supabase.from("workout_logs").select("id, performed_on, status").eq("athlete_id", actor.id).gte("performed_on", from).then(r => r.data || []),
        loadActivePlan(actor.id).catch(() => null),
        loadMealLogs(actor.id, start, addDays(start, 6)).catch(() => []),
        loadDueWeekly(actor.id, config).catch(() => ({ show: false })),
        loadDayTimes(actor.id).catch(() => ({})),
      ]);
      // Settimanale da inviare (Nave 13/12): dalla sera dell'ultimo giorno finché non è inviato; altrimenti la consegna prossima.
      const due = weekly;
      if (active) setData({ today, config, weekEnd: due?.show ? due.end : weekEnd, start, entries, workouts, plan, logs, weekly: due?.show ? due.weekly : null, due, times });
    })().catch(() => active && setData({ failed: true }));
    return () => { active = false; };
  }, [actor.id]);

  const view = useMemo(() => {
    if (!data || data.failed) return null;
    const { today, config, start, entries, workouts, plan, logs, times } = data;
    const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
    const program = training.program;
    const overrides = training.overrides || [];
    const tdays = program ? upcomingDays({ from: start, days: 7, program, sessions: program.sessions || [], logs: training.workouts || [], overrides }) : [];
    const rows = days.map(day => {
      const future = day > today;
      // Allenamento: fatto, saltato, in programma o riposo.
      const t = tdays.find(x => x.day === day);
      const doneHere = workouts.some(w => w.performed_on === day && w.status === "done");
      const skippedHere = workouts.some(w => w.performed_on === day && w.status === "skipped");
      const train = doneHere ? "full" : skippedHere ? "skip" : !t || t.kind === "rest" ? "none" : future || day === today ? "todo" : "skip";
      // Pasti: i pasti non segnati si danno per fatti dall'orario; oggi conta quelli già fatti.
      const { food, planned, skipped, done } = foodDayState({ day, today, content: plan?.content, overrides, logs, times });
      // Check-in: mattino e sera con le voci obbligatorie.
      const r = entries.filter(e => e.day === day);
      const td = trainingOn(day, training);
      const m = config ? dayProgress(config, r, "morning", td) : null, e = config ? dayProgress(config, r, "evening", td) : null;
      const parts = [m, e].filter(p => p && p.total > 0);
      const okParts = parts.filter(p => p.done).length;
      const check = !parts.length ? "none" : okParts === parts.length ? "full" : okParts ? "half" : future || day === today ? "todo" : "skip";
      return { day, train, food, check, planned, skipped, done };
    });
    const doneTrain = rows.filter(r => r.train === "full").length;
    const plannedTrain = rows.filter(r => r.train !== "none").length;
    const opts = { today, weekday: config?.weekday ?? 0, weeks: WEEKS };
    const weight = weeklySeries(entries, "weight", opts);
    const steps = weeklySeries(entries, "steps", opts);
    const sleep = weeklySeries(entries, "sleep_hours", opts);
    const perWeek = workoutsPerWeek(workouts, opts);
    const lastWeight = dailyPoints(entries, "weight").at(-1) || null;
    const wNow = weight.at(-1)?.value ?? null, wPrev = weight.at(-2)?.value ?? null;
    const checkDays = rows.filter(r => r.day <= today && r.check !== "none");
    return {
      days, rows, doneTrain, plannedTrain, weight, perWeek, lastWeight,
      wDelta: wNow !== null && wPrev !== null ? wNow - wPrev : null,
      steps: steps.at(-1), sleep: sleep.at(-1),
      adherence: weeklySeries(entries, "diet_adherence", opts).at(-1), hunger: weeklySeries(entries, "hunger", opts).at(-1),
      checkOk: checkDays.filter(r => r.check === "full").length, checkTotal: checkDays.length,
      rawWeight: dailyPoints(entries, "weight").filter(p => p.day >= addDays(today, -7 * WEEKS)).map(p => ({ x: p.day, value: p.value })),
      hasTraining: !!program, hasFood: !!plan?.content, hasCheck: !!config,
    };
  }, [data, training.program, training.workouts, training.overrides, training.loading]);

  const head = <Band eyebrow={data?.start ? `Settimana ${shortDay(data.start)} – ${shortDay(addDays(data.start, 6))}` : "La tua settimana"} title="Dashboard" />;
  if (!data) return <section className="hf-page dash-page">{head}<div className="hf-cards"><div className="hf-card"><p className="muted" style={{ margin: 0 }}>Caricamento…</p></div></div></section>;
  if (!view) return <section className="hf-page dash-page">{head}<div className="hf-cards"><div className="hf-card"><p style={{ margin: 0 }}>Non riesco a leggere i dati: controlla la connessione e riprova.</p></div></div></section>;

  const weeklyDone = data.weekly?.status === "confirmed";
  const dueLabel = data.due?.late ? "adesso, la settimana è finita" : data.weekEnd === data.today ? (data.due?.show ? "stasera" : "stasera dalle 17") : new Date(`${data.weekEnd}T12:00:00`).toLocaleDateString("it-IT", { weekday: "long" }) + " sera";
  const lines = [
    view.hasTraining && ["train", "Allenamento", r => ({ full: "fatto", skip: "saltato", todo: "in programma", none: "riposo" })[r.train]],
    view.hasFood && ["food", "Pasti", r => ({ full: "come da piano", half: r.skipped ? `${r.skipped} saltati` : `${r.done} di ${r.planned} fatti`, skip: "saltati", todo: "da fare", none: "—" })[r.food]],
    view.hasCheck && ["check", "Check-in", r => ({ full: "fatto", half: "a metà", skip: "mancante", todo: "da fare", none: "—" })[r.check]],
  ].filter(Boolean);

  return (
    <section className="hf-page dash-page">
      {head}
      <div className="hf-cards">
        {lines.length > 0 && (
          <section className="hf-card dash-week" aria-labelledby="dash-week">
            <h2 id="dash-week" className="eyebrow-title">La settimana</h2>
            <div className="dash-grid" role="table" aria-label="La settimana giorno per giorno">
              <div role="row" className="dash-grid-row dash-grid-head">
                <span role="columnheader" />
                {view.days.map(d => <span key={d} role="columnheader" className={d === data.today ? "is-today" : ""}>{d === data.today ? "Oggi" : dow(d)}<small className="num">{new Date(`${d}T12:00:00`).getDate()}</small></span>)}
              </div>
              {lines.map(([key, title, say]) => (
                <div key={key} role="row" className="dash-grid-row">
                  <span role="rowheader">{title}</span>
                  {view.rows.map(r => <span key={r.day} role="cell" className={r.day === data.today ? "is-today" : ""}><Dot state={r[key]} label={`${shortDay(r.day)}: ${say(r)}`} /></span>)}
                </div>
              ))}
            </div>
            <div className="dash-legend" aria-hidden="true">
              <span><Dot state="full" />fatto</span><span><Dot state="half" />in parte</span><span><Dot state="skip" />saltato</span><span><Dot state="todo" />da fare</span>
            </div>
          </section>
        )}

        <section className="dash-kpis" aria-label="Numeri della settimana">
          {view.hasTraining && <div className="hf-card dash-kpi"><small>Allenamenti</small><strong className="num">{view.doneTrain}<span>/{view.plannedTrain}</span></strong><small className="muted">questa settimana</small></div>}
          <div className="hf-card dash-kpi"><small>Peso</small><strong className="num">{view.lastWeight ? fmt(view.lastWeight.value) : "—"}<span> kg</span></strong>
            <small className={`muted${view.wDelta !== null && view.wDelta < 0 ? " good" : ""}`}>{view.wDelta !== null ? `${view.wDelta > 0 ? "+" : ""}${fmt(view.wDelta)} kg di media` : view.lastWeight ? `il ${shortDay(view.lastWeight.day)}` : "nessuna pesata"}</small></div>
          {/* Solo alimentazione (Nave 24/12): al posto di passi e sonno, che non si chiedono, aderenza e fame. */}
          {data.config?.short && [["Aderenza", view.adherence], ["Fame", view.hunger]].map(([name, w]) => (
            <div key={name} className="hf-card dash-kpi"><small>{name}</small><strong className="num">{fmt(w?.value)}{w?.value != null && <span>/10</span>}</strong><small className="muted">media settimana</small></div>
          ))}
          {(!data.config?.short || view.steps?.value != null) && <div className="hf-card dash-kpi"><small>Passi</small><strong className="num">{view.steps?.value != null ? Math.round(view.steps.value).toLocaleString("it-IT", { useGrouping: "always" }) : "—"}</strong><small className="muted">media al giorno</small></div>}
          {(!data.config?.short || view.sleep?.value != null) && <div className="hf-card dash-kpi"><small>Sonno</small><strong className="num">{view.sleep?.value != null ? formatDuration(view.sleep.value) : "—"}</strong><small className="muted">media a notte</small></div>}
        </section>

        {view.hasCheck && (
          <nav className="hf-card" aria-label="Check-in">
            <ul className="hf-rows">
              <li><Link to={`/settimanale?settimana=${data.weekEnd}`} className="hf-row">
                <span className="hf-head-icon" aria-hidden="true"><ClipboardCheck size={16} strokeWidth={2} /></span>
                <span className="hf-row-text"><strong>Check settimanale</strong><small className="muted">{weeklyDone ? (isAlone() ? "Completato" : "Inviato al coach") : isAlone() ? `Da chiudere ${dueLabel}` : data.weekly?.status === "draft" ? `Bozza iniziata · da inviare ${dueLabel}` : `Da inviare ${dueLabel}`}</small></span>
                <ChevronRight size={18} strokeWidth={2} className="ios-chev" aria-hidden="true" />
              </Link></li>
              <li><Link to="/report" className="hf-row">
                <span className="hf-head-icon" aria-hidden="true"><ClipboardList size={16} strokeWidth={2} /></span>
                <span className="hf-row-text"><strong>Check-in giornalieri</strong><small className="muted num">{view.checkOk} di {view.checkTotal} giorni completi</small></span>
                <ChevronRight size={18} strokeWidth={2} className="ios-chev" aria-hidden="true" />
              </Link></li>
            </ul>
          </nav>
        )}

        <section className="hf-card" aria-labelledby="dash-weight">
          <h2 id="dash-weight" className="eyebrow-title">Peso · ultime {WEEKS} settimane</h2>
          <LineChart points={view.weight.map(p => ({ x: p.weekEnd, value: p.value }))} raw={view.rawWeight} unit=" kg" label="Peso medio per settimana" />
        </section>

        {view.hasTraining && (
          <section className="hf-card" aria-labelledby="dash-train">
            <h2 id="dash-train" className="eyebrow-title">Allenamenti fatti per settimana</h2>
            <BarChart bars={view.perWeek.map(w => ({ x: w.weekEnd, value: w.done, note: w.skipped ? `${w.skipped} saltati` : "" }))} label="Allenamenti per settimana" />
          </section>
        )}

        <nav className="hf-card" aria-label="Andamento">
          <ul className="hf-rows">
            <li><Link to="/andamento" className="hf-row">
              <span className="hf-head-icon" aria-hidden="true"><ChartLine size={16} strokeWidth={2} /></span>
              <span className="hf-row-text"><strong>Tutto l'andamento</strong><small className="muted">{view.hasTraining ? "Peso, sonno, passi e carichi" : "Peso, aderenza e il resto"}, mese per mese</small></span>
              <ChevronRight size={18} strokeWidth={2} className="ios-chev" aria-hidden="true" />
            </Link></li>
            <li><Link to="/anno" className="hf-row">
              <span className="hf-head-icon" aria-hidden="true"><PartyPopper size={16} strokeWidth={2} /></span>
              <span className="hf-row-text"><strong>Il tuo anno</strong><small className="muted">Il riepilogo da sfogliare e condividere</small></span>
              <ChevronRight size={18} strokeWidth={2} className="ios-chev" aria-hidden="true" />
            </Link></li>
          </ul>
        </nav>
      </div>
    </section>
  );
}
