import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { todayIso } from "../../lib/format.js";
import { groupNotesByMonth } from "../../lib/datedNotes.js";
import "../../styles/comunicati-1112.css";

// Note private del coach divise per data, come una cartella dell'atleta (Nave 11/12). L'atleta non le vede.
export default function DatedNotes({ athleteId, professionalId, readOnly, limit }) {
  const [notes, setNotes] = useState(null);
  const [editing, setEditing] = useState(null); // { id?, noted_on, body }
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

  if (notes === null) return <p className="muted">Caricamento…</p>;
  const shown = limit ? notes.slice(0, limit) : notes;
  const editor = editing && (
    <form className="dated-note-form" onSubmit={save}>
      <div className="dated-note-row">
        <label htmlFor="dn-day" className="eyebrow">Data</label>
        <input id="dn-day" type="date" className="input" value={editing.noted_on} max={todayIso()}
          onChange={e => setEditing({ ...editing, noted_on: e.target.value })} />
      </div>
      <textarea className="input" rows={4} autoFocus maxLength={4000} aria-label="Testo della nota" placeholder="Es. Prima visita: obiettivo gara di marzo, spalla destra da tenere d'occhio."
        value={editing.body} onChange={e => setEditing({ ...editing, body: e.target.value })} />
      {state === "error" && <div className="notice error" role="alert">Non riesco a salvare la nota. Riprova.</div>}
      <div className="dated-note-actions">
        <button type="submit" className="btn sm" disabled={!editing.body.trim() || state === "saving"}>{state === "saving" ? "Salvataggio…" : "Salva"}</button>
        <button type="button" className="btn ghost sm" onClick={() => { setEditing(null); setState(""); }}>Annulla</button>
        {editing.id && <button type="button" className="btn link danger sm" onClick={() => remove(editing.id)}><Trash2 size={15} strokeWidth={1.75} aria-hidden="true" />Elimina</button>}
      </div>
    </form>
  );

  return (
    <div className="dated-notes">
      {!readOnly && !editing && !limit && (
        <button type="button" className="btn secondary sm" onClick={() => setEditing({ noted_on: todayIso(), body: "" })}>
          <Plus size={16} strokeWidth={2} aria-hidden="true" />Nuova nota
        </button>
      )}
      {editing && !editing.id && editor}
      {notes.length === 0 && !editing && <p className="muted" style={{ margin: 0 }}>Nessuna nota. Una per ogni visita, telefonata o cosa da ricordare.</p>}
      {groupNotesByMonth(shown).map(g => (
        <section key={g.month} className="dated-note-month">
          <h4 className="eyebrow">{g.label}</h4>
          <ul>
            {g.notes.map(n => (
              <li key={n.id}>
                {editing?.id === n.id ? editor : (
                  <div className="dated-note">
                    <span className="num dated-note-day">{new Date(`${n.noted_on}T12:00:00`).toLocaleDateString("it-IT", { day: "numeric", month: "short" })}</span>
                    <p className="pre">{n.body}</p>
                    {!readOnly && !limit && (
                      <button type="button" className="icon-btn" aria-label="Modifica la nota" onClick={() => setEditing({ id: n.id, noted_on: n.noted_on, body: n.body })}>
                        <Pencil size={16} strokeWidth={1.75} />
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
