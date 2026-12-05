import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase.js";
import { useAuth } from "../auth/AuthProvider.jsx";
import { formatDay, todayIso } from "../../lib/format.js";
import { addDays } from "../../lib/checkinMath.js";
import { CalendarClock, Check } from "lucide-react";
import SwipeRow from "../../ui/SwipeRow.jsx";

// Agenda raggruppata per scadenza: prima quello che è in ritardo, poi oggi, domani, la settimana, più avanti.
const groupTasks = (tasks, today) => {
  const tomorrow = addDays(today, 1), week = addDays(today, 7);
  const groups = [
    { key: "late", label: "In ritardo", test: d => d && d < today },
    { key: "today", label: "Oggi", test: d => d === today },
    { key: "tomorrow", label: "Domani", test: d => d === tomorrow },
    { key: "week", label: "Entro una settimana", test: d => d && d > tomorrow && d <= week },
    { key: "later", label: "Più avanti", test: d => d && d > week },
    { key: "none", label: "Senza scadenza", test: d => !d },
  ];
  return groups.map(g => ({ ...g, items: tasks.filter(t => g.test(t.due_on)) }));
};

// Promemoria del coach. Con athleteId: quelli di un atleta (e se ne possono aggiungere).
// Senza: l'agenda completa del coach.
export default function TaskList({ professionalId, athleteId, athleteNames = {}, readOnly = false }) {
  const { user } = useAuth();
  const [tasks, setTasks] = useState(null);
  const [title, setTitle] = useState("");
  // La scadenza parte da domani, così si vede subito che è un campo data (si può cambiare o togliere).
  const [due, setDue] = useState(() => addDays(todayIso(), 1));
  const [nextCheck, setNextCheck] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState([]);
  const [showDone, setShowDone] = useState(false);

  const load = async () => {
    let q = supabase.from("coach_tasks").select("*")
      .eq("professional_id", professionalId).is("done_at", null)
      .order("due_on", { ascending: true, nullsFirst: false }).order("created_at");
    if (athleteId) q = q.eq("athlete_id", athleteId);
    const { data, error: err } = await q;
    if (err) setError("Non riesco a caricare i promemoria.");
    setTasks(data || []);
    // Storico: i promemoria fatti restano nella scheda dell'atleta.
    if (athleteId) {
      const r = await supabase.from("coach_tasks").select("id, title, due_on, done_at, athlete_id")
        .eq("professional_id", professionalId).eq("athlete_id", athleteId).not("done_at", "is", null)
        .order("done_at", { ascending: false }).limit(50);
      setDone(r.data || []);
    }
  };
  useEffect(() => { load(); }, [professionalId, athleteId]);

  const add = async event => {
    event.preventDefault();
    if (!title.trim()) return;
    const { error: err } = await supabase.from("coach_tasks")
      .insert({ professional_id: user.id, athlete_id: athleteId || null, title: title.trim(), due_on: due || null, next_check: Boolean(athleteId && nextCheck) });
    if (err) { setError("Non riesco a salvare il promemoria."); return; }
    setTitle(""); setDue(addDays(todayIso(), 1)); setNextCheck(false); setError(""); load();
  };

  const complete = async id => {
    setTasks(cur => cur.filter(t => t.id !== id));
    const { error: err } = await supabase.from("coach_tasks").update({ done_at: new Date().toISOString() }).eq("id", id);
    if (err) setError("Non riesco a segnarlo come fatto.");
    load();
  };

  const postpone = async t => {
    const due = addDays(t.due_on && t.due_on > todayIso() ? t.due_on : todayIso(), 1);
    setTasks(cur => cur.map(x => (x.id === t.id ? { ...x, due_on: due } : x)));
    const { error: err } = await supabase.from("coach_tasks").update({ due_on: due }).eq("id", t.id);
    if (err) setError("Non riesco a spostarlo.");
    load();
  };

  const reopen = async id => {
    const { error: err } = await supabase.from("coach_tasks").update({ done_at: null }).eq("id", id);
    if (err) setError("Non riesco a riaprirlo.");
    load();
  };

  const today = todayIso();
  return (
    <div className="tasks">
      {error && <div className="notice error" role="alert">{error}</div>}
      {!readOnly && (
        <form onSubmit={add} className="task-add">
          <input className="input" placeholder="Es. aggiornare la prossima scheda"
            aria-label="Nuovo promemoria" value={title} onChange={e => setTitle(e.target.value)} />
          <label className="due-field">
            <span>Entro il</span>
            <input className="input num" type="date" value={due} min={todayIso()} onChange={e => setDue(e.target.value)} />
          </label>
          <button className="btn secondary" type="submit" disabled={!title.trim()}>Aggiungi</button>
          {athleteId && (
            <label className="inline-check" style={{ flexBasis: "100%" }}>
              <input type="checkbox" className="check" checked={nextCheck} onChange={e => setNextCheck(e.target.checked)} />
              Riprendi al prossimo check
            </label>
          )}
        </form>
      )}
      {tasks === null && <p className="muted">Caricamento…</p>}
      {tasks?.length === 0 && <p className="muted">Niente in sospeso.</p>}
      {(athleteId ? [{ key: "all", label: null, items: tasks || [] }] : groupTasks(tasks || [], today)).map(g => g.items.length > 0 && (
      <div key={g.key} className="task-group">
      {g.label && <h3 className={`eyebrow task-group-head${g.key === "late" ? " late" : ""}`}>{g.label} <span className="num">{g.items.length}</span></h3>}
      <ul className="lines">
        {g.items.map(t => (
          <li key={t.id} className="swipe-li">
            <SwipeRow disabled={readOnly} menuLabel={`Azioni per ${t.title}`} actions={[
              { label: "Domani", icon: CalendarClock, tone: "neutral", onSelect: () => postpone(t) },
              { label: "Fatto", icon: Check, tone: "accent", onSelect: () => complete(t.id) },
            ]}>
            <div className="task task-inner">
            {!readOnly && (
              <input type="checkbox" className="check" aria-label={`Segna come fatto: ${t.title}`} onChange={() => complete(t.id)} />
            )}
            <span style={{ flex: 1 }}>
              {t.title}
              {t.next_check && <span className="pill-tag">al check</span>}
              {!athleteId && t.athlete_id && <span className="muted"> · {athleteNames[t.athlete_id] || "Atleta"}</span>}
            </span>
            {t.due_on && (
              <span className={`num due${t.due_on < today ? " late" : ""}`}>
                {t.due_on < today ? "Scaduto " : ""}{formatDay(t.due_on)}
              </span>
            )}
            </div>
            </SwipeRow>
          </li>
        ))}
      </ul>
      </div>
      ))}
      {athleteId && done.length > 0 && (
        <div className="tasks-done">
          <button type="button" className="btn link" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>
            {showDone ? "Nascondi i fatti" : `Fatti (${done.length})`}
          </button>
          {showDone && (
            <ul className="lines">
              {done.map(t => (
                <li key={t.id} className="task done">
                  {!readOnly && (
                    <input type="checkbox" className="check" checked aria-label={`Riapri: ${t.title}`} onChange={() => reopen(t.id)} />
                  )}
                  <span style={{ flex: 1, textDecoration: "line-through", color: "var(--text-2)" }}>{t.title}</span>
                  <span className="num muted" style={{ fontSize: "0.82rem" }}>fatto {formatDay(t.done_at.slice(0, 10))}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
