import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { CalendarClock } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { occurrences, timeOf } from "../../lib/agenda.js";

const DAY = 864e5;
const when = iso => new Date(iso).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });

// Prossimo appuntamento che il coach ha condiviso con l'atleta. Con ?a=ID (link della notifica) mostra quello.
export default function NextAppointment({ athleteId }) {
  const [rows, setRows] = useState(null);
  const focus = new URLSearchParams(useLocation().search).get("a");

  useEffect(() => {
    let active = true;
    supabase.from("appointments").select("*").eq("athlete_id", athleteId).eq("shared", true)
      .then(({ data }) => active && setRows(data || []));
    return () => { active = false; };
  }, [athleteId]);

  if (!rows?.length) return null;
  const list = occurrences(rows, new Date(Date.now() - 2 * 36e5), new Date(Date.now() + 60 * DAY));
  const o = (focus && list.find(x => x.id === focus || x.series_id === focus)) || list[0];
  if (!o) return null;
  return (
    <section className="panel next-appt" aria-label="Prossimo appuntamento">
      <CalendarClock size={22} strokeWidth={1.5} aria-hidden="true" />
      <span className="appt-main">
        <span className="eyebrow">Prossimo appuntamento</span>
        <strong>{o.title}</strong>
        <small className="muted"><span className="num">{timeOf(o.start)}</span> · {when(o.start)} · {o.duration_min} min</small>
      </span>
    </section>
  );
}
