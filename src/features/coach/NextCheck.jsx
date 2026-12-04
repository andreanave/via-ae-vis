import { useEffect, useState } from "react";
import { Flag } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { formatDay } from "../../lib/format.js";

// "Riprendi al prossimo check" (Consegna 2/12): in apertura della scheda il coach ritrova gli appunti segnati.
export default function NextCheck({ athleteId, professionalId, readOnly, onAdd, refreshKey }) {
  const [items, setItems] = useState(null);
  useEffect(() => {
    let active = true;
    supabase.from("coach_tasks").select("id, title, due_on").eq("professional_id", professionalId).eq("athlete_id", athleteId)
      .eq("next_check", true).is("done_at", null).order("created_at")
      .then(({ data }) => active && setItems(data || []));
    return () => { active = false; };
  }, [athleteId, professionalId, refreshKey]);
  const done = async id => {
    setItems(cur => cur.filter(t => t.id !== id));
    await supabase.from("coach_tasks").update({ done_at: new Date().toISOString() }).eq("id", id);
  };
  if (!items) return null;
  return (
    <section className="panel next-check" aria-labelledby="p-next-check">
      <div className="section-head">
        <h2 id="p-next-check" className="panel-title"><Flag size={18} strokeWidth={1.75} aria-hidden="true" />Da riprendere al check</h2>
        {!readOnly && <button type="button" className="btn link" onClick={onAdd}>Aggiungi</button>}
      </div>
      {items.length === 0 && <p className="muted" style={{ margin: 0 }}>Niente segnato. Nei promemoria spunta "Riprendi al prossimo check".</p>}
      {items.length > 0 && (
        <ul className="lines">
          {items.map(t => (
            <li key={t.id} className="task">
              {!readOnly && <input type="checkbox" className="check" aria-label={`Fatto: ${t.title}`} onChange={() => done(t.id)} />}
              <span style={{ flex: 1 }}>{t.title}</span>
              {t.due_on && <span className="num due">{formatDay(t.due_on)}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
