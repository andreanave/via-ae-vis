import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { callName } from "../../lib/format.js";

// Atleta precedente e successivo, in ordine di nome, restando nella stessa sezione (Nave 19/12: muoversi
// tra le schede senza tornare ogni volta all'elenco).
export default function AthleteSwitcher({ professionalId, athleteId, section }) {
  const [list, setList] = useState([]);
  useEffect(() => {
    let active = true;
    supabase.from("care_links").select("athlete:profiles!care_links_athlete_id_fkey(id, full_name, nickname)")
      .eq("professional_id", professionalId).eq("status", "active")
      .then(({ data }) => {
        if (!active) return;
        const people = (data || []).map(r => r.athlete).filter(Boolean)
          .sort((a, b) => (a.full_name || "").localeCompare(b.full_name || "", "it"));
        setList(people);
      });
    return () => { active = false; };
  }, [professionalId]);

  const i = list.findIndex(a => a.id === athleteId);
  if (i < 0 || list.length < 2) return null;
  const prev = list[(i - 1 + list.length) % list.length];
  const next = list[(i + 1) % list.length];
  const to = a => `/atleti/${a.id}${section ? `?sezione=${section}` : ""}`;
  const name = a => callName(a.full_name, a.nickname) || "Atleta";
  return (
    <nav className="athlete-switch" aria-label="Altri atleti">
      <Link to={to(prev)} className="athlete-switch-btn" aria-label={`Atleta precedente: ${name(prev)}`} data-go="prev" title={`${name(prev)} (tasto K)`}>
        <ChevronLeft size={18} strokeWidth={2} aria-hidden="true" />
      </Link>
      <span className="athlete-switch-pos num">{i + 1} di {list.length}</span>
      <Link to={to(next)} className="athlete-switch-btn" aria-label={`Atleta successivo: ${name(next)}`} data-go="next" title={`${name(next)} (tasto J)`}>
        <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
      </Link>
    </nav>
  );
}
