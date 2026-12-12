import { useEffect, useState } from "react";
import Avatar from "../../ui/Avatar.jsx";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarClock } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { callName, formatDay, todayIso } from "../../lib/format.js";
import { useActor } from "../../lib/assist.jsx";
import Band from "../../ui/Band.jsx";

// Su schermo largo, al posto del riquadro vuoto: la giornata del coach a colpo d'occhio.
// Numeri dello studio, chi guardare prima e i promemoria in ritardo o di oggi.
export default function CoachToday({ professionalId, athletes }) {
  const actor = useActor();
  const [tasks, setTasks] = useState(null);
  const today = todayIso();

  useEffect(() => {
    let active = true;
    supabase.from("coach_tasks").select("id, title, due_on, athlete_id")
      .eq("professional_id", professionalId).is("done_at", null).not("due_on", "is", null).lte("due_on", today)
      .order("due_on").limit(8)
      .then(({ data }) => active && setTasks(data || []));
    return () => { active = false; };
  }, [professionalId, today]);

  const names = Object.fromEntries(athletes.map(a => [a.id, a.full_name]));
  const toRead = athletes.reduce((n, a) => n + (a.attention?.count || 0), 0);
  const waiting = athletes.filter(a => (a.attention?.count || 0) > 0);
  const late = (tasks || []).filter(t => t.due_on < today).length;
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Buongiorno" : hour < 18 ? "Buon pomeriggio" : "Buonasera";

  return (
    <div className="coach-today hf-flow">
      <Band eyebrow={new Date().toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" })} title={callName(actor.fullName, actor.nickname) ? `${hello}, ${callName(actor.fullName, actor.nickname)}` : hello}>
        <dl className="coach-stats">
          <div><dt>Atleti</dt><dd className="num">{athletes.length}</dd></div>
          <div><dt>Da leggere</dt><dd className="num">{toRead}</dd><small>{waiting.length} {waiting.length === 1 ? "atleta" : "atleti"}</small></div>
          <div className={late ? "warn" : ""}><dt>Promemoria</dt><dd className="num">{tasks ? tasks.length : "—"}</dd><small>{late ? `${late} in ritardo` : "per oggi"}</small></div>
        </dl>
      </Band>

      <div className="overview-cols">
        <section className="panel">
          <h2 className="panel-title">Da guardare prima</h2>
          {waiting.length === 0 ? <p className="muted" style={{ margin: 0 }}>Nessuno ti aspetta. Ottimo lavoro.</p> : (
            <ul className="lines coach-queue">
              {waiting.slice(0, 5).map(a => (
                <li key={a.id}>
                  <Link to={`/atleti/${a.id}`}>
                    <Avatar id={a.id} path={a.avatar_path ?? undefined} name={a.full_name} />
                    <span className="who"><strong>{a.full_name || "Atleta"}</strong><small>{a.attention.reason}</small></span>
                    <ArrowRight size={18} strokeWidth={1.5} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel">
          <h2 className="panel-title">Promemoria di oggi</h2>
          {tasks === null ? <p className="muted" style={{ margin: 0 }}>Caricamento…</p> : tasks.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>Niente in scadenza oggi.</p>
          ) : (
            <ul className="lines coach-queue">
              {tasks.map(t => (
                <li key={t.id} className={t.due_on < today ? "late" : ""}>
                  <span className="row-icon" aria-hidden="true"><CalendarClock size={18} strokeWidth={1.5} /></span>
                  <span className="who"><span>{t.title}</span>
                    <small>{t.athlete_id ? `${names[t.athlete_id] || "Atleta"} · ` : ""}{t.due_on < today ? `scaduto ${formatDay(t.due_on)}` : "oggi"}</small></span>
                </li>
              ))}
            </ul>
          )}
          <Link to="/agenda" className="btn link">Apri l'agenda</Link>
        </section>
      </div>
    </div>
  );
}

const initials = name => (name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0].toUpperCase()).join("");
