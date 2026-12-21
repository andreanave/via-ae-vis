import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, ClipboardList, Dumbbell, NotebookPen, Scale } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { addDays } from "../../lib/checkinMath.js";
import { todayIso } from "../../lib/format.js";
import { asideWeight } from "../../lib/announcements.js";
import DatedNotes from "../coach/DatedNotes.jsx";
import "../../styles/comunicati-1112.css";

const day = iso => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short" }) : "—");
const kg = v => (v == null ? "—" : `${v.toLocaleString("it-IT", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} kg`);

// Dati dell'atleta accanto alla chat, per il coach su PC (Nave 11/12).
export default function AthleteAside({ linkId, professionalId, readOnly, inCard = false }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    let active = true;
    (async () => {
      const { data: link } = await supabase.from("care_links").select("athlete_id, modules").eq("id", linkId).maybeSingle();
      if (!link) { if (active) setD({ missing: true }); return; }
      const a = link.athlete_id, today = todayIso();
      const [weekly, entries, workout, note] = await Promise.all([
        supabase.from("weekly_checkins").select("week_end, status, confirmed_at").eq("athlete_id", a).order("week_end", { ascending: false }).limit(1).maybeSingle().then(r => r.data),
        supabase.from("daily_entries").select("day, moment, values").eq("athlete_id", a).gte("day", addDays(today, -13)).then(r => r.data || []),
        supabase.from("workout_logs").select("performed_on, session_name, status").eq("athlete_id", a).neq("status", "in_progress").order("performed_on", { ascending: false }).limit(1).maybeSingle().then(r => r.data),
        supabase.from("coach_notes").select("body").eq("athlete_id", a).eq("professional_id", professionalId).maybeSingle().then(r => r.data?.body || ""),
      ]);
      if (active) setD({ athleteId: a, modules: link.modules || [], weekly, weight: asideWeight(entries, today), workout, note });
    })().catch(() => active && setD({ missing: true }));
    return () => { active = false; };
  }, [linkId, professionalId]);

  if (!d) return <aside className="athlete-aside"><p className="muted">Caricamento…</p></aside>;
  if (d.missing) return null;
  const w = d.weight;
  return (
    <aside className="athlete-aside" aria-label="Dati dell'atleta">
      {!inCard && <Link to={`/atleti/${d.athleteId}`} className="aside-open">Apri la scheda dell'atleta<ChevronRight size={16} strokeWidth={2} aria-hidden="true" /></Link>}
      <ul className="aside-facts">
        {d.modules.includes("checkin") && (
          <li>
            <ClipboardList size={18} strokeWidth={1.6} aria-hidden="true" />
            <span><small>Ultimo check-in settimanale</small>
              {d.weekly ? <strong>{d.weekly.status === "confirmed" ? `Inviato ${day(d.weekly.confirmed_at)}` : `In bozza, settimana al ${day(d.weekly.week_end)}`}</strong> : <strong>Nessuno</strong>}</span>
          </li>
        )}
        <li>
          <Scale size={18} strokeWidth={1.6} aria-hidden="true" />
          <span><small>Peso</small>
            <strong className="num">{kg(w.last?.value)}{w.last ? <span className="muted"> · {day(w.last.day)}</span> : null}</strong>
            {w.avg7 != null && <span className="muted num">Media 7 giorni {kg(w.avg7)}{w.delta != null ? ` (${w.delta > 0 ? "+" : ""}${w.delta.toLocaleString("it-IT", { maximumFractionDigits: 1 })} sulla settimana prima)` : ""}</span>}</span>
        </li>
        {d.modules.includes("training") && (
          <li>
            <Dumbbell size={18} strokeWidth={1.6} aria-hidden="true" />
            <span><small>Ultima seduta</small>
              {d.workout ? <strong>{d.workout.session_name || "Seduta"} · {day(d.workout.performed_on)}{d.workout.status === "skipped" ? " (saltata)" : ""}</strong> : <strong>Nessuna</strong>}</span>
          </li>
        )}
      </ul>
      <section className="aside-notes">
        <h3 className="eyebrow"><NotebookPen size={14} strokeWidth={1.75} aria-hidden="true" /> Note private</h3>
        {d.note && <p className="aside-general pre">{d.note}</p>}
        <DatedNotes athleteId={d.athleteId} professionalId={professionalId} readOnly={readOnly} limit={3} />
      </section>
    </aside>
  );
}
