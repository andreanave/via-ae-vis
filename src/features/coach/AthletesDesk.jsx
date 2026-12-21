import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, MessageCircle, Search, UserPlus } from "lucide-react";
import Avatar from "../../ui/Avatar.jsx";
import Band from "../../ui/Band.jsx";
import DataTable from "../../ui/desk/DataTable.jsx";
import { useDesk } from "../../ui/desk/useDesk.js";
import { useActor } from "../../lib/assist.jsx";
import { useCoachPrefs } from "../../lib/coachPrefs.js";
import { supabase } from "../../lib/supabase.js";
import { localDay, occurrences, shiftDay, timeOf } from "../../lib/agenda.js";
import { callName, formatDay, nameWithNickname, todayIso } from "../../lib/format.js";
import { AthleteFilterMenus, ORIGIN_ICONS, reason, surname, useAthleteFilters, WAIT_HOURS } from "./AthleteList.jsx";

const ORIGIN_TO = { video: "chat", chat: "chat", note: "chat", report: "report" };
const section = (a, key) => `/atleti/${a.id}?sezione=${key}`;
const waitShort = h => (h == null ? "" : h < 1 ? "da poco" : h < 48 ? `${h} ${h === 1 ? "ora" : "ore"}` : `${Math.floor(h / 24)} giorni`);
const checkinText = n => (n == null ? "mai" : n === 0 ? "oggi" : n === 1 ? "ieri" : `${n} giorni fa`);
const hello = h => (h < 12 ? "Buongiorno" : h < 18 ? "Buon pomeriggio" : "Buonasera");

// Home del coach da computer e tablet (Nave 21/12): tutti gli atleti in una tabella, ogni cella porta alla
// sezione giusta della scheda, e accanto la giornata con appuntamenti e promemoria.
export default function AthletesDesk({ athletes, error, onInvite, groups, onGroups, professionalId }) {
  const actor = useActor();
  const size = useDesk();
  const [prefs] = useCoachPrefs(professionalId);
  const f = useAthleteFilters({ athletes, groups, onGroups });
  const agenda = useToday(professionalId);
  const name = callName(actor.fullName, actor.nickname);
  const names = useMemo(() => Object.fromEntries((athletes || []).map(a => [a.id, a.full_name])), [athletes]);
  const columns = useMemo(() => {
    const age = (key, label, sec, on) => on && {
      key, label, title: key === "diet" ? "Da quanto ha la stessa dieta" : "Da quanto la scheda non cambia esercizi", first: "desc", sort: a => a.age?.[key]?.days,
      render: a => (a.age?.[key]
        ? <Link className="cell-link num" to={section(a, sec)} title={`${key === "diet" ? "Stessa dieta" : "Stessi esercizi"} dal ${a.age[key].sinceLabel}`}>{a.age[key].short}</Link>
        : <span className="dt-none">{a.modules.includes(sec === "nutrizione" ? "nutrition" : "training") ? "nessuna" : "—"}</span>),
    };
    return [
      { key: "name", label: "Atleta", width: "100%", sort: a => surname(a), render: a => (
        <Link className="dt-person" to={`/atleti/${a.id}`}>
          <Avatar id={a.id} path={a.avatar_path ?? undefined} name={a.full_name} className="avatar sm" />
          <span>
            <strong>{nameWithNickname(a.full_name, a.nickname) || "Atleta"}</strong>
            <small>{[a.pauseState === "archived" ? "Archiviato" : a.pauseState ? "In pausa" : a.inSetup ? "In avvio" : "", reason(a)].filter(Boolean).join(" · ")}</small>
          </span>
        </Link>
      ) },
      { key: "news", label: "Novità", first: "desc", sort: a => a.attention?.count, render: a => (
        <span className="news-cell">
          {(a.attention?.origins || []).map(o => {
            const Icon = ORIGIN_ICONS[o.key];
            return (
              <Link key={o.key} to={section(a, ORIGIN_TO[o.key])} className={`origin-badge ${o.key}`} title={o.label} aria-label={`${o.label}: ${o.count}`}>
                <Icon size={14} strokeWidth={1.75} aria-hidden="true" />{o.key !== "report" && <span className="num">{o.count}</span>}
              </Link>
            );
          })}
          {a.attention && !a.attention.origins.length && <span className="dt-none">—</span>}
        </span>
      ) },
      { key: "wait", label: "Attesa", title: "Da quanto aspetta una tua risposta in chat", first: "desc", sort: a => a.attention?.waitingHours, render: a => {
        const h = a.attention?.waitingHours;
        return h == null ? <span className="dt-none">—</span>
          : <Link className={`cell-link num${h >= WAIT_HOURS ? " late" : ""}`} to={section(a, "chat")}>{waitShort(h)}</Link>;
      } },
      { key: "checkin", label: "Check-in", title: "Ultimo check-in compilato", first: "desc",
        sort: a => (!a.modules.includes("checkin") || !a.attention ? null : a.attention.lastCheckinDaysAgo ?? 9999),
        render: a => {
          if (!a.modules.includes("checkin") || !a.attention) return <span className="dt-none">—</span>;
          const n = a.attention.lastCheckinDaysAgo;
          return <Link className={`cell-link num${!a.pauseState && (n == null || n >= 3) ? " late" : ""}`} to={section(a, "report")}>{checkinText(n)}</Link>;
        } },
      age("diet", "Dieta", "nutrizione", prefs.planAgeDiet),
      age("program", "Scheda", "allenamento", prefs.planAgeProgram),
      { key: "go", label: <span className="sr-only">Chat</span>, from: "desk", width: 52, render: a => (
        <Link className="icon-btn row-go" to={section(a, "chat")} aria-label={`Scrivi a ${a.full_name}`} title="Scrivi in chat"><MessageCircle size={18} strokeWidth={1.6} aria-hidden="true" /></Link>
      ) },
    ].filter(Boolean);
  }, [prefs.planAgeDiet, prefs.planAgeProgram]);

  const due = agenda.tasks?.length || 0;
  const some = athletes?.length > 0;
  return (
    <>
      <Band eyebrow={new Date().toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" })} title={name ? `${hello(new Date().getHours())}, ${name}` : "Atleti"}
        actions={<>
          {size === "tablet" && some && <Link className="btn" to="/agenda"><CalendarDays strokeWidth={1.5} aria-hidden="true" />{due ? `${due} promemoria` : "Agenda"}</Link>}
          {onInvite && <button type="button" className="btn primary" onClick={onInvite}><UserPlus strokeWidth={1.75} aria-hidden="true" />Invita un atleta</button>}
        </>} />
      {athletes === null && <p className="muted">Caricamento…</p>}
      {some && !error && (
        <div className="home-desk">
          <div className="home-list">
            <div className="desk-tabs" role="group" aria-label="Filtra gli atleti">
              {f.tabs.map(t => (
                <button key={t.key} type="button" aria-pressed={f.filter === t.key} onClick={() => f.pickFilter(t.key)}>{t.label}<span className="num">{t.count}</span></button>
              ))}
            </div>
            <div className="desk-tools">
              <label className="search-pill">
                <Search size={16} strokeWidth={1.5} aria-hidden="true" />
                <input type="search" placeholder="Cerca per nome" aria-label="Cerca un atleta" value={f.query} onChange={e => f.setQuery(e.target.value)} />
              </label>
              <AthleteFilterMenus f={f} athletes={athletes} groups={groups} onGroups={onGroups} />
              {f.narrowed && <button type="button" className="btn link" onClick={f.reset}>Togli i filtri</button>}
            </div>
            <DataTable label="Atleti" columns={columns} rows={f.visible} href={a => `/atleti/${a.id}`} defaultSort={null}
              rowClass={a => ((a.attention?.count || 0) > 0 ? "has-news" : "")}
              empty={f.q ? "Nessun atleta con questo nome." : "Nessun atleta in questo filtro."} />
          </div>
          {size === "desk" && <TodayPanel agenda={agenda} names={names} readOnly={actor.assisting} />}
        </div>
      )}
    </>
  );
}

// Appuntamenti di oggi e di domani, promemoria scaduti o di oggi.
function useToday(professionalId) {
  const today = todayIso();
  const [appts, setAppts] = useState(null);
  const [tasks, setTasks] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    supabase.from("appointments").select("*").eq("professional_id", professionalId)
      .then(({ data }) => active && setAppts(occurrences(data || [], new Date().toISOString(), `${shiftDay(today, 2)}T00:00:00`)));
    supabase.from("coach_tasks").select("id, title, due_on, athlete_id").eq("professional_id", professionalId)
      .is("done_at", null).not("due_on", "is", null).lte("due_on", today).order("due_on")
      .then(({ data }) => active && setTasks(data || []));
    return () => { active = false; };
  }, [professionalId, today]);
  const complete = async t => {
    setTasks(cur => cur.filter(x => x.id !== t.id)); setError("");
    const { error: err } = await supabase.from("coach_tasks").update({ done_at: new Date().toISOString() }).eq("id", t.id);
    if (err) { setTasks(cur => [...cur, t].sort((a, b) => a.due_on.localeCompare(b.due_on))); setError("Non riesco a segnarlo come fatto."); }
  };
  return { appts, tasks, today, complete, error };
}

function TodayPanel({ agenda: { appts, tasks, today, complete, error }, names, readOnly }) {
  return (
    <aside className="today-panel" aria-label="La tua giornata">
      <section>
        <h2>Appuntamenti</h2>
        {appts === null ? <p className="muted">Caricamento…</p> : appts.length === 0 ? <p className="muted">Nessuno tra oggi e domani.</p> : (
          <ul>{appts.slice(0, 6).map(o => (
            <li key={`${o.id}${o.start}`}>
              <Link to={`/agenda?a=${o.id}`} className="today-row">
                <span className="num today-time">{timeOf(o.start)}<small>{localDay(o.start) === today ? "oggi" : "domani"}</small></span>
                <span className="today-text">{o.title}{o.athlete_id && <small>{names[o.athlete_id] || "Atleta"}</small>}</span>
              </Link>
            </li>
          ))}</ul>
        )}
      </section>
      <section>
        <h2>Promemoria{tasks?.length ? <span className="num">{tasks.length}</span> : null}</h2>
        {error && <p className="error" role="alert">{error}</p>}
        {tasks === null ? <p className="muted">Caricamento…</p> : tasks.length === 0 ? <p className="muted">Niente in scadenza oggi.</p> : (
          <ul>{tasks.slice(0, 8).map(t => (
            <li key={t.id} className="today-row">
              {!readOnly && <input type="checkbox" className="check" checked={false} onChange={() => complete(t)} aria-label={`Fatto: ${t.title}`} />}
              <span className="today-text">{t.title}
                <small>
                  {t.athlete_id && <Link to={`/atleti/${t.athlete_id}?sezione=note`}>{names[t.athlete_id] || "Atleta"}</Link>}
                  {t.athlete_id && " · "}{t.due_on < today ? <span className="late">scaduto {formatDay(t.due_on)}</span> : "oggi"}
                </small>
              </span>
            </li>
          ))}</ul>
        )}
      </section>
      <Link to="/agenda" className="btn link">Apri l'agenda</Link>
    </aside>
  );
}
