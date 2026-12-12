import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Megaphone, Pin } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { pinnedByCoach } from "../../lib/announcements.js";
import "../../styles/comunicati-1112.css";

// Messaggi fissati dal coach (e comunicati) in cima alla Home dell'atleta (Nave 11/12). Toccandoli si apre
// la chat su quel messaggio; spariscono quando il coach li toglie dai fissati.
export default function CoachPinned({ athleteId }) {
  const [items, setItems] = useState([]);
  useEffect(() => {
    let active = true;
    (async () => {
      const { data: links } = await supabase.from("care_links").select("id, professional_id").eq("athlete_id", athleteId).eq("status", "active");
      if (!links?.length) return;
      const { data: msgs } = await supabase.from("messages").select("id, care_link_id, body, kind, pinned_at, pinned_by, created_at")
        .in("care_link_id", links.map(l => l.id)).not("pinned_at", "is", null).order("pinned_at", { ascending: false }).limit(10);
      if (active) setItems(pinnedByCoach(msgs || [], links).slice(0, 2));
    })().catch(() => {});
    return () => { active = false; };
  }, [athleteId]);

  if (!items.length) return null;
  return (
    <section className="coach-pinned" aria-label="Fissati dal coach">
      {items.map(m => {
        const Icon = m.kind === "announcement" ? Megaphone : Pin;
        return (
          <Link key={m.id} to={`/messaggi/${m.care_link_id}?m=${m.id}`} className={`hf-card coach-pinned-card${m.kind === "announcement" ? " announcement" : ""}`}>
            <span className="hf-head-icon" aria-hidden="true"><Icon size={16} strokeWidth={2} /></span>
            <span className="ios-label">
              <small className="eyebrow">{m.kind === "announcement" ? "Comunicato del coach" : "Fissato dal coach"}</small>
              <span className="coach-pinned-body">{m.body}</span>
            </span>
            <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />
          </Link>
        );
      })}
    </section>
  );
}
