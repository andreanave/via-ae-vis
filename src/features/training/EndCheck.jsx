import { useEffect, useState } from "react";
import { Check, ChevronRight, CircleAlert } from "lucide-react";
import { supabase } from "../../lib/supabase.js";

// Video già segnalati al coach per la seduta di quel giorno (stessa regola di «Video da caricare» in Oggi).
// null finché non si sa, anche senza rete: in quel caso non si avvisa.
export function useVideosSent(athleteId, day, enabled, refresh) {
  const [names, setNames] = useState(null);
  useEffect(() => {
    if (!enabled || !day) return undefined;
    let active = true;
    supabase.from("messages").select("context").eq("sender_id", athleteId).eq("kind", "post").gte("created_at", `${day}T00:00:00`)
      .then(({ data, error }) => { if (active && !error) setNames((data || []).map(m => m.context).filter(c => c?.type === "video" && c.day === day).map(c => c.exercise)); }, () => {});
    return () => { active = false; };
  }, [athleteId, day, enabled, refresh]);
  return names;
}

// Fine seduta (Nave 22/12): cosa non è stato compilato. Ogni riga riporta all'esercizio; non blocca la chiusura.
export default function EndCheck({ items, onOpen }) {
  if (!items.length) return <p className="end-check-ok"><Check size={18} strokeWidth={2.5} aria-hidden="true" />Tutto compilato</p>;
  return (
    <section className="end-check" aria-labelledby="end-check-title">
      <h2 id="end-check-title"><CircleAlert size={18} strokeWidth={2} aria-hidden="true" />Da completare<span className="num">{items.length}</span></h2>
      <ul className="ios-group">
        {items.map(x => (
          <li key={x.key}>
            <button type="button" className="ios-row" onClick={() => onOpen(x)}>
              <span className="day-field-label">{x.name}<small>{x.text}</small></span>
              <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
