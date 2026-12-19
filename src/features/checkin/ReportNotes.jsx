import { useCallback, useEffect, useRef, useState } from "react";
import { MessageSquarePlus, MessagesSquare, StickyNote } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { FIELD_BY_KEY } from "../../lib/checkinFields.js";
import { formatDay } from "../../lib/format.js";

// Appunti del coach sul report (Nave 19/12: «sostituire i fogli Excel e Word»): uno per settimana e per voce,
// visibili solo al coach. Si salvano da soli quando si esce dal campo.
export function useReportNotes(athleteId, professionalId, firstWeek, enabled = true) {
  const [notes, setNotes] = useState({});
  const [error, setError] = useState("");
  useEffect(() => {
    if (!enabled || !professionalId || !firstWeek) return undefined;
    let active = true;
    supabase.from("coach_report_notes").select("id, week_end, field_key, body, updated_at")
      .eq("athlete_id", athleteId).eq("coach_id", professionalId).gte("week_end", firstWeek)
      .then(({ data }) => {
        if (!active) return;
        setNotes(Object.fromEntries((data || []).filter(n => n.body.trim()).map(n => [`${n.week_end}|${n.field_key}`, n])));
      });
    return () => { active = false; };
  }, [athleteId, professionalId, firstWeek, enabled]);

  const save = useCallback(async (weekEnd, fieldKey, body) => {
    const k = `${weekEnd}|${fieldKey}`;
    const text = body.trim();
    const { error: err } = text
      ? await supabase.from("coach_report_notes").upsert(
        { coach_id: professionalId, athlete_id: athleteId, week_end: weekEnd, field_key: fieldKey, body: text, updated_at: new Date().toISOString() },
        { onConflict: "coach_id,athlete_id,week_end,field_key" })
      : await supabase.from("coach_report_notes").delete()
        .eq("coach_id", professionalId).eq("athlete_id", athleteId).eq("week_end", weekEnd).eq("field_key", fieldKey);
    if (err) { setError("Appunto non salvato, riprova."); return false; }
    setError("");
    setNotes(cur => {
      const next = { ...cur };
      if (text) next[k] = { ...(cur[k] || {}), week_end: weekEnd, field_key: fieldKey, body: text, updated_at: new Date().toISOString() };
      else delete next[k];
      return next;
    });
    return true;
  }, [athleteId, professionalId]);

  const get = (weekEnd, fieldKey = "") => notes[`${weekEnd}|${fieldKey}`]?.body || "";
  return { notes, get, save, error };
}

// Campo di un appunto: si salva uscendo dal campo, con lo stato accanto.
export function NoteField({ value, onSave, label, placeholder, rows = 3, readOnly, autoFocus }) {
  const [text, setText] = useState(value);
  const [state, setState] = useState("idle");
  const last = useRef(value);
  useEffect(() => { setText(value); last.current = value; }, [value]);
  const commit = async () => {
    if (readOnly || text === last.current) return;
    setState("saving");
    const ok = await onSave(text);
    if (ok) { last.current = text; setState("saved"); } else setState("error");
  };
  return (
    <div className="rn-field">
      <textarea className="input" rows={rows} aria-label={label} placeholder={placeholder} value={text} readOnly={readOnly} autoFocus={autoFocus}
        onChange={e => { setText(e.target.value); setState("idle"); }} onBlur={commit} />
      <span className="rn-state" role="status">{state === "saving" ? "Salvataggio…" : state === "saved" ? "Salvato" : state === "error" ? "Non salvato, riprova" : text !== last.current ? "Si salva quando esci dal campo" : ""}</span>
    </div>
  );
}

const when = iso => new Date(iso).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// Foglio di una casella del report (settimana × voce), come un commento di Excel o Word: il valore,
// l'appunto del coach e i commenti con l'atleta su quella voce, con il pulsante per commentare.
export function CellSheetBody({ weekEnd, fieldKey, value, note, onSaveNote, comments = [], athleteId, names = {}, readOnly, onComment }) {
  const f = FIELD_BY_KEY[fieldKey];
  const roots = comments.filter(c => !c.reply_to);
  const repliesOf = id => comments.filter(c => c.reply_to === id);
  const who = id => (id === athleteId ? names[id] || "Atleta" : names[id] || "Coach");
  return (
    <div className="rn-cell">
      <div className="rn-cell-value">
        <span className="eyebrow">{f?.label || "Settimana"} · fino al {formatDay(weekEnd)}</span>
        {value && <strong className="num">{value}</strong>}
      </div>
      <section className="rn-block">
        <h3><StickyNote size={15} strokeWidth={2} aria-hidden="true" />Il tuo appunto <small>solo tu lo vedi</small></h3>
        <NoteField value={note} onSave={onSaveNote} label={`Appunto su ${f?.label || "la settimana"}`} readOnly={readOnly}
          placeholder="Es. ritenzione dopo la cena fuori, ricontrollare la prossima settimana" />
      </section>
      <section className="rn-block">
        <h3><MessagesSquare size={15} strokeWidth={2} aria-hidden="true" />Commenti con l'atleta</h3>
        {roots.length ? roots.map(c => (
          <article key={c.id} className="rn-comment">
            <header><strong>{who(c.author_id)}</strong><span>{when(c.created_at)}</span></header>
            <p>{c.body}</p>
            {repliesOf(c.id).map(r => (
              <div key={r.id} className={`rn-reply${r.author_id === athleteId ? " athlete" : ""}`}>
                <header><strong>{who(r.author_id)}</strong><span>{when(r.created_at)}</span></header>
                <p>{r.body}</p>
              </div>
            ))}
          </article>
        )) : <p className="muted" style={{ margin: 0 }}>Nessun commento su questa voce.</p>}
        {!readOnly && onComment && (
          <button type="button" className="btn block" onClick={onComment}>
            <MessageSquarePlus size={16} strokeWidth={1.75} aria-hidden="true" />{roots.length ? "Rispondi o commenta" : "Commenta e manda in chat"}
          </button>
        )}
      </section>
    </div>
  );
}
