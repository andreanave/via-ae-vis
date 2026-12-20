import { useEffect, useState } from "react";
import { Activity, BatteryMedium, CalendarCheck2, Footprints, MessageSquareQuote, Moon, Utensils, ChevronRight, ClipboardList, Dumbbell, HeartPulse, ListTodo, MessageCircle, NotebookPen, Salad, Scale, Send, TriangleAlert, UserRound } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { formatDay, todayIso } from "../../lib/format.js";
import { addDays, formatNumber } from "../../lib/checkinMath.js";
import { FIELD_BY_KEY } from "../../lib/checkinFields.js";
import { DIET_AGE_COLUMNS, ageOf, dietAgeOf, minorText, programSince } from "../../lib/planAge.js";
import { dayStrip, healthFlags, personFacts, scaleAverage, sessionSummary, stripScore, weekNotes, weightSummary } from "../../lib/athleteDashboard.js";

const comma = v => String(v).replace(".", ",");
const signed = v => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${comma(Math.abs(v))}`;
const WEEKDAY = new Intl.DateTimeFormat("it-IT", { weekday: "narrow" });
const dayLetter = iso => WEEKDAY.format(new Date(`${iso}T12:00:00`)).toUpperCase();
const ago = iso => {
  if (!iso) return "";
  const days = Math.round((new Date(`${todayIso()}T12:00:00`) - new Date(`${iso.slice(0, 10)}T12:00:00`)) / 864e5);
  return days <= 0 ? "oggi" : days === 1 ? "ieri" : days < 7 ? `${days} giorni fa` : formatDay(iso.slice(0, 10));
};

// Linea del peso con area sfumata: ultimi 30 giorni, il punto finale in evidenza.
function WeightSpark({ series }) {
  if (series.length < 2) return null;
  const W = 160, H = 44, P = 4;
  const vals = series.map(p => p.value);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const span = hi - lo || 1;
  const pts = series.map((p, i) => [P + (i / (series.length - 1)) * (W - 2 * P), P + (1 - (p.value - lo) / span) * (H - 2 * P)]);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${pts.at(-1)[0].toFixed(1)},${H} L${pts[0][0].toFixed(1)},${H} Z`;
  const [lx, ly] = pts.at(-1);
  return (
    <svg className="ad-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <path className="ad-spark-area" d={area} />
      <path className="ad-spark-line" d={line} />
      <circle className="ad-spark-dot" cx={lx} cy={ly} r="3" />
    </svg>
  );
}

// Sette barrette, una per giorno: seduta fatta piena, saltata tratteggiata.
function SessionBars({ strip }) {
  return (
    <div className="ad-bars" aria-hidden="true">
      {strip.slice(-7).map(d => <span key={d.day} className={`ad-bar ad-bar-${d.workout || "none"}`} />)}
    </div>
  );
}

function Kpi({ icon: Icon, label, value, unit, sub, tone, onClick, children }) {
  return (
    <button type="button" className={`ad-kpi${tone ? ` ${tone}` : ""}`} onClick={onClick}>
      <span className="ad-kpi-head"><Icon size={15} strokeWidth={2} aria-hidden="true" />{label}<ChevronRight size={15} strokeWidth={2} className="ad-kpi-go" aria-hidden="true" /></span>
      <span className="ad-kpi-value num">{value}{unit && <small>{unit}</small>}</span>
      {sub && <span className="ad-kpi-sub">{sub}</span>}
      {children}
    </button>
  );
}

function Card({ icon: Icon, title, action, onAction, className = "", children }) {
  return (
    <section className={`ad-card ${className}`}>
      <header className="ad-card-head">
        <h3><span className="ad-card-icon" aria-hidden="true"><Icon size={15} strokeWidth={2} /></span>{title}</h3>
        {action && <button type="button" className="ad-card-link" onClick={onAction}>{action}<ChevronRight size={14} strokeWidth={2} aria-hidden="true" /></button>}
      </header>
      {children}
    </section>
  );
}

// Panoramica dell'atleta (Nave 19/12): numeri della settimana in alto, poi «chi è», piani attivi, ultimi 14 giorni,
// promemoria e nota. Ogni riquadro porta alla sezione giusta della scheda.
export default function AthleteDashboard({ athlete, link, intake, professionalId, note, onOpen, onIntake, onCounts }) {
  const [data, setData] = useState(null);
  const today = todayIso();
  const modules = link.modules || [];
  const hasTraining = modules.includes("training");
  const hasNutrition = modules.includes("nutrition");
  const hasCheckin = modules.includes("checkin");

  useEffect(() => {
    let active = true;
    const from = addDays(today, -34);
    const rows = q => q.then(r => r.data || []);
    Promise.all([
      rows(supabase.from("daily_entries").select("day, moment, values").eq("athlete_id", athlete.id).gte("day", from).lte("day", today)),
      rows(supabase.from("workout_logs").select("id, performed_on, status, session_name").eq("athlete_id", athlete.id).gte("performed_on", from)),
      rows(supabase.from("weekly_checkins").select("week_end, status, confirmed_at").eq("athlete_id", athlete.id).order("week_end", { ascending: false }).limit(2)),
      supabase.from("messages").select("id", { count: "exact", head: true }).eq("care_link_id", link.id).eq("sender_id", athlete.id).is("read_at", null).then(r => r.count || 0),
      rows(supabase.from("messages").select("body, created_at, sender_id").eq("care_link_id", link.id).order("created_at", { ascending: false }).limit(1)),
      rows(supabase.from("coach_tasks").select("id, title, due_on").eq("professional_id", professionalId).eq("athlete_id", athlete.id).is("done_at", null).order("due_on", { ascending: true, nullsFirst: false }).limit(20)),
      hasTraining ? rows(supabase.from("programs").select("id, name, starts_on, exercises_changed_at, created_at").eq("athlete_id", athlete.id).eq("status", "active").limit(1)) : [],
      hasNutrition ? rows(supabase.from("nutrition_plans").select(`id, title, ${DIET_AGE_COLUMNS}`).eq("athlete_id", athlete.id).eq("status", "active").limit(1)) : [],
    ]).then(([entries, workouts, weeklies, unread, lastMsg, tasks, programs, plans]) => {
      if (!active) return;
      setData({ entries, workouts, weeklies, unread, lastMsg: lastMsg[0] || null, tasks, program: programs[0] || null, plan: plans[0] || null });
      onCounts?.({ unread, tasks: tasks.length });
    }).catch(() => active && setData(false));
    return () => { active = false; };
  }, [athlete.id, link.id, professionalId, today, hasTraining, hasNutrition]); // eslint-disable-line react-hooks/exhaustive-deps

  if (data === null) {
    return <div className="ad-dash ad-loading" aria-busy="true">{[0, 1, 2, 3].map(i => <span key={i} className="ad-skel" />)}</div>;
  }
  if (data === false) return <p className="muted">Non riesco a caricare la panoramica. Riprova tra poco.</p>;

  const weight = weightSummary(data.entries, today);
  const sessions = sessionSummary(data.workouts, today);
  const strip = dayStrip(data.entries, data.workouts, today, 14);
  const constancy = stripScore(strip);
  const avg = key => scaleAverage(data.entries, key, today);
  const minis = [
    ["steps", "Passi", Footprints, ""], ["sleep_hours", "Sonno", Moon, ""], ["diet_adherence", "Aderenza dieta", Utensils, "/10"], ["energy", "Energia", BatteryMedium, "/10"],
  ].map(([key, label, icon, unit]) => ({ key, label, icon, unit, v: avg(key) }));
  const notes = weekNotes(data.entries, FIELD_BY_KEY, today);
  const answers = intake?.status === "done" || intake?.submitted_at ? intake.answers : null;
  const facts = personFacts(answers || {}, today);
  const flags = healthFlags(answers || {});
  const weekly = data.weeklies[0] || null;
  const lastConfirmed = data.weeklies.find(w => w.status === "confirmed") || null;
  const programAge = ageOf(programSince(data.program), today);
  const dietAge = dietAgeOf(data.plan, today);
  const overdue = data.tasks.filter(t => t.due_on && t.due_on < today).length;
  const fromAthlete = data.lastMsg && data.lastMsg.sender_id === athlete.id;
  const goReport = () => onOpen("report");

  return (
    <div className="ad-dash">
      <div className="ad-kpis">
        {hasCheckin && (
          <Kpi icon={Scale} label="Peso" onClick={goReport}
            value={weight.last ? comma(weight.last.value) : "—"} unit={weight.last ? "kg" : ""}
            tone={weight.diff === null ? "" : weight.diff < 0 ? "down" : weight.diff > 0 ? "up" : ""}
            sub={weight.last ? <>{weight.diff !== null && <strong>{signed(weight.diff)} kg </strong>}{weight.diff !== null ? "in una settimana" : `pesato ${ago(weight.last.day)}`}</> : "Nessuna pesata negli ultimi 30 giorni"}>
            <WeightSpark series={weight.series} />
          </Kpi>
        )}
        {hasTraining && (
          <Kpi icon={Dumbbell} label="Sedute" onClick={() => onOpen("allenamento")}
            value={sessions.week} unit="in 7 giorni"
            sub={<>{sessions.month} in 4 settimane{sessions.skipped ? <> · <strong>{sessions.skipped} saltat{sessions.skipped === 1 ? "a" : "e"}</strong></> : ""}</>}>
            <SessionBars strip={strip} />
          </Kpi>
        )}
        {hasCheckin && (
          <Kpi icon={CalendarCheck2} label="Costanza" onClick={goReport}
            value={constancy} unit="su 14 giorni"
            tone={constancy >= 11 ? "good" : constancy <= 5 ? "warn" : ""}
            sub={weekly ? (weekly.status === "confirmed" ? `Report confermato ${ago(weekly.confirmed_at)}` : `Report in corso · ultimo ${lastConfirmed ? ago(lastConfirmed.confirmed_at) : "mai"}`) : "Nessun report ancora"} />
        )}
        <Kpi icon={MessageCircle} label="Chat" onClick={() => onOpen("chat")}
          value={data.unread} unit={data.unread === 1 ? "da leggere" : "da leggere"}
          tone={data.unread ? "accent" : ""}
          sub={data.lastMsg ? `${fromAthlete ? "Ultimo dall'atleta" : "Ultimo tuo"} ${ago(data.lastMsg.created_at)}` : "Nessun messaggio"} />
      </div>

      {hasCheckin && (
        <div className="ad-minis" role="group" aria-label="Medie degli ultimi 7 giorni">
          {minis.map(({ key, label, icon: Icon, unit, v }) => (
            <button key={key} type="button" className="ad-mini-tile" onClick={goReport}>
              <span className="ad-mini-label"><Icon size={14} strokeWidth={2} aria-hidden="true" />{label}</span>
              <span className="ad-mini-value num">{v ? formatNumber(v.value, FIELD_BY_KEY[key]) : "—"}{v && unit && <small>{unit}</small>}</span>
              <span className="ad-mini-sub">{v ? `media di ${v.count} ${v.count === 1 ? "giorno" : "giorni"}` : "nessun dato in 7 giorni"}</span>
            </button>
          ))}
        </div>
      )}

      <div className="ad-grid">
        {hasCheckin && (
          <Card icon={Activity} title="Ultimi 14 giorni" action="Storico report" onAction={goReport} className="ad-wide">
            <div className="ad-strip" role="table" aria-label="Check-in e sedute degli ultimi 14 giorni">
              <div className="ad-strip-row ad-strip-days" role="row">
                <span role="rowheader" />
                {strip.map(d => <span key={d.day} role="columnheader" className={d.day === today ? "today" : ""} title={formatDay(d.day)}>{dayLetter(d.day)}<small>{Number(d.day.slice(8))}</small></span>)}
              </div>
              {[["morning", "Mattino"], ["evening", "Sera"], ...(hasTraining ? [["workout", "Seduta"]] : [])].map(([k, label]) => (
                <div key={k} className="ad-strip-row" role="row">
                  <span role="rowheader">{label}</span>
                  {strip.map(d => {
                    const v = d[k];
                    const cls = k === "workout" ? (v || "free") : v ? "on" : "off";
                    const txt = k === "workout" ? (v === "done" ? "seduta fatta" : v === "skipped" ? "seduta saltata" : "nessuna seduta") : v ? "compilato" : "non compilato";
                    return <span key={d.day} role="cell" className={`ad-dot ad-dot-${cls}`} title={`${formatDay(d.day)}: ${txt}`} aria-label={`${formatDay(d.day)}: ${txt}`} />;
                  })}
                </div>
              ))}
            </div>
          </Card>
        )}

        {hasCheckin && (
          <Card icon={MessageSquareQuote} title="Note della settimana" action="Report" onAction={goReport} className="ad-notes-card">
            {notes.length ? (
              <ul className="ad-notes">
                {notes.slice(0, 8).map((n, i) => (
                  <li key={`${n.day}-${n.moment}-${n.key}-${i}`}>
                    <span className="ad-notes-when">{ago(n.day)} · {n.moment === "morning" ? "mattino" : n.moment === "evening" ? "sera" : "settimana"}</span>
                    <span className="ad-notes-label">{n.label}</span>
                    <p>{n.text}</p>
                  </li>
                ))}
                {notes.length > 8 && <li className="ad-more">e altre {notes.length - 8} nel report</li>}
              </ul>
            ) : <p className="ad-empty">Nessuna nota scritta negli ultimi 7 giorni.</p>}
          </Card>
        )}
        <Card icon={UserRound} title="Chi è" action={intake ? "Anamnesi" : null} onAction={onIntake}>
          {facts.length ? (
            <dl className="ad-facts">
              {facts.map(f => <div key={f.key} className={f.wide ? "wide" : ""}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}
            </dl>
          ) : (
            <p className="ad-empty">{intake ? "Anamnesi ancora da completare." : "Anamnesi non ancora inviata."}</p>
          )}
          {flags.length > 0 && (
            <ul className="ad-flags" aria-label="Da tenere d'occhio">
              {flags.map(f => <li key={f.key}><TriangleAlert size={14} strokeWidth={2} aria-hidden="true" /><span><strong>{f.label}</strong> {f.value}</span></li>)}
            </ul>
          )}
          {flags.length === 0 && answers && (
            <p className="ad-ok"><HeartPulse size={14} strokeWidth={2} aria-hidden="true" />Nessun infortunio o patologia segnalati.</p>
          )}
          {link.started_at && <p className="ad-foot">Lo segui dal {formatDay(link.started_at.slice(0, 10))}</p>}
        </Card>

        {(hasTraining || hasNutrition) && (
          <Card icon={ClipboardList} title="Piani attivi">
            <div className="ad-plans">
              {hasTraining && (
                <button type="button" className="ad-plan" onClick={() => onOpen("allenamento")}>
                  <span className="ad-plan-icon train" aria-hidden="true"><Dumbbell size={18} strokeWidth={1.75} /></span>
                  <span className="ad-plan-text"><strong>{data.program?.name || "Nessuna scheda attiva"}</strong>
                    <small>{data.program ? (programAge ? `Stessi esercizi ${programAge.long}` : "Scheda attiva") : "Crea o attiva una scheda"}</small></span>
                  <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
                </button>
              )}
              {hasNutrition && (
                <button type="button" className="ad-plan" onClick={() => onOpen("nutrizione")}>
                  <span className="ad-plan-icon food" aria-hidden="true"><Salad size={18} strokeWidth={1.75} /></span>
                  <span className="ad-plan-text"><strong>{data.plan?.title || "Nessun piano attivo"}</strong>
                    <small>{data.plan ? (dietAge ? `Stessa dieta ${dietAge.long}${dietAge.minor ? ` · ${minorText(dietAge.minor)}` : ""}` : "Piano attivo") : "Carica o attiva un piano"}</small></span>
                  <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
                </button>
              )}
              {hasTraining && sessions.last && (
                <p className="ad-foot">Ultima seduta: <strong>{sessions.last.session_name || "Seduta"}</strong>, {ago(sessions.last.performed_on)}</p>
              )}
            </div>
          </Card>
        )}

        <Card icon={ListTodo} title="Promemoria" action="Note" onAction={() => onOpen("note")}>
          {data.tasks.length ? (
            <ul className="ad-tasks">
              {data.tasks.slice(0, 4).map(t => (
                <li key={t.id} className={t.due_on && t.due_on < today ? "late" : ""}>
                  <span className="ad-task-dot" aria-hidden="true" />
                  <span className="ad-task-title">{t.title}</span>
                  {t.due_on && <small className="num">{t.due_on < today ? "scaduto " : ""}{formatDay(t.due_on)}</small>}
                </li>
              ))}
              {data.tasks.length > 4 && <li className="ad-more">e altri {data.tasks.length - 4}</li>}
            </ul>
          ) : <p className="ad-empty">Nessun promemoria aperto.</p>}
          {overdue > 0 && <p className="ad-foot warn">{overdue} {overdue === 1 ? "scaduto" : "scaduti"}</p>}
        </Card>

        <Card icon={NotebookPen} title="Nota generale" action={note ? "Modifica" : "Scrivi"} onAction={() => onOpen("note")}>
          {note ? <p className="ad-note">{note}</p> : <p className="ad-empty">Nessuna nota. Solo tu la vedi.</p>}
          {link.telegram_url && (
            <a className="ad-tg" href={link.telegram_url} target="_blank" rel="noopener noreferrer"><Send size={14} strokeWidth={2} aria-hidden="true" />Video su Telegram</a>
          )}
        </Card>

      </div>
    </div>
  );
}
