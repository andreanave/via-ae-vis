import { useEffect, useState } from "react";
import { Check, MessageSquareText } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { fromDay } from "../../lib/datedNotes.js";
import "../../styles/comunicati-1112.css";

// Nota del coach sul cambio di scheda o di dieta (Nave 11/12), in cima al piano nuovo finché l'atleta non la
// segna come letta. area: "training" | "nutrition".
export default function ChangeNoteCard({ athleteId, area }) {
  const actor = useActor();
  const [note, setNote] = useState(null);
  useEffect(() => {
    let active = true;
    supabase.from("plan_changes").select("id, kind, title, changed_on, note, note_at").eq("athlete_id", athleteId).eq("area", area)
      .neq("note", "").is("note_seen_at", null).order("note_at", { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => active && setNote(data || null), () => {});
    return () => { active = false; };
  }, [athleteId, area]);
  if (!note) return null;

  const seen = async () => {
    setNote(null);
    await supabase.rpc("seen_plan_change", { change: note.id });
  };
  const what = area === "nutrition" ? "Dieta nuova" : note.kind === "exercises" ? "Scheda cambiata" : "Scheda nuova";
  const day = fromDay(note.changed_on);
  return (
    <section className="hf-card change-note-card" aria-labelledby={`cn-${note.id}`}>
      <div className="change-note-head">
        <span className="hf-head-icon" aria-hidden="true"><MessageSquareText size={16} strokeWidth={2} /></span>
        <span className="ios-label">
          <small className="eyebrow">{what} {day}</small>
          <strong id={`cn-${note.id}`}>Nota del coach</strong>
        </span>
      </div>
      <p className="change-note-body pre">{note.note}</p>
      {!actor.assisting && (
        <button type="button" className="btn secondary sm" onClick={seen}><Check size={16} strokeWidth={2} aria-hidden="true" />Letta</button>
      )}
    </section>
  );
}
