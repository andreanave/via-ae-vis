import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import Band from "../../ui/Band.jsx";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { addDays } from "../../lib/checkinMath.js";
import { formatDay, nameWithNickname, todayIso } from "../../lib/format.js";
import { athleteDigest } from "../../lib/coachDigest.js";
import { useCoachAthletes } from "./AthleteList.jsx";
import ReminderCard from "../reminders/ReminderCard.jsx";

const KIND_LABEL = { meal: "Alimentazione", workout: "Allenamento", move: "Giorni", weight: "Peso" };

// Riepilogo delle variazioni degli ultimi 7 giorni (Nave 10/12). Lo apre la notifica del giorno scelto dal coach,
// ma si può guardare quando si vuole.
export default function DigestPage() {
  const actor = useActor();
  const { athletes } = useCoachAthletes(actor.id);
  const [days, setDays] = useState(7);
  const [data, setData] = useState(undefined);
  const today = todayIso();
  const since = addDays(today, -days);

  useEffect(() => {
    if (!athletes) return;
    const ids = athletes.map(a => a.id);
    if (!ids.length) { setData({}); return; }
    let active = true;
    setData(undefined);
    Promise.all([
      supabase.from("meal_logs").select("athlete_id, day, kind, item_key, item_name, status, choices, note").in("athlete_id", ids).gte("day", since),
      supabase.from("workout_logs").select("athlete_id, performed_on, status, session_name").in("athlete_id", ids).gte("performed_on", since).eq("status", "skipped"),
      supabase.from("schedule_overrides").select("athlete_id, day, kind").in("athlete_id", ids).gte("day", since),
      supabase.from("daily_entries").select("athlete_id, day, values").in("athlete_id", ids).gte("day", addDays(since, -21)),
    ]).then(([m, w, o, e]) => {
      if (!active) return;
      const by = (rows, id) => (rows.data || []).filter(r => r.athlete_id === id);
      setData(Object.fromEntries(ids.map(id => [id, athleteDigest({ meals: by(m, id), workouts: by(w, id), overrides: by(o, id), entries: by(e, id), since })])));
    }).catch(() => active && setData({}));
    return () => { active = false; };
  }, [athletes, since]);

  const withItems = (athletes || []).filter(a => data?.[a.id]?.length);
  const quiet = (athletes || []).filter(a => data && !data[a.id]?.length);

  return (
    <section className="hf-page hf-flow digest">
      <Band eyebrow={`Dal ${formatDay(since)}`} title="Riepilogo variazioni"
        sub="Solo quello che si discosta dal piano: pasti fuori piano o saltati, sedute saltate, giorni spostati, peso cambiato di almeno 1 kg." />
      <div className="seg" role="radiogroup" aria-label="Periodo">
        {[[7, "7 giorni"], [14, "14 giorni"], [30, "30 giorni"]].map(([d, label]) => (
          <button key={d} type="button" role="radio" className="seg-btn" aria-checked={days === d} aria-selected={days === d} onClick={() => setDays(d)}>{label}</button>
        ))}
      </div>
      {data === undefined && <p className="muted">Caricamento…</p>}
      {data && withItems.length === 0 && <div className="notice">Nessuna variazione in questo periodo.</div>}
      {withItems.map(a => (
        <section key={a.id} className="hf-card digest-card" aria-labelledby={`dg-${a.id}`}>
          <Link to={`/atleti/${a.id}`} className="digest-head">
            <h2 id={`dg-${a.id}`} className="hf-card-title">{nameWithNickname(a.full_name, a.nickname) || "Atleta"}</h2>
            <span className="muted num">{data[a.id].length}</span>
            <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
          </Link>
          <ul className="digest-list">
            {data[a.id].map((it, i) => (
              <li key={i}><span className={`digest-kind ${it.kind}`}>{KIND_LABEL[it.kind]}</span><span>{it.text}</span><span className="muted num">{formatDay(it.day)}</span></li>
            ))}
          </ul>
        </section>
      ))}
      {data && quiet.length > 0 && withItems.length > 0 && (
        <p className="muted hint">Senza variazioni: {quiet.map(a => nameWithNickname(a.full_name, a.nickname)).join(", ")}.</p>
      )}
      <ReminderCard userId={actor.id} professional readOnly={actor.assisting} />
    </section>
  );
}
