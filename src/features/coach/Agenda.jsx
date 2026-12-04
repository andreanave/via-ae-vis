import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CalendarPlus, ChevronLeft, ChevronRight, ListPlus, Repeat, Users } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { formatDay, todayIso } from "../../lib/format.js";
import { addDays } from "../../lib/checkinMath.js";
import { localDay, occurrences, postponeOptions, timeOf } from "../../lib/agenda.js";
import { useCoachAthletes } from "./AthleteList.jsx";
import TaskList from "./TaskList.jsx";
import Sheet from "../../ui/Sheet.jsx";

const REMIND = [["", "Nessun promemoria"], ["15", "15 minuti prima"], ["60", "1 ora prima"], ["1440", "Il giorno prima"]];
const REPEAT = [["", "Non si ripete"], ["weekly", "Ogni settimana"], ["biweekly", "Ogni due settimane"], ["monthly", "Ogni mese"]];
const dayTitle = day => new Date(`${day}T12:00:00`).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
const localInput = t => { const d = new Date(t); return { day: localDay(d), time: d.toTimeString().slice(0, 5) }; };

// Agenda del coach (Consegna 2/12): attività scadute in cima con Completa e Posticipa, poi appuntamenti
// e attività del giorno, i prossimi sette giorni, e accanto gli atleti da seguire.
export default function Agenda() {
  const actor = useActor();
  const readOnly = actor.assisting;
  const today = todayIso();
  const [params, setParams] = useSearchParams();
  const day = params.get("giorno") || today;
  const [rows, setRows] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [error, setError] = useState("");
  const [form, setForm] = useState(null); // appuntamento in modifica
  const [taskForm, setTaskForm] = useState(null);
  const [postpone, setPostpone] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const { athletes } = useCoachAthletes(actor.id);
  const names = useMemo(() => Object.fromEntries((athletes || []).map(a => [a.id, a.full_name])), [athletes]);

  const load = useCallback(async () => {
    const [a, t] = await Promise.all([
      supabase.from("appointments").select("*").eq("professional_id", actor.id).order("starts_at"),
      supabase.from("coach_tasks").select("id, title, due_on, athlete_id").eq("professional_id", actor.id).is("done_at", null).order("due_on"),
    ]);
    if (a.error || t.error) setError("Non riesco a caricare l'agenda.");
    setRows(a.data || []); setTasks(t.data || []);
  }, [actor.id]);
  useEffect(() => { load(); }, [load]);

  // Apertura da una notifica: /agenda?a=id porta al giorno dell'appuntamento.
  useEffect(() => {
    const id = params.get("a");
    const r = id && rows?.find(x => x.id === id);
    if (r) setParams({ giorno: localDay(r.starts_at) }, { replace: true });
  }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps

  const week = useMemo(() => (rows ? occurrences(rows, `${day}T00:00:00`, `${addDays(day, 8)}T00:00:00`) : []), [rows, day]);
  const ofDay = d => week.filter(o => localDay(o.start) === d);
  const overdue = tasks.filter(t => t.due_on && t.due_on < today);
  const tasksOn = d => tasks.filter(t => t.due_on === d);
  const next = rows ? occurrences(rows, new Date().toISOString(), `${addDays(today, 60)}T00:00:00`)[0] : null;
  const follow = (athletes || []).filter(a => a.attention?.count > 0 || a.attention?.urgent || a.pending > 0).slice(0, 12);
  const go = d => setParams(d === today ? {} : { giorno: d }, { replace: true });

  const complete = async id => {
    setTasks(cur => cur.filter(t => t.id !== id));
    const { error: err } = await supabase.from("coach_tasks").update({ done_at: new Date().toISOString() }).eq("id", id);
    if (err) { setError("Non riesco a segnarla come fatta."); load(); }
  };
  const moveTask = async (id, due) => {
    setPostpone(null);
    const { error: err } = await supabase.from("coach_tasks").update({ due_on: due }).eq("id", id);
    if (err) setError("Non riesco a posticipare."); load();
  };

  const openNew = () => setForm({ title: "", athlete_id: "", day, time: "18:00", duration_min: 30, remind_min: "60", repeat: "", shared: false, notes: "" });
  const openEdit = o => {
    const { day: d, time } = localInput(o.start);
    setForm({ ...o, athlete_id: o.athlete_id || "", day: d, time, remind_min: o.remind_min == null ? "" : String(o.remind_min), repeat: o.repeat || "", scope: o.seriesId && !o.series_id ? "one" : "all" });
  };

  const taskRow = t => (
    <li key={t.id} className="task">
      {!readOnly && <input type="checkbox" className="check" aria-label={`Completa: ${t.title}`} onChange={() => complete(t.id)} />}
      <span style={{ flex: 1 }}>{t.title}{t.athlete_id && <span className="muted"> · {names[t.athlete_id] || "Atleta"}</span>}</span>
      {!readOnly && <button type="button" className="btn ghost sm" onClick={() => setPostpone(t)}>Posticipa</button>}
    </li>
  );
  const apptRow = o => (
    <li key={`${o.id}${o.start}`}>
      <button type="button" className="appt" onClick={() => !readOnly && openEdit(o)}>
        <span className="num appt-time">{timeOf(o.start)}</span>
        <span className="appt-main">
          <strong>{o.title}</strong>
          <small className="muted">
            {[o.athlete_id && (names[o.athlete_id] || "Atleta"), `${o.duration_min} min`, o.shared && "condiviso con l'atleta"].filter(Boolean).join(" · ")}
          </small>
        </span>
        {o.seriesId && <Repeat size={16} strokeWidth={1.5} aria-label="Si ripete" />}
      </button>
    </li>
  );

  return (
    <div className="agenda-split">
      <section className="stack agenda-main" style={{ gap: "1.25rem" }}>
        <div className="agenda-head">
          <div className="page-head" style={{ marginBottom: 0 }}>
            <span className="eyebrow">{next ? `Prossimo: ${next.title} · ${formatDay(localDay(next.start))} ${timeOf(next.start)}` : "Nessun appuntamento in arrivo"}</span>
            <h1>Agenda</h1>
          </div>
          {!readOnly && (
            <div className="athlete-head-actions">
              <button type="button" className="btn" onClick={openNew}><CalendarPlus strokeWidth={1.5} aria-hidden="true" />Appuntamento</button>
              <button type="button" className="btn ghost" onClick={() => setTaskForm({ title: "", athlete_id: "", due_on: day })}><ListPlus strokeWidth={1.5} aria-hidden="true" />Attività</button>
            </div>
          )}
        </div>
        {error && <div className="notice error" role="alert">{error}</div>}

        {overdue.length > 0 && (
          <section className="panel agenda-late" aria-labelledby="ag-late">
            <h2 id="ag-late" className="panel-title">Attività scadute <span className="num muted">{overdue.length}</span></h2>
            <ul className="lines">{overdue.map(t => (
              <li key={t.id} className="task">
                {!readOnly && <button type="button" className="btn secondary sm" onClick={() => complete(t.id)}>Completa</button>}
                <span style={{ flex: 1 }}>{t.title}{t.athlete_id && <span className="muted"> · {names[t.athlete_id] || "Atleta"}</span>}</span>
                <span className="num due late">{formatDay(t.due_on)}</span>
                {!readOnly && <button type="button" className="btn ghost sm" onClick={() => setPostpone(t)}>Posticipa</button>}
              </li>
            ))}</ul>
          </section>
        )}

        <section className="panel" aria-labelledby="ag-day">
          <div className="section-head">
            <button type="button" className="icon-btn" aria-label="Giorno prima" onClick={() => go(addDays(day, -1))}><ChevronLeft strokeWidth={1.5} /></button>
            <h2 id="ag-day" className="panel-title" style={{ flex: 1, textAlign: "center" }}>{day === today ? "Oggi · " : ""}{dayTitle(day)}</h2>
            <button type="button" className="icon-btn" aria-label="Giorno dopo" onClick={() => go(addDays(day, 1))}><ChevronRight strokeWidth={1.5} /></button>
          </div>
          {rows === null && <p className="muted">Caricamento…</p>}
          {rows && ofDay(day).length === 0 && tasksOn(day).length === 0 && <p className="muted">Niente in programma.</p>}
          {ofDay(day).length > 0 && <ul className="appts">{ofDay(day).map(apptRow)}</ul>}
          {tasksOn(day).length > 0 && (<><h3 className="eyebrow">Da completare</h3><ul className="lines">{tasksOn(day).map(taskRow)}</ul></>)}
          {day !== today && <button type="button" className="btn link" onClick={() => go(today)}>Torna a oggi</button>}
        </section>

        <section className="panel" aria-labelledby="ag-week">
          <h2 id="ag-week" className="panel-title">Prossimi 7 giorni</h2>
          {Array.from({ length: 7 }, (_, i) => addDays(day, i + 1)).map(d => {
            const a = ofDay(d), t = tasksOn(d);
            if (!a.length && !t.length) return null;
            return (
              <div key={d} className="agenda-day">
                <button type="button" className="eyebrow btn link" onClick={() => go(d)}>{formatDay(d)}</button>
                {a.length > 0 && <ul className="appts">{a.map(apptRow)}</ul>}
                {t.length > 0 && <ul className="lines">{t.map(taskRow)}</ul>}
              </div>
            );
          })}
          {Array.from({ length: 7 }, (_, i) => addDays(day, i + 1)).every(d => !ofDay(d).length && !tasksOn(d).length) && <p className="muted">Nessun impegno nei prossimi giorni.</p>}
        </section>

        <button type="button" className="btn link" aria-expanded={showAll} onClick={() => setShowAll(!showAll)} style={{ justifySelf: "start" }}>
          {showAll ? "Nascondi tutte le attività" : "Tutte le attività aperte, anche senza scadenza"}
        </button>
        {showAll && <TaskList professionalId={actor.id} athleteNames={names} readOnly={readOnly} />}
      </section>

      <aside className="agenda-side" aria-labelledby="ag-follow">
        <h2 id="ag-follow" className="panel-title"><Users size={18} strokeWidth={1.5} aria-hidden="true" /> Atleti da seguire</h2>
        {athletes === null && <p className="muted">Caricamento…</p>}
        {athletes && follow.length === 0 && <p className="muted">Nessuno ha bisogno di te adesso.</p>}
        <ul className="athlete-items">
          {follow.map(a => (
            <li key={a.id}>
              <Link to={`/atleti/${a.id}${a.attention?.origins?.[0]?.key === "chat" ? "?sezione=chat" : ""}`}>
                <span className="athlete-item-text">
                  <span className="athlete-item-name">{a.full_name || "Atleta"}</span>
                  <span className="muted">{a.attention?.reason || `${a.pending} ${a.pending === 1 ? "attività aperta" : "attività aperte"}`}</span>
                </span>
                {a.attention?.count > 0 && <span className="count-badge num">{a.attention.count}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </aside>

      <Sheet open={Boolean(postpone)} onClose={() => setPostpone(null)} title="Posticipa l'attività">
        {postpone && (
          <div className="stack" style={{ gap: "0.75rem" }}>
            <p style={{ margin: 0 }}>{postpone.title}</p>
            <div className="chips">{postponeOptions(today).map(([label, d]) => (
              <button key={label} type="button" className="chip" onClick={() => moveTask(postpone.id, d)}>{label} · {formatDay(d)}</button>
            ))}</div>
            <label className="field"><span>Oppure scegli il giorno</span>
              <input className="input num" type="date" min={addDays(today, 1)} onChange={e => e.target.value && moveTask(postpone.id, e.target.value)} />
            </label>
          </div>
        )}
      </Sheet>

      <Sheet open={Boolean(taskForm)} onClose={() => setTaskForm(null)} title="Nuova attività">
        {taskForm && (
          <form className="stack" style={{ gap: "0.75rem" }} onSubmit={async e => {
            e.preventDefault();
            const { error: err } = await supabase.from("coach_tasks").insert({ professional_id: actor.id, title: taskForm.title.trim(), athlete_id: taskForm.athlete_id || null, due_on: taskForm.due_on || null });
            if (err) { setError("Non riesco a salvare l'attività."); return; }
            setTaskForm(null); load();
          }}>
            <label className="field"><span>Cosa fare</span>
              <input className="input" required placeholder="Es. verificare il pagamento" value={taskForm.title} onChange={e => setTaskForm({ ...taskForm, title: e.target.value })} /></label>
            <AthletePick athletes={athletes} value={taskForm.athlete_id} onChange={v => setTaskForm({ ...taskForm, athlete_id: v })} />
            <label className="field"><span>Entro il</span>
              <input className="input num" type="date" value={taskForm.due_on} onChange={e => setTaskForm({ ...taskForm, due_on: e.target.value })} /></label>
            <button type="submit" className="btn lg block" disabled={!taskForm.title.trim()}>Salva l'attività</button>
          </form>
        )}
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

// Crea o modifica un appuntamento. Per una serie: "solo questa volta" crea un'eccezione, "tutta la serie" cambia la regola.
function AppointmentForm({ form, setForm, athletes, actorId, onDone }) {
  const [busy, setBusy] = useState(false);
  const set = patch => setForm({ ...form, ...patch });
  const isSeries = Boolean(form.seriesId);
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
    if (isSeries && form.scope === "one") {
      return run(() => supabase.from("appointments").insert({ ...values, professional_id: actorId, series_id: form.seriesId, original_start: form.occurrence }), "Modifica non salvata.");
    }
    // Tutta la serie: lo spostamento dell'occorrenza scelta si applica all'inizio della serie.
    const shift = new Date(startsAt) - new Date(form.occurrence || form.starts_at);
    const seriesStart = new Date(new Date(form.starts_at).getTime() + shift).toISOString();
    return run(() => supabase.from("appointments").update({ ...values, starts_at: isSeries ? seriesStart : startsAt, repeat: form.repeat || null }).eq("id", form.id), "Modifica non salvata.");
  };
  const cancel = () => {
    if (form.series_id) return run(() => supabase.from("appointments").update({ status: "cancelled" }).eq("id", form.id), "Non annullato.");
    if (isSeries && form.scope === "one") {
      return run(() => supabase.from("appointments").insert({ ...values, starts_at: form.occurrence, professional_id: actorId, series_id: form.seriesId, original_start: form.occurrence, status: "cancelled" }), "Non annullato.");
    }
    return run(() => supabase.from("appointments").update({ status: "cancelled" }).eq("id", form.id), "Non annullato.");
  };

  return (
    <form className="stack appt-form" style={{ gap: "0.75rem" }} onSubmit={save}>
      {isSeries && !form.series_id && (
        <div className="seg" role="tablist" aria-label="Cosa modificare">
          <button type="button" role="tab" className="seg-btn" aria-selected={form.scope === "one"} onClick={() => set({ scope: "one" })}>Solo questa volta</button>
          <button type="button" role="tab" className="seg-btn" aria-selected={form.scope === "all"} onClick={() => set({ scope: "all" })}>Tutta la serie</button>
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
      {(!form.id || (!form.series_id && form.scope !== "one")) && (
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
      {form.id && <button type="button" className="btn ghost block" disabled={busy} onClick={cancel}>{isSeries && form.scope === "one" && !form.series_id ? "Annulla solo questa volta" : "Annulla l'appuntamento"}</button>}
    </form>
  );
}
