import { useEffect, useState } from "react";
import { addDays } from "../../lib/checkinMath.js";
import { formatDay, todayIso } from "../../lib/format.js";
import { mealsToReport } from "../../lib/mealVariations.js";
import { loadMealLogs } from "./mealLogApi.js";

const DAYS = 7;

// Per chi segue l'alimentazione: solo le variazioni vere degli ultimi giorni (Nave 10/12). Le alternative già
// previste dal piano non compaiono: pasti saltati, alimenti fuori piano, pasti composti o dell'altro giorno e note sì.
export default function MealDiary({ athleteId }) {
  const [logs, setLogs] = useState(null);
  useEffect(() => {
    let active = true;
    const today = todayIso();
    loadMealLogs(athleteId, addDays(today, -(DAYS - 1)), today)
      .then(r => active && setLogs(r.filter(l => l.kind === "meal").sort((a, b) => b.day.localeCompare(a.day) || a.created_at.localeCompare(b.created_at))))
      .catch(() => active && setLogs([]));
    return () => { active = false; };
  }, [athleteId]);

  if (logs === null) return <p className="muted">Caricamento del diario…</p>;
  const shown = mealsToReport(logs);
  const days = [...new Set(shown.map(x => x.log.day))];
  return (
    <section aria-labelledby="diary-title">
      <h2 id="diary-title" className="eyebrow" style={{ margin: "0 0 0.5rem" }}>Variazioni dal piano · ultimi {DAYS} giorni</h2>
      {shown.length === 0 && (
        <p className="muted" style={{ marginTop: 0 }}>Nessuna variazione: l'atleta segue il piano. Le alternative già previste non vengono segnalate.</p>
      )}
      {days.map(day => (
        <div key={day} className="diary-day">
          <h3>{formatDay(day)}</h3>
          <ul className="lines">
            {shown.filter(x => x.log.day === day).map(({ log: l, variations }) => (
              <li key={l.id} style={{ display: "grid", gap: 2 }}>
                <strong style={{ fontWeight: 500 }}>{l.item_name}</strong>
                {variations.map((v, i) => <small key={i} className={v.kind === "recalibrated" || v.kind === "other-day" ? "muted" : "freq-warn"}>{v.text}</small>)}
                {l.note && <small>«{l.note}»</small>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
