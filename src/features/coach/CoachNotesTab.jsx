import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarClock, Check, ChevronDown, ListTodo, NotebookPen, Pencil, Plus, Repeat, Search, Send, StickyNote, Trash2, UtensilsCrossed, Wallet } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { formatDay, todayIso } from "../../lib/format.js";
import { addDays } from "../../lib/checkinMath.js";
import { REPEAT_LABEL, TASK_KINDS } from "../../lib/agenda.js";
import { groupNotesByMonth } from "../../lib/datedNotes.js";
import Sheet from "../../ui/Sheet.jsx";
import SwipeRow from "../../ui/SwipeRow.jsx";

// Note e promemoria del coach su un atleta, rifatti (Nave 19/12: «completamente da rifare, ci sono grossi
// problemi di aspetto e funzioni rimaste indietro»). Tre riquadri: promemoria (con tipo, ripetizione,
// «al prossimo check», modifica ed eliminazione), diario per data (visite, telefonate) con ricerca,
// nota generale che si salva da sola. In fondo il link Telegram per i video.

const KIND_ICON = { task: ListTodo, payment: Wallet, nutrition: UtensilsCrossed, note: StickyNote };
const KIND_LABEL = Object.fromEntries(TASK_KINDS);
const dueChips = today => [
  ["Oggi", today], ["Domani", addDays(today, 1)], ["Tra una settimana", addDays(today, 7)], ["Senza data", ""],
];
const shortDay = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { day: "numeric", month: "short" });

function dueLabel(t, today) {
  if (!t.due_on) return t.next_check ? "al prossimo check" : "";
  if (t.due_on < today) return `scaduto ${shortDay(t.due_on)}`;
  if (t.due_on === today) return "oggi";
  if (t.due_on === addDays(today, 1)) return "domani";
  return shortDay(t.due_on);
}

// Foglio di un promemoria: nuovo o da modificare.
function TaskSheet({ task, onClose, onSave, onDelete }) {
  const today = todayIso();
  const [f, setF] = useState(task);
  const [from, setFrom] = useState(task);
  // Bozza allineata subito al promemoria aperto (niente render con la bozza vuota).
  if (task !== from) { setFrom(task); setF(task); }
  if (!task || !f) return <Sheet open={false} onClose={onClose} title="" />;
  const set = patch => setF(x => ({ ...x, ...patch }));
  const valid = f.title.trim() && (!f.repeat || f.due_on);
  return (
    <Sheet open onClose={onClose} title={task.id ? "Promemoria" : "Nuovo promemoria"}>
      <form className="cn-form" onSubmit={e => { e.preventDefault(); if (valid) onSave(f); }}>
        <input className="input cn-title" autoFocus={!task.id} placeholder="Es. aggiornare la scheda, chiedere le foto" aria-label="Cosa ricordare"
          value={f.title} maxLength={300} onChange={e => set({ title: e.target.value })} />
        <div className="cn-label">Quando</div>
        <div className="cn-chips" role="group" aria-label="Scadenza">
          {dueChips(today).map(([label, d]) => (
            <button key={label} type="button" className="cn-chip" aria-pressed={(f.due_on || "") === d} onClick={() => set({ due_on: d, repeat: d ? f.repeat : "" })}>{label}</button>
          ))}
          <label className="cn-chip cn-date">
            <CalendarClock size={15} strokeWidth={1.75} aria-hidden="true" />
            <span>{f.due_on && !dueChips(today).some(([, d]) => d === f.due_on) ? shortDay(f.due_on) : "Altra data"}</span>
            <input type="date" value={f.due_on || ""} onChange={e => set({ due_on: e.target.value })} aria-label="Scegli la data" />
          </label>
        </div>
        <label className="cn-switch">
          <span><strong>Riprendi al prossimo check</strong><small>Te lo ricorda quando arriva il report dell'atleta</small></span>
          <input type="checkbox" role="switch" className="ios-switch" checked={f.next_check} onChange={e => set({ next_check: e.target.checked })} />
        </label>
        <div className="cn-label">Tipo</div>
        <div className="cn-chips" role="group" aria-label="Tipo">
          {TASK_KINDS.map(([k, label]) => {
            const Icon = KIND_ICON[k];
            return <button key={k} type="button" className="cn-chip" aria-pressed={f.kind === k} onClick={() => set({ kind: k })}><Icon size={15} strokeWidth={1.75} aria-hidden="true" />{label}</button>;
          })}
        </div>
        <div className="cn-label">Si ripete</div>
        <div className="cn-chips" role="group" aria-label="Ripetizione">
          {[["", "No"], ...Object.entries(REPEAT_LABEL)].map(([k, label]) => (
            <button key={k || "no"} type="button" className="cn-chip" aria-pressed={(f.repeat || "") === k} disabled={k && !f.due_on}
              onClick={() => set({ repeat: k })}>{k ? label.replace(/^ogni /, "Ogni ") : label}</button>
          ))}
        </div>
        {f.repeat && !f.due_on && <p className="error" style={{ margin: 0 }}>Per ripeterlo scegli una data.</p>}
        <div className="sheet-cta cn-actions">
          <button type="submit" className="btn block" disabled={!valid}>{task.id ? "Salva" : "Aggiungi il promemoria"}</button>
          {task.id && <button type="button" className="btn ghost block danger" onClick={() => onDelete(task)}><Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />Elimina</button>}
        </div>
      </form>
    </Sheet>
  );
}

function Tasks({ athleteId, professionalId, readOnly, onCount }) {
  const [tasks, setTasks] = useState(null);
  const [done, setDone] = useState([]);
  const [showDone, setShowDone] = useState(false);
  const [quick, setQuick] = useState("");
  const [sheet, setSheet] = useState(null);
  const [error, setError] = useState("");
  const [leaving, setLeaving] = useState([]);
  const today = todayIso();

  const load = useCallback(async () => {
    const [open, closed] = await Promise.all([
      supabase.from("coach_tasks").select("*").eq("professional_id", professionalId).eq("athlete_id", athleteId).is("done_at", null)
        .order("due_on", { ascending: true, nullsFirst: false }).order("created_at"),
      supabase.from("coach_tasks").select("id, title, due_on, done_at, kind").eq("professional_id", professionalId).eq("athlete_id", athleteId)
        .not("done_at", "is", null).order("done_at", { ascending: false }).limit(50),
    ]);
    if (open.error) setError("Non riesco a caricare i promemoria.");
    setTasks(open.data || []); setDone(closed.data || []);
    onCount?.((open.data || []).length);
  }, [athleteId, professionalId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const save = async f => {
    const row = { title: f.title.trim(), due_on: f.due_on || null, kind: f.kind || "task", repeat: f.repeat || null, next_check: Boolean(f.next_check) };
    const { error: err } = f.id
      ? await supabase.from("coach_tasks").update(row).eq("id", f.id)
      : await supabase.from("coach_tasks").insert({ ...row, professional_id: professionalId, athlete_id: athleteId });
    if (err) { setError("Non riesco a salvare il promemoria."); return; }
    setError(""); setSheet(null); setQuick(""); load();
  };
  const addQuick = e => {
    e.preventDefault();
    if (quick.trim()) save({ title: quick, due_on: addDays(today, 1), kind: "task", repeat: "", next_check: false });
  };
  const complete = async t => {
    setLeaving(l => [...l, t.id]);
    navigator.vibrate?.(8);
    const { error: err } = await supabase.from("coach_tasks").update({ done_at: new Date().toISOString() }).eq("id", t.id);
    if (err) setError("Non riesco a segnarlo come fatto.");
    setTimeout(() => { setLeaving(l => l.filter(x => x !== t.id)); load(); }, 380);
  };
  const postpone = async t => {
    const due = addDays(t.due_on && t.due_on > today ? t.due_on : today, 1);
    await supabase.from("coach_tasks").update({ due_on: due }).eq("id", t.id);
    load();
  };
  const reopen = async t => { await supabase.from("coach_tasks").update({ done_at: null }).eq("id", t.id); load(); };
  const remove = async t => {
    const { error: err } = await supabase.from("coach_tasks").delete().eq("id", t.id);
    if (err) { setError("Non riesco a eliminarlo."); return; }
    setSheet(null); load();
  };

  const late = (tasks || []).filter(t => t.due_on && t.due_on < today).length;
  return (
    <section className="cn-card" aria-labelledby="cn-tasks">
      <header className="cn-head">
        <h3 id="cn-tasks"><span className="cn-icon" aria-hidden="true"><ListTodo size={16} strokeWidth={2} /></span>Promemoria
          {tasks?.length ? <span className="cn-count num">{tasks.length}</span> : null}
          {late ? <span className="cn-late">{late} scadut{late === 1 ? "o" : "i"}</span> : null}
        </h3>
        {!readOnly && (
          <button type="button" className="cn-add" onClick={() => setSheet({ title: quick, due_on: addDays(today, 1), kind: "task", repeat: "", next_check: false })}>
            <Plus size={16} strokeWidth={2.25} aria-hidden="true" />Nuovo
          </button>
        )}
      </header>
      {error && <div className="notice error" role="alert">{error}</div>}
      {!readOnly && (
        <form className="cn-quick" onSubmit={addQuick}>
          <input className="input" placeholder="Scrivi e premi invio: scade domani" aria-label="Promemoria veloce" value={quick} maxLength={300}
            onChange={e => setQuick(e.target.value)} />
          <button type="submit" className="cn-quick-send" aria-label="Aggiungi il promemoria" disabled={!quick.trim()}><Send size={16} strokeWidth={2} aria-hidden="true" /></button>
        </form>
      )}
      {tasks === null ? <p className="muted">Caricamento…</p> : tasks.length === 0 ? (
        <p className="cn-empty">Niente in sospeso.</p>
      ) : (
        <ul className="cn-tasks">
          {tasks.map(t => {
            const Icon = KIND_ICON[t.kind] || ListTodo;
            const lbl = dueLabel(t, today);
            return (
              <li key={t.id} className={leaving.includes(t.id) ? "leaving" : ""}>
                <SwipeRow disabled={readOnly} menuLabel={`Azioni per ${t.title}`} actions={[
                  { label: "Domani", icon: CalendarClock, tone: "neutral", onSelect: () => postpone(t) },
                  { label: "Fatto", icon: Check, tone: "accent", onSelect: () => complete(t) },
                ]}>
                  <div className="cn-task">
                    <button type="button" className="cn-check" aria-label={`Segna come fatto: ${t.title}`} disabled={readOnly} onClick={() => complete(t)}>
                      <Check size={14} strokeWidth={3} aria-hidden="true" />
                    </button>
                    <button type="button" className="cn-task-main" disabled={readOnly} onClick={() => setSheet({ ...t, due_on: t.due_on || "", repeat: t.repeat || "" })}>
                      <span className="cn-task-title">{t.title}</span>
                      <span className="cn-task-meta">
                        {t.kind && t.kind !== "task" && <span className="cn-tag"><Icon size={12} strokeWidth={2} aria-hidden="true" />{KIND_LABEL[t.kind]}</span>}
                        {lbl && <span className={`cn-due${t.due_on && t.due_on < today ? " late" : t.due_on === today ? " today" : ""}`}>{lbl}</span>}
                        {t.next_check && t.due_on && <span className="cn-tag">al check</span>}
                        {t.repeat && <span className="cn-tag"><Repeat size={12} strokeWidth={2} aria-hidden="true" />{REPEAT_LABEL[t.repeat]}</span>}
                      </span>
                    </button>
                  </div>
                </SwipeRow>
              </li>
            );
          })}
        </ul>
      )}
      {done.length > 0 && (
        <div className="cn-done">
          <button type="button" className="cn-done-toggle" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>
            <ChevronDown size={16} strokeWidth={2} aria-hidden="true" />Fatti ({done.length})
          </button>
          {showDone && (
            <ul className="cn-tasks done">
              {done.map(t => (
                <li key={t.id}>
                  <div className="cn-task">
                    <button type="button" className="cn-check on" aria-label={`Riapri: ${t.title}`} disabled={readOnly} onClick={() => reopen(t)}>
                      <Check size={14} strokeWidth={3} aria-hidden="true" />
                    </button>
                    <span className="cn-task-main static"><span className="cn-task-title">{t.title}</span>
                      <span className="cn-task-meta"><span className="cn-due">fatto {formatDay(t.done_at.slice(0, 10))}</span></span></span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <TaskSheet task={sheet} onClose={() => setSheet(null)} onSave={save} onDelete={remove} />
    </section>
  );
}

// Diario del coach: una voce per visita, telefonata o cosa da ricordare, in ordine di data, con ricerca.
function Diary({ athleteId, professionalId, readOnly }) {
  const [notes, setNotes] = useState(null);
  const [editing, setEditing] = useState(null);
  const [query, setQuery] = useState("");
  const [state, setState] = useState("");
  const load = useCallback(() => supabase.from("coach_note_entries").select("id, noted_on, body, updated_at")
    .eq("athlete_id", athleteId).eq("professional_id", professionalId)
    .order("noted_on", { ascending: false }).order("created_at", { ascending: false })
    .then(({ data }) => setNotes(data || []), () => setNotes([])), [athleteId, professionalId]);
  useEffect(() => { load(); }, [load]);

  const save = async e => {
    e.preventDefault();
    if (!editing.body.trim()) return;
    setState("saving");
    const row = { noted_on: editing.noted_on || todayIso(), body: editing.body.trim(), updated_at: new Date().toISOString() };
    const { error } = editing.id
      ? await supabase.from("coach_note_entries").update(row).eq("id", editing.id)
      : await supabase.from("coach_note_entries").insert({ ...row, athlete_id: athleteId, professional_id: professionalId });
    if (error) { setState("error"); return; }
    setEditing(null); setState(""); load();
  };
  const remove = async id => {
    const { error } = await supabase.from("coach_note_entries").delete().eq("id", id);
    if (!error) { setEditing(null); load(); }
  };

  const q = query.trim().toLowerCase();
  const shown = (notes || []).filter(n => !q || n.body.toLowerCase().includes(q));
  return (
    <section className="cn-card" aria-labelledby="cn-diary">
      <header className="cn-head">
        <h3 id="cn-diary"><span className="cn-icon" aria-hidden="true"><NotebookPen size={16} strokeWidth={2} /></span>Diario
          {notes?.length ? <span className="cn-count num">{notes.length}</span> : null}
        </h3>
        {!readOnly && (
          <button type="button" className="cn-add" onClick={() => setEditing({ noted_on: todayIso(), body: "" })}>
            <Plus size={16} strokeWidth={2.25} aria-hidden="true" />Nuova nota
          </button>
        )}
      </header>
      <p className="cn-sub">Visite, telefonate e cose da ricordare, con la loro data. Solo tu le vedi.</p>
      {(notes?.length || 0) > 3 && (
        <label className="cn-search">
          <Search size={16} strokeWidth={1.75} aria-hidden="true" />
          <input type="search" placeholder="Cerca nel diario" aria-label="Cerca nel diario" value={query} onChange={e => setQuery(e.target.value)} />
        </label>
      )}
      {notes === null ? <p className="muted">Caricamento…</p> : shown.length === 0 ? (
        <p className="cn-empty">{q ? "Nessuna nota con queste parole." : "Ancora nessuna nota."}</p>
      ) : groupNotesByMonth(shown).map(g => (
        <div key={g.month} className="cn-month">
          <h4>{g.label}</h4>
          <ol className="cn-timeline">
            {g.notes.map(n => (
              <li key={n.id}>
                <span className="cn-day num">{shortDay(n.noted_on)}</span>
                <button type="button" className="cn-entry" disabled={readOnly} onClick={() => setEditing({ id: n.id, noted_on: n.noted_on, body: n.body })}>
                  <span className="pre">{n.body}</span>
                  {!readOnly && <Pencil size={14} strokeWidth={1.75} aria-hidden="true" />}
                </button>
              </li>
            ))}
          </ol>
        </div>
      ))}
      <Sheet open={Boolean(editing)} onClose={() => { setEditing(null); setState(""); }} title={editing?.id ? "Nota del diario" : "Nuova nota"}>
        {editing && (
          <form className="cn-form" onSubmit={save}>
            <div className="cn-chips" role="group" aria-label="Data">
              {[["Oggi", todayIso()], ["Ieri", addDays(todayIso(), -1)]].map(([label, d]) => (
                <button key={label} type="button" className="cn-chip" aria-pressed={editing.noted_on === d} onClick={() => setEditing({ ...editing, noted_on: d })}>{label}</button>
              ))}
              <label className="cn-chip cn-date">
                <CalendarClock size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>{![todayIso(), addDays(todayIso(), -1)].includes(editing.noted_on) ? shortDay(editing.noted_on) : "Altra data"}</span>
                <input type="date" value={editing.noted_on} max={todayIso()} onChange={e => setEditing({ ...editing, noted_on: e.target.value })} aria-label="Scegli la data" />
              </label>
            </div>
            <textarea className="input" rows={6} autoFocus maxLength={4000} aria-label="Testo della nota"
              placeholder="Es. Prima visita: obiettivo gara di marzo, spalla destra da tenere d'occhio."
              value={editing.body} onChange={e => setEditing({ ...editing, body: e.target.value })} />
            {state === "error" && <div className="notice error" role="alert">Non riesco a salvare la nota. Riprova.</div>}
            <div className="sheet-cta cn-actions">
              <button type="submit" className="btn block" disabled={!editing.body.trim() || state === "saving"}>{state === "saving" ? "Salvataggio…" : "Salva"}</button>
              {editing.id && <button type="button" className="btn ghost block danger" onClick={() => remove(editing.id)}><Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />Elimina</button>}
            </div>
          </form>
        )}
      </Sheet>
    </section>
  );
}

// Nota generale: si salva da sola mentre scrivi (dopo un attimo di pausa) e uscendo dal campo.
function GeneralNote({ athleteId, professionalId, initial, readOnly, onSaved }) {
  const [text, setText] = useState(initial);
  const [state, setState] = useState("idle");
  const saved = useRef(initial);
  const timer = useRef(null);
  // Solo un cambio arrivato da fuori (non la conferma del nostro salvataggio) riscrive il testo.
  useEffect(() => { if (initial !== saved.current) { setText(initial); saved.current = initial; } }, [initial]);
  const commit = async (value = text) => {
    clearTimeout(timer.current);
    if (readOnly || value === saved.current) return;
    setState("saving");
    const { error } = await supabase.from("coach_notes").upsert({ athlete_id: athleteId, professional_id: professionalId, body: value, updated_at: new Date().toISOString() });
    if (error) { setState("error"); return; }
    saved.current = value; setState("saved"); onSaved?.(value);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <section className="cn-card cn-sticky" aria-labelledby="cn-general">
      <header className="cn-head">
        <h3 id="cn-general"><span className="cn-icon" aria-hidden="true"><StickyNote size={16} strokeWidth={2} /></span>Nota generale</h3>
        <span className="cn-state" role="status">{state === "saving" ? "Salvataggio…" : state === "saved" ? "Salvata" : state === "error" ? "Non salvata, riprova" : ""}</span>
      </header>
      <textarea className="cn-paper" rows={7} aria-label="Nota generale sull'atleta" value={text} readOnly={readOnly}
        placeholder="Quello che vale sempre: lavoro, orari, preferenze, cose da non dimenticare. Solo tu la vedi."
        onChange={e => { const v = e.target.value; setText(v); setState("idle"); clearTimeout(timer.current); timer.current = setTimeout(() => commit(v), 1200); }}
        onBlur={() => commit()} />
    </section>
  );
}

export default function CoachNotesTab({ athleteId, professionalId, readOnly, note, onNoteSaved, link, onTaskCount, telegramSlot }) {
  return (
    <div className="cn-grid">
      <div className="cn-col">
        <Tasks athleteId={athleteId} professionalId={professionalId} readOnly={readOnly} onCount={onTaskCount} />
        <GeneralNote athleteId={athleteId} professionalId={professionalId} initial={note} readOnly={readOnly} onSaved={onNoteSaved} />
      </div>
      <div className="cn-col">
        <Diary athleteId={athleteId} professionalId={professionalId} readOnly={readOnly} />
        {telegramSlot}
      </div>
    </div>
  );
}
