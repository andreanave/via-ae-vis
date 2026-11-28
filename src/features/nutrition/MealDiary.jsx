import { useEffect, useState } from "react";
import { addDays } from "../../lib/checkinMath.js";
import { formatDay, todayIso } from "../../lib/format.js";
import { loadMealLogs } from "./mealLogApi.js";

const DAYS = 7;
const customOf = v => (v && typeof v === "object" ? v.custom : null);

// Diario dei pasti degli ultimi giorni, per chi segue l'alimentazione: fatti, saltati, sostituzioni e note.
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
  const days = [...new Set(logs.map(l => l.day))];
  const swaps = logs.reduce((n, l) => n + Object.values(l.choices || {}).filter(customOf).length, 0);
  return (
    <section aria-labelledby="diary-title">
      <h2 id="diary-title" className="eyebrow" style={{ margin: "0 0 0.5rem" }}>Diario dei pasti · ultimi {DAYS} giorni</h2>
      {logs.length === 0 && <p className="muted">L'atleta non ha ancora segnato pasti in questi giorni.</p>}
      {swaps > 0 && <p className="muted" style={{ marginTop: 0 }}>{swaps} {swaps === 1 ? "sostituzione" : "sostituzioni"} fuori dalle alternative del piano.</p>}
      {days.map(day => (
        <div key={day} className="diary-day">
          <h3>{formatDay(day)}</h3>
          <ul className="lines">
            {logs.filter(l => l.day === day).map(l => {
              const subs = Object.values(l.choices || {}).map(customOf).filter(Boolean);
              return (
                <li key={l.id} style={{ display: "grid", gap: 2 }}>
                  <span><strong style={{ fontWeight: 500 }}>{l.item_name}</strong>{" "}
                    <span className={l.status === "skipped" ? "freq-warn" : "muted"}>· {l.status === "skipped" ? "saltato" : "fatto"}</span></span>
                  {l.status === "done" && l.choice_names?.length > 0 && <small className="muted">{l.choice_names.join(", ")}</small>}
                  {subs.map(sw => (
                    <small key={sw.foodId} className="freq-warn">Sostituito: {sw.name} {sw.grams} g al posto di {sw.replaces?.name} {sw.replaces?.grams} g</small>
                  ))}
                  {l.note && <small>«{l.note}»</small>}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
