import { useEffect, useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { todayIso } from "../../lib/format.js";
import { groupVolume, lastWeeks } from "../../lib/groupVolume.js";

// Volume allenante per gruppo muscolare (Nave 19/12), in cima alla sezione Allenamento della scheda atleta:
// una barra per gruppo (addominali, bicipiti, tricipiti, deltoidi...), con serie allenanti o kg × ripetizioni
// a settimana, sull'ultima settimana o in media su 4 o 12 settimane.
const PERIODS = [[1, "Ultima settimana"], [4, "4 settimane"], [12, "3 mesi"]];
const fmt = (v, d = 0) => Number(v).toLocaleString("it-IT", { maximumFractionDigits: d, useGrouping: "always" });

export default function GroupVolume({ athleteId }) {
  const [weeks, setWeeks] = useState(4);
  const [metric, setMetric] = useState("sets");
  const [data, setData] = useState(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const today = todayIso();
      const { from } = lastWeeks(today, 12);
      const [{ data: workouts }, { data: catalog }] = await Promise.all([
        supabase.from("workout_logs").select("id, performed_on, status").eq("athlete_id", athleteId).gte("performed_on", from),
        supabase.from("exercises").select("name, muscle_group"),
      ]);
      const ids = (workouts || []).filter(w => w.status === "done").map(w => w.id);
      const sets = [];
      for (let k = 0; k < ids.length; k += 150) {
        const { data: rows } = await supabase.from("set_logs").select("workout_id, exercise_name, load, reps, kind, done_at").in("workout_id", ids.slice(k, k + 150));
        sets.push(...(rows || []));
      }
      if (alive) setData({ today, workouts: workouts || [], sets, catalog: catalog || [] });
    })().catch(() => alive && setData({ today: todayIso(), workouts: [], sets: [], catalog: [] }));
    return () => { alive = false; };
  }, [athleteId]);

  const rows = useMemo(() => (data ? groupVolume({ ...data, ...lastWeeks(data.today, weeks) }) : []), [data, weeks]);
  const value = r => (metric === "sets" ? r.perWeek.sets : r.perWeek.volume);
  const max = Math.max(1, ...rows.map(value));
  const unit = metric === "sets" ? "serie" : "kg";

  return (
    <section className="hf-card gv" aria-labelledby="gv-title">
      <div className="hf-head">
        <span className="hf-head-icon" aria-hidden="true"><BarChart3 size={16} strokeWidth={2} /></span>
        <h2 id="gv-title" className="eyebrow-title">Volume per gruppo muscolare</h2>
      </div>
      <div className="gv-tools">
        <div className="seg" role="radiogroup" aria-label="Periodo">
          {PERIODS.map(([n, label]) => (
            <button key={n} type="button" role="radio" className="seg-btn" aria-checked={weeks === n} onClick={() => setWeeks(n)}>{label}</button>
          ))}
        </div>
        <div className="seg" role="radiogroup" aria-label="Misura">
          <button type="button" role="radio" className="seg-btn" aria-checked={metric === "sets"} onClick={() => setMetric("sets")}>Serie</button>
          <button type="button" role="radio" className="seg-btn" aria-checked={metric === "volume"} onClick={() => setMetric("volume")}>Kg × rip.</button>
        </div>
      </div>
      {!data && <p className="muted" style={{ margin: 0 }}>Caricamento…</p>}
      {data && rows.length === 0 && <p className="muted" style={{ margin: 0 }}>Nessuna serie allenante registrata nel periodo.</p>}
      {rows.length > 0 && (
        <>
          <p className="muted hint gv-note">{weeks === 1 ? "Serie allenanti fatte negli ultimi 7 giorni." : `Media a settimana sulle ultime ${weeks} settimane.`} Il riscaldamento non conta.</p>
          <ul className="gv-list">
            {rows.map(r => (
              <li key={r.group} className="gv-row">
                <span className="gv-name">{r.group}</span>
                <span className="gv-bar" aria-hidden="true"><span style={{ width: `${Math.max(2, (value(r) / max) * 100)}%` }} /></span>
                <span className="gv-val num">{fmt(value(r), metric === "sets" && weeks > 1 ? 1 : 0)} <small>{unit}</small></span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
