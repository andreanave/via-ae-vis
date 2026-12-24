import { useCallback, useEffect, useMemo, useState } from "react";
import Avatar from "../../ui/Avatar.jsx";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlarmClock, CalendarClock, CalendarDays, CalendarPlus, ChartColumn, ChevronLeft, ChevronRight, ListPlus, ListTodo,
  MessageCircle, NotebookPen, Plus, Repeat, Search, StickyNote, UserRound, UtensilsCrossed, Video, Wallet,
} from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { formatDay, initials, todayIso } from "../../lib/format.js";
import {
  localDay, monthGrid, occurrences, postponeOptions, REPEAT_LABEL, shiftDay, shiftMonth, TASK_KINDS, taskDays, timeOf, weekStart,
} from "../../lib/agenda.js";
import { useCoachAthletes } from "./AthleteList.jsx";
import TaskList from "./TaskList.jsx";
import AgendaGrid from "./AgendaGrid.jsx";
import Band from "../../ui/Band.jsx";
import { useDesk } from "../../ui/desk/useDesk.js";
import Menu from "../../ui/Menu.jsx";
import Sheet from "../../ui/Sheet.jsx";

const REMIND = [["", "Nessun promemoria"], ["15", "15 minuti prima"], ["60", "1 ora prima"], ["1440", "Il giorno prima"]];
const REPEAT = [["", "Non si ripete"], ["weekly", "Ogni settimana"], ["biweekly", "Ogni due settimane"], ["monthly", "Ogni mese"]];
const VIEWS = [["giorno", "Giorno"], ["settimana", "Settimana"], ["mese", "Mese"]];
const KIND_ICON = { task: ListTodo, payment: Wallet, nutrition: UtensilsCrossed, note: StickyNote };
const KIND_LABEL = Object.fromEntries(TASK_KINDS);
const ORIGIN = {
  video: { icon: Video, to: id => `/atleti/${id}?sezione=chat`, text: n => `${n} video da guardare` },
  chat: { icon: MessageCircle, to: id => `/atleti/${id}?sezione=chat`, text: n => `${n} ${n === 1 ? "messaggio" : "messaggi"}` },
  note: { icon: NotebookPen, to: id => `/atleti/${id}`, text: n => `${n} ${n === 1 ? "nota" : "note"} da leggere` },
  report: { icon: ChartColumn, to: id => `/atleti/${id}`, text: () => "report completo" },
};
const openTasks = n => `${n} ${n === 1 ? "attività aperta" : "attività aperte"}`;
const dayTitle = day => new Date(`${day}T12:00:00`).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
const monthTitle = day => new Date(`${day}T12:00:00`).toLocaleDateString("it-IT", { month: "long", year: "numeric" });
const weekdayShort = day => new Date(`${day}T12:00:00`).toLocaleDateString("it-IT", { weekday: "short" });
const localInput = t => { const d = new Date(t); return { day: localDay(d), time: d.toTimeString().slice(0, 5) }; };
const scrollTo = id => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

// Agenda del coach (Consegna 2/12, "Agenda del coach · disposizione da provare"):
// in testa il prossimo appuntamento con tre contatori (scadute, oggi, messaggi) e gli accessi rapidi;
// poi attività scadute con Completa e Posticipa, il calendario (giorno, settimana, mese), le prossime scadenze
// a sette giorni; accanto gli atleti da seguire, con ogni motivo che apre la sezione giusta.
export default function Agenda() {
  const actor = useActor();
  const readOnly = actor.assisting;
  const navigate = useNavigate();
  const today = todayIso();
  const [params, setParams] = useSearchParams();
  const day = params.get("giorno") || today;
  // Sul computer e sul tablet si parte dalla settimana, sul telefono dal giorno.
  const phone = useDesk() === "phone";
  const baseView = phone ? "giorno" : "settimana";
  const view = params.get("vista") || baseView;
  const [rows, setRows] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [error, setError] = useState("");
  const [form, setForm] = useState(null);
  const [taskForm, setTaskForm] = useState(null);
  const [postpone, setPostpone] = useState(null);
  const [search, setSearch] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const { athletes } = useCoachAthletes(actor.id);
  const names = useMemo(() => Object.fromEntries((athletes || []).map(a => [a.id, a.full_name])), [athletes]);

  const load = useCallback(async () => {
    const [a, t] = await Promise.all([
      supabase.from("appointments").select("*").eq("professional_id", actor.id).order("starts_at"),
      supabase.from("coach_tasks").select("*").eq("professional_id", actor.id).is("done_at", null).order("due_on"),
    ]);
    if (a.error || t.error) setError("Non riesco a caricare l'agenda.");
    setRows(a.data || []); setTasks(t.data || []);
  }, [actor.id]);
  useEffect(() => { load(); }, [load]);

  const set = (patch, replace = true) => {
    const next = { giorno: day, vista: view, ...patch };
    const p = {};
    if (next.giorno !== today) p.giorno = next.giorno;
    if (next.vista !== baseView) p.vista = next.vista;
    setParams(p, { replace });
  };

  // Apertura da una notifica: /agenda?a=id porta al giorno dell'appuntamento.
  useEffect(() => {
    const id = params.get("a");
    const r = id && rows?.find(x => x.id === id);
    if (r) setParams({ giorno: localDay(r.starts_at) }, { replace: true });
  }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps

  // Intervallo da espandere: quello della vista più i prossimi sette giorni da oggi.
  const range = useMemo(() => {
    const grid = view === "mese" ? monthGrid(day) : view === "settimana" ? [weekStart(day), shiftDay(weekStart(day), 6)] : [day, day];
    const from = [grid[0], today].sort()[0];
    const to = [grid[grid.length - 1], shiftDay(today, 8)].sort().at(-1);
    return { from, to, grid };
  }, [view, day, today]);
  const occ = useMemo(() => (rows ? occurrences(rows, `${range.from}T00:00:00`, `${shiftDay(range.to, 1)}T00:00:00`) : []), [rows, range]);
  const byDay = useMemo(() => {
    const m = {};
    for (const o of occ) (m[localDay(o.start)] ||= { appts: [], tasks: [] }).appts.push(o);
    for (const t of tasks) for (const { day: d, planned } of taskDays(t, range.from, range.to)) {
      if (d < today && !planned) continue; // le scadute stanno in cima
      (m[d] ||= { appts: [], tasks: [] }).tasks.push({ ...t, planned });
    }
    return m;
  }, [occ, tasks, range, today]);
  const on = d => byDay[d] || { appts: [], tasks: [] };

  const overdue = tasks.filter(t => t.due_on && t.due_on < today);
  const next = rows ? occurrences(rows, new Date().toISOString(), `${shiftDay(today, 90)}T00:00:00`)[0] : null;
  const todayAppts = on(today).appts.length;
  const unreadChats = (athletes || []).reduce((n, a) => n + (a.attention?.origins?.find(o => o.key === "chat")?.count || 0), 0);
  const follow = (athletes || []).filter(a => a.attention?.origins?.length || a.pending > 0).slice(0, 12);

  const complete = async id => {
    setTasks(cur => cur.filter(t => t.id !== id));
    const { error: err } = await supabase.from("coach_tasks").update({ done_at: new Date().toISOString() }).eq("id", id);
    if (err) setError("Non riesco a segnarla come fatta.");
    load();
  };
  const moveTask = async (id, due) => {
    setPostpone(null);
    const { error: err } = await supabase.from("coach_tasks").update({ due_on: due }).eq("id", id);
    if (err) setError("Non riesco a posticipare."); load();
  };

  const openNew = (d = day, time = "18:00") => setForm({ title: "", athlete_id: "", day: d, time, duration_min: 30, remind_min: "60", repeat: "", shared: false, notes: "" });
  const openTask = (d = day) => setTaskForm({ title: "", athlete_id: "", due_on: d, kind: "task", repeat: "", next_check: false });
  const openEdit = o => {
    if (readOnly) return;
    const { day: d, time } = localInput(o.start);
    setForm({ ...o, athlete_id: o.athlete_id || "", day: d, time, remind_min: o.remind_min == null ? "" : String(o.remind_min), repeat: o.repeat || "", scope: o.seriesId && !o.series_id ? "one" : "all" });
  };

  const TaskRow = ({ t, showDue }) => {
    const Icon = KIND_ICON[t.kind] || ListTodo;
    return (
      <li className={`task agenda-task${t.planned ? " planned" : ""}`}>
        {!readOnly && !t.planned && <input type="checkbox" className="check" aria-label={`Completa: ${t.title}`} onChange={() => complete(t.id)} />}
        <span className={`kind-icon ${t.kind || "task"}`} title={KIND_LABEL[t.kind]} aria-hidden="true"><Icon size={16} strokeWidth={1.75} /></span>
        <span className="task-text">
          <span>{t.title}</span>
          <small className="muted">
            {[t.athlete_id && (names[t.athlete_id] || "Atleta"), t.kind !== "task" && KIND_LABEL[t.kind], t.repeat && REPEAT_LABEL[t.repeat],
              t.planned && "prevista", showDue && t.due_on && formatDay(t.due_on)].filter(Boolean).join(" · ")}
          </small>
        </span>
        {t.next_check && <span className="pill-tag">al check</span>}
        {!readOnly && !t.planned && <button type="button" className="btn ghost sm" onClick={() => setPostpone(t)}>Posticipa</button>}
      </li>
    );
  };
  const ApptRow = ({ o, compact }) => (
    <li>
      <button type="button" className={`appt${o.shared ? " shared" : ""}${compact ? " compact" : ""}`} onClick={() => openEdit(o)}>
        <span className="num appt-time">{timeOf(o.start)}</span>
        <span className="appt-main">
          <strong>{o.title}</strong>
          {!compact && (
            <small className="muted">
              {[o.athlete_id && (names[o.athlete_id] || "Atleta"), `${o.duration_min} min`, o.shared && "condiviso con l'atleta"].filter(Boolean).join(" · ")}
            </small>
          )}
        </span>
        {o.seriesId && <Repeat size={15} strokeWidth={1.5} aria-label="Si ripete" />}
      </button>
    </li>
  );
  const DayItems = ({ d, compact }) => {
    const { appts, tasks: ts } = on(d);
    if (!appts.length && !ts.length) return compact ? null : <p className="muted empty-day">Niente in programma.</p>;
    return (
      <>
        {appts.length > 0 && <ul className="appts">{appts.map(o => <ApptRow key={`${o.id}${o.start}`} o={o} compact={compact} />)}</ul>}
        {ts.length > 0 && <ul className="lines agenda-tasks">{ts.map(t => <TaskRow key={`${t.id}${t.planned ? d : ""}`} t={t} />)}</ul>}
      </>
    );
  };

  const step = n => set({ giorno: view === "mese" ? shiftMonth(day, n) : shiftDay(day, view === "settimana" ? 7 * n : n) });
  const title = view === "mese" ? monthTitle(day)
    : view === "settimana" ? `${formatDay(weekStart(day))} – ${formatDay(shiftDay(weekStart(day), 6))}`
      : `${day === today ? "Oggi · " : ""}${dayTitle(day)}`;
  const upcoming = Array.from({ length: 7 }, (_, i) => shiftDay(today, i + 1));

  const latePanel = overdue.length > 0 && (
            <section id="ag-late" className="panel agenda-late" aria-labelledby="ag-late-t">
              <h2 id="ag-late-t" className="panel-title"><AlarmClock size={18} strokeWidth={1.75} aria-hidden="true" />Attività scadute <span className="num">{overdue.length}</span></h2>
              <ul className="lines">{overdue.map(t => {
                const Icon = KIND_ICON[t.kind] || ListTodo;
                return (
                  <li key={t.id} className="task agenda-task">
                    {!readOnly && !phone && <input type="checkbox" className="check" checked={false} aria-label={`Completa: ${t.title}`} title="Completa" onChange={() => complete(t.id)} />}
                    <span className={`kind-icon ${t.kind || "task"}`} aria-hidden="true"><Icon size={16} strokeWidth={1.75} /></span>
                    <span className="task-text"><span>{t.title}</span>
                      <small className="muted">{[t.athlete_id && (names[t.athlete_id] || "Atleta"), KIND_LABEL[t.kind] !== "Attività" && KIND_LABEL[t.kind]].filter(Boolean).join(" · ")}</small></span>
                    <span className="num due late">{formatDay(t.due_on)}</span>
                    {!readOnly && phone && <>
                      <button type="button" className="btn secondary sm" onClick={() => complete(t.id)}>Completa</button>
                      <button type="button" className="btn ghost sm" onClick={() => setPostpone(t)}>Posticipa</button>
                    </>}
                    {!readOnly && !phone && (
                      <button type="button" className="icon-btn" aria-label={`Posticipa: ${t.title}`} title="Posticipa" onClick={() => setPostpone(t)}><CalendarClock size={18} strokeWidth={1.6} aria-hidden="true" /></button>
                    )}
                  </li>
                );
              })}</ul>
            </section>
          );

  return (
    <div className="agenda">
      {phone ? (<>
      <section className="agenda-hero" aria-label="Oggi">
        <div className="agenda-next">
          <Link to="/" className="hf-back"><ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />Atleti</Link>
          <span className="eyebrow">{dayTitle(today)}</span>
          {next ? (
            <>
              <h1>{next.title}</h1>
              <p className="agenda-next-when">
                <CalendarClock size={18} strokeWidth={1.5} aria-hidden="true" />
                <span><span className="num">{timeOf(next.start)}</span> · {localDay(next.start) === today ? "oggi" : dayTitle(localDay(next.start))}
                  {next.athlete_id && <> · {names[next.athlete_id] || "Atleta"}</>}</span>
              </p>
              <div className="agenda-next-actions">
                {!readOnly && <button type="button" className="btn on-hero" onClick={() => openEdit(next)}>Apri l'appuntamento</button>}
                {next.athlete_id && <Link className="btn ghost on-hero" to={`/atleti/${next.athlete_id}`}><UserRound strokeWidth={1.5} aria-hidden="true" />Scheda per il check</Link>}
              </div>
            </>
          ) : <h1>Nessun appuntamento in arrivo</h1>}
        </div>
        <div className="agenda-counters">
          <button type="button" className={`counter${overdue.length ? " alert" : ""}`} onClick={() => scrollTo("ag-late")} disabled={!overdue.length}>
            <span className="num counter-n">{overdue.length}</span><span>Attività scadute</span>
          </button>
          <button type="button" className="counter" onClick={() => { set({ giorno: today, vista: "giorno" }); scrollTo("ag-cal"); }}>
            <span className="num counter-n">{todayAppts}</span><span>Appuntamenti oggi</span>
          </button>
          <Link className="counter" to="/messaggi">
            <span className="num counter-n">{unreadChats}</span><span>Messaggi da leggere</span>
          </Link>
        </div>
      </section>

      <div className="agenda-quick">
        <button type="button" className="search-pill as-button" onClick={() => setSearch("")}><Search size={18} strokeWidth={1.5} aria-hidden="true" />Cerca atleta</button>
        {!readOnly && <button type="button" className="btn" onClick={() => openNew()}><CalendarPlus strokeWidth={1.5} aria-hidden="true" /><span className="wide-only">Nuovo appuntamento</span><span className="narrow-only">Appuntamento</span></button>}
        {!readOnly && <button type="button" className="btn ghost" onClick={() => openTask()}><ListPlus strokeWidth={1.5} aria-hidden="true" /><span className="wide-only">Nuova attività</span><span className="narrow-only">Attività</span></button>}
      </div>
      </>) : (
        <Band eyebrow={dayTitle(today)} title="Agenda"
          sub={next ? <>Prossimo: <button type="button" className="btn link inline" onClick={() => openEdit(next)}>{next.title}</button>, {localDay(next.start) === today ? "oggi" : dayTitle(localDay(next.start))} alle {timeOf(next.start)}{next.athlete_id && <> con <Link to={`/atleti/${next.athlete_id}`}>{names[next.athlete_id] || "Atleta"}</Link></>}</> : "Nessun appuntamento in arrivo."}
          actions={!readOnly && (
            <Menu label="Nuovo" buttonClass="btn primary" items={[
              { label: "Appuntamento", hint: "Con giorno e ora", icon: CalendarPlus, onSelect: () => openNew() },
              { label: "Attività", hint: "Una cosa da fare, anche senza scadenza", icon: ListPlus, onSelect: () => openTask() },
            ]}><Plus strokeWidth={1.75} aria-hidden="true" />Nuovo</Menu>
          )} />
      )}
      {error && <div className="notice error" role="alert">{error}</div>}

      <div className="agenda-split">
        <section className="stack agenda-main">
          {phone && latePanel}

          <section id="ag-cal" className="panel agenda-cal" aria-labelledby="ag-cal-t">
            <div className="cal-head">
              <div className="seg" role="tablist" aria-label="Vista">
                {VIEWS.map(([k, l]) => <button key={k} type="button" role="tab" className="seg-btn" aria-selected={view === k} onClick={() => set({ vista: k })}>{l}</button>)}
              </div>
              <div className="cal-nav">
                <button type="button" className="icon-btn" aria-label="Indietro" onClick={() => step(-1)}><ChevronLeft strokeWidth={1.5} /></button>
                <h2 id="ag-cal-t" className="panel-title">{title}</h2>
                <button type="button" className="icon-btn" aria-label="Avanti" onClick={() => step(1)}><ChevronRight strokeWidth={1.5} /></button>
                {day !== today && <button type="button" className="btn ghost sm" onClick={() => set({ giorno: today })}>Oggi</button>}
              </div>
            </div>
            {rows === null && <p className="muted">Caricamento…</p>}

            {rows && phone && view === "giorno" && <div className="cal-day"><DayItems d={day} /></div>}

            {rows && phone && view === "settimana" && (
              <div className="cal-week">
                {Array.from({ length: 7 }, (_, i) => shiftDay(weekStart(day), i)).map(d => (
                  <div key={d} className={`cal-week-day${d === today ? " today" : ""}`}>
                    <button type="button" className="cal-week-head" onClick={() => set({ giorno: d, vista: "giorno" })}>
                      <span>{weekdayShort(d)}</span><span className="num">{Number(d.slice(8))}</span>
                    </button>
                    <DayItems d={d} compact />
                  </div>
                ))}
              </div>
            )}

            {rows && !phone && view !== "mese" && (
              <AgendaGrid days={view === "giorno" ? [day] : Array.from({ length: 7 }, (_, i) => shiftDay(weekStart(day), i))}
                on={on} today={today} names={names} readOnly={readOnly} onSlot={openNew} onAppt={openEdit}
                onDay={d => set({ giorno: d, vista: "giorno" })}
                renderTasks={(d, ts) => ts.map(t => (
                  <label key={`${t.id}${t.planned ? d : ""}`} className={`ag-task${t.planned ? " planned" : ""}`} title={[t.title, names[t.athlete_id], t.planned && "prevista"].filter(Boolean).join(" · ")}>
                    {!readOnly && !t.planned && <input type="checkbox" checked={false} onChange={() => complete(t.id)} aria-label={`Completa: ${t.title}`} />}
                    <span>{t.title}</span>
                  </label>
                ))} />
            )}

            {rows && view === "mese" && (
              <div className="cal-month" role="grid" aria-label={monthTitle(day)}>
                {["lun", "mar", "mer", "gio", "ven", "sab", "dom"].map(w => <span key={w} className="cal-dow" role="columnheader">{w}</span>)}
                {range.grid.map(d => {
                  const { appts, tasks: ts } = on(d);
                  const items = [...appts.map(o => ({ k: `${o.id}${o.start}`, t: `${timeOf(o.start)} ${o.title}`, c: "a" })),
                    ...ts.map(t => ({ k: `${t.id}${d}`, t: t.title, c: `t ${t.kind}` }))];
                  return (
                    <button key={d} type="button" role="gridcell"
                      className={`cal-cell${d.slice(0, 7) !== day.slice(0, 7) ? " out" : ""}${d === today ? " today" : ""}${d === day ? " sel" : ""}`}
                      aria-label={`${dayTitle(d)}: ${items.length ? `${items.length} impegni` : "libero"}`}
                      onClick={() => set({ giorno: d, vista: "giorno" })}>
                      <span className="num cal-n">{Number(d.slice(8))}</span>
                      {items.slice(0, 3).map(x => <span key={x.k} className={`cal-chip ${x.c}`}>{x.t}</span>)}
                      {items.length > 3 && <span className="cal-more num">+{items.length - 3}</span>}
                      {items.length > 0 && <span className="cal-dots" aria-hidden="true">{items.slice(0, 4).map(x => <i key={x.k} className={x.c} />)}</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {phone && <section className="panel" aria-labelledby="ag-next">
            <div className="section-head">
              <h2 id="ag-next" className="panel-title">Prossimi 7 giorni</h2>
              <button type="button" className="btn link" onClick={() => { set({ vista: "mese", giorno: today }); scrollTo("ag-cal"); }}>
                <CalendarDays size={16} strokeWidth={1.5} aria-hidden="true" />Calendario</button>
            </div>
            {upcoming.every(d => !on(d).appts.length && !on(d).tasks.length) && <p className="muted">Nessun impegno nei prossimi sette giorni.</p>}
            {upcoming.map(d => {
              const { appts, tasks: ts } = on(d);
              if (!appts.length && !ts.length) return null;
              return (
                <div key={d} className="agenda-day">
                  <button type="button" className="agenda-day-head" onClick={() => set({ giorno: d, vista: "giorno" })}>
                    <span className="num">{Number(d.slice(8))}</span><span>{weekdayShort(d)}</span>
                  </button>
                  <div className="agenda-day-items">
                    {appts.length > 0 && <ul className="appts">{appts.map(o => <ApptRow key={`${o.id}${o.start}`} o={o} />)}</ul>}
                    {ts.length > 0 && <ul className="lines agenda-tasks">{ts.map(t => <TaskRow key={`${t.id}${d}`} t={t} />)}</ul>}
                  </div>
                </div>
              );
            })}
          </section>}

          <button type="button" className="btn link" aria-expanded={showAll} onClick={() => setShowAll(!showAll)} style={{ justifySelf: "start" }}>
            {showAll ? "Nascondi tutte le attività" : "Tutte le attività aperte, anche senza scadenza"}
          </button>
          {showAll && <TaskList professionalId={actor.id} athleteNames={names} readOnly={readOnly} />}
        </section>

        <aside className="agenda-side" aria-labelledby="ag-follow">
          {!phone && latePanel}
          <h2 id="ag-follow" className="panel-title">Atleti da seguire</h2>
          {athletes === null && <p className="muted">Caricamento…</p>}
          {athletes && follow.length === 0 && <p className="muted">Nessuno ha bisogno di te adesso.</p>}
          <ul className="follow-list">
            {follow.map(a => (
              <li key={a.id}>
                <Link to={`/atleti/${a.id}`} className="follow-name">
                  <Avatar id={a.id} name={a.full_name} className="avatar sm" /><span>{a.full_name || "Atleta"}</span>
                </Link>
                <div className="follow-reasons">
                  {(a.attention?.origins || []).map(o => {
                    const O = ORIGIN[o.key]; if (!O) return null; const Icon = O.icon;
                    return (
                      <Link key={o.key} to={O.to(a.id)} className={`reason ${o.key}`} title={O.text(o.count)} aria-label={O.text(o.count)}>
                        <Icon size={14} strokeWidth={1.75} aria-hidden="true" />{phone ? O.text(o.count) : o.key !== "report" && <span className="num">{o.count > 99 ? "99+" : o.count}</span>}
                      </Link>
                    );
                  })}
                  {a.pending > 0 && (
                    <Link to={`/atleti/${a.id}?apri=note`} className="reason task" title={openTasks(a.pending)} aria-label={openTasks(a.pending)}>
                      <ListTodo size={14} strokeWidth={1.75} aria-hidden="true" />{phone ? openTasks(a.pending) : <span className="num">{a.pending}</span>}</Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </aside>
      </div>

      <Sheet open={search !== null} onClose={() => setSearch(null)} title="Cerca atleta">
        {search !== null && (
          <div className="stack" style={{ gap: "0.75rem" }}>
            <label className="search-pill"><Search size={18} strokeWidth={1.5} aria-hidden="true" />
              <input autoFocus placeholder="Nome o cognome" aria-label="Nome o cognome" value={search} onChange={e => setSearch(e.target.value)} /></label>
            <ul className="menu-list">
              {(athletes || []).filter(a => (a.full_name || "").toLowerCase().includes(search.trim().toLowerCase())).map(a => (
                <li key={a.id}><button type="button" onClick={() => { setSearch(null); navigate(`/atleti/${a.id}`); }}>
                  <Avatar id={a.id} name={a.full_name} className="avatar sm" /><span>{a.full_name}</span></button></li>
              ))}
            </ul>
          </div>
        )}
      </Sheet>

      <Sheet open={Boolean(postpone)} onClose={() => setPostpone(null)} title="Posticipa l'attività">
        {postpone && (
          <div className="stack" style={{ gap: "0.75rem" }}>
            <p style={{ margin: 0 }}>{postpone.title}</p>
            <div className="chips">{postponeOptions(today).map(([label, d]) => (
              <button key={label} type="button" className="chip" onClick={() => moveTask(postpone.id, d)}>{label} · {formatDay(d)}</button>
            ))}</div>
            <label className="field"><span>Oppure scegli il giorno</span>
              <input className="input num" type="date" min={shiftDay(today, 1)} value={postpone.to || ""} onChange={e => setPostpone({ ...postpone, to: e.target.value })} />
            </label>
            {/* La rotella di iPhone manda un valore a ogni scatto: si sposta solo col pulsante. */}
            <button type="button" className="btn block" disabled={!postpone.to || postpone.to <= today} onClick={() => moveTask(postpone.id, postpone.to)}>{postpone.to > today ? `Sposta a ${formatDay(postpone.to)}` : "Sposta"}</button>
          </div>
        )}
      </Sheet>

      <Sheet open={Boolean(taskForm)} onClose={() => setTaskForm(null)} title="Nuova attività">
        {taskForm && <TaskForm form={taskForm} setForm={setTaskForm} athletes={athletes} actorId={actor.id}
          onDone={msg => { setTaskForm(null); if (msg) setError(msg); load(); }} />}
      </Sheet>

      <Sheet open={Boolean(form)} onClose={() => setForm(null)} title={form?.id ? "Appuntamento" : "Nuovo appuntamento"}>
        {form && <AppointmentForm form={form} setForm={setForm} athletes={athletes} actorId={actor.id}
          onDone={msg => { setForm(null); if (msg) setError(msg); load(); }} />}
      </Sheet>
    </div>
  );
}

function AthletePick({ athletes, value, onChange }) {
  return (
    <label className="field"><span>Atleta (facoltativo)</span>
      <select className="input" value={value} onChange={e => onChange(e.target.value)}>
        <option value="">Nessuno</option>
        {(athletes || []).map(a => <option key={a.id} value={a.id}>{a.full_name}</option>)}
      </select>
    </label>
  );
}

// Attività con scadenza: tipo, ripetizione, "Riprendi al prossimo check".
function TaskForm({ form, setForm, athletes, actorId, onDone }) {
  const [busy, setBusy] = useState(false);
  const set = patch => setForm({ ...form, ...patch });
  const save = async e => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setBusy(true);
    const { error } = await supabase.from("coach_tasks").insert({
      professional_id: actorId, title: form.title.trim(), athlete_id: form.athlete_id || null, due_on: form.due_on || null,
      kind: form.kind, repeat: form.due_on && form.repeat ? form.repeat : null, next_check: Boolean(form.athlete_id && form.next_check),
    });
    setBusy(false);
    onDone(error ? "Non riesco a salvare l'attività." : null);
  };
  return (
    <form className="stack appt-form" style={{ gap: "0.75rem" }} onSubmit={save}>
      <div className="kind-pick" role="radiogroup" aria-label="Tipo">
        {TASK_KINDS.map(([k, l]) => {
          const Icon = KIND_ICON[k];
          return (
            <button key={k} type="button" role="radio" aria-checked={form.kind === k} className={`kind-opt ${k}`} onClick={() => set({ kind: k })}>
              <Icon size={18} strokeWidth={1.5} aria-hidden="true" />{l}
            </button>
          );
        })}
      </div>
      <label className="field"><span>Cosa fare</span>
        <input className="input" required placeholder="Es. verificare il pagamento" value={form.title} onChange={e => set({ title: e.target.value })} /></label>
      <AthletePick athletes={athletes} value={form.athlete_id} onChange={v => set({ athlete_id: v })} />
      <div className="appt-when">
        <label className="field"><span>Entro il</span>
          <input className="input num" type="date" value={form.due_on} onChange={e => set({ due_on: e.target.value })} /></label>
        <label className="field"><span>Ripetizione</span>
          <select className="input" value={form.repeat} disabled={!form.due_on} onChange={e => set({ repeat: e.target.value })}>{REPEAT.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      </div>
      {form.athlete_id && (
        <label className="inline-check">
          <input type="checkbox" className="check" checked={form.next_check} onChange={e => set({ next_check: e.target.checked })} />
          Riprendi al prossimo check: la ritrovi in cima alla scheda dell'atleta
        </label>
      )}
      <button type="submit" className="btn lg block" disabled={busy || !form.title.trim()}>Salva l'attività</button>
    </form>
  );
}

// Crea o modifica un appuntamento. Per una serie: solo questa volta (eccezione), questa e le successive
// (la serie si divide) oppure tutta la serie (cambia la regola).
function AppointmentForm({ form, setForm, athletes, actorId, onDone }) {
  const [busy, setBusy] = useState(false);
  const set = patch => setForm({ ...form, ...patch });
  const isSeries = Boolean(form.seriesId) && !form.series_id;
  const isFirst = isSeries && new Date(form.occurrence).getTime() === new Date(form.starts_at).getTime();
  const scope = isSeries ? (form.scope === "following" && isFirst ? "all" : form.scope) : "all";
  const startsAt = new Date(`${form.day}T${form.time}:00`).toISOString();
  const values = {
    title: form.title.trim(), athlete_id: form.athlete_id || null, starts_at: startsAt, duration_min: Number(form.duration_min) || 30,
    remind_min: form.remind_min === "" ? null : Number(form.remind_min), shared: Boolean(form.athlete_id && form.shared), notes: form.notes || "",
  };
  const run = async (fn, fail) => { setBusy(true); const { error } = await fn(); setBusy(false); onDone(error ? fail : null); };

  const save = e => {
    e.preventDefault();
    if (!values.title) return;
    if (!form.id) return run(() => supabase.from("appointments").insert({ ...values, professional_id: actorId, repeat: form.repeat || null }), "Appuntamento non salvato.");
    if (form.series_id) return run(() => supabase.from("appointments").update(values).eq("id", form.id), "Modifica non salvata.");
    if (scope === "one") {
      return run(() => supabase.from("appointments").insert({ ...values, professional_id: actorId, series_id: form.seriesId, original_start: form.occurrence }), "Modifica non salvata.");
    }
    if (scope === "following") {
      return run(() => supabase.rpc("appointment_split", { p_series: form.id, p_from: form.occurrence, p_values: { ...values, repeat: form.repeat || "" } }), "Modifica non salvata.");
    }
    // Tutta la serie: lo spostamento dell'occorrenza scelta si applica all'inizio della serie.
    const shift = new Date(startsAt) - new Date(form.occurrence || form.starts_at);
    const seriesStart = new Date(new Date(form.starts_at).getTime() + shift).toISOString();
    return run(() => supabase.from("appointments").update({ ...values, starts_at: isSeries ? seriesStart : startsAt, repeat: form.repeat || null }).eq("id", form.id), "Modifica non salvata.");
  };
  const cancel = () => {
    if (form.series_id) return run(() => supabase.from("appointments").update({ status: "cancelled" }).eq("id", form.id), "Non annullato.");
    if (scope === "one") {
      return run(() => supabase.from("appointments").insert({ ...values, starts_at: form.occurrence, professional_id: actorId, series_id: form.seriesId, original_start: form.occurrence, status: "cancelled" }), "Non annullato.");
    }
    if (scope === "following") return run(() => supabase.rpc("appointment_split", { p_series: form.id, p_from: form.occurrence, p_values: { cancel: true } }), "Non annullato.");
    return run(() => supabase.from("appointments").update({ status: "cancelled" }).eq("id", form.id), "Non annullato.");
  };
  const cancelLabel = scope === "one" && isSeries ? "Annulla solo questa volta" : scope === "following" ? "Annulla questa e le successive" : isSeries ? "Annulla tutta la serie" : "Annulla l'appuntamento";

  return (
    <form className="stack appt-form" style={{ gap: "0.75rem" }} onSubmit={save}>
      {isSeries && (
        <div className="seg seg-3" role="tablist" aria-label="Cosa modificare">
          <button type="button" role="tab" className="seg-btn" aria-selected={scope === "one"} onClick={() => set({ scope: "one" })}>Solo questa</button>
          {!isFirst && <button type="button" role="tab" className="seg-btn" aria-selected={scope === "following"} onClick={() => set({ scope: "following" })}>Questa e le successive</button>}
          <button type="button" role="tab" className="seg-btn" aria-selected={scope === "all"} onClick={() => set({ scope: "all" })}>Tutta la serie</button>
        </div>
      )}
      <label className="field"><span>Titolo</span>
        <input className="input" required placeholder="Es. check settimanale" value={form.title} onChange={e => set({ title: e.target.value })} /></label>
      <AthletePick athletes={athletes} value={form.athlete_id} onChange={v => set({ athlete_id: v, shared: v ? form.shared : false })} />
      <div className="appt-when">
        <label className="field"><span>Giorno</span><input className="input num" type="date" required value={form.day} onChange={e => set({ day: e.target.value })} /></label>
        <label className="field"><span>Ora</span><input className="input num" type="time" required value={form.time} onChange={e => set({ time: e.target.value })} /></label>
        <label className="field"><span>Durata (min)</span><input className="input num" inputMode="numeric" value={form.duration_min} onChange={e => set({ duration_min: e.target.value.replace(/[^\d]/g, "") })} /></label>
      </div>
      <label className="field"><span>Promemoria</span>
        <select className="input" value={form.remind_min} onChange={e => set({ remind_min: e.target.value })}>{REMIND.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      {(!form.id || (!form.series_id && scope !== "one")) && (
        <label className="field"><span>Ripetizione</span>
          <select className="input" value={form.repeat} onChange={e => set({ repeat: e.target.value })}>{REPEAT.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      )}
      <label className="inline-check">
        <input type="checkbox" className="check" disabled={!form.athlete_id} checked={Boolean(form.athlete_id && form.shared)} onChange={e => set({ shared: e.target.checked })} />
        Invia anche al cliente: lo vede nell'app e riceve gli avvisi se lo sposti o lo annulli
      </label>
      <label className="field"><span>Note{form.athlete_id && form.shared ? " (le vede anche il cliente)" : ""}</span>
        <textarea className="input" rows={2} value={form.notes} onChange={e => set({ notes: e.target.value })} /></label>
      <button type="submit" className="btn lg block" disabled={busy || !form.title.trim()}>{form.id ? "Salva le modifiche" : "Salva l'appuntamento"}</button>
      {form.id && <button type="button" className="btn ghost block" disabled={busy} onClick={cancel}>{cancelLabel}</button>}
    </form>
  );
}
