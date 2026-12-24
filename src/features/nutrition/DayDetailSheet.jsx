import { useEffect, useState } from "react";
import Sheet from "../../ui/Sheet.jsx";
import { formatDay } from "../../lib/format.js";
import { dayDetail } from "../../lib/dayDetail.js";
import { signedKcal } from "../../lib/dayVariations.js";
import { loadMealLogs } from "./mealLogApi.js";

// Cosa è cambiato in una giornata rispetto al piano, pasto per pasto, in una finestra sopra la pagina del coach (Nave 24/12).
// logs: se la pagina ha già il diario del giorno non si rilegge.
export default function DayDetailSheet({ athleteId, day, logs = null, onClose }) {
  const [loaded, setLoaded] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!day || logs) return undefined;
    let active = true;
    setLoaded(null); setError(false);
    loadMealLogs(athleteId, day, day).then(r => active && setLoaded(r)).catch(() => active && setError(true));
    return () => { active = false; };
  }, [athleteId, day, logs]);
  const rows = logs || loaded;
  const d = rows && dayDetail(rows);
  return (
    <Sheet open={Boolean(day)} onClose={onClose} title={day ? `Pasti di ${formatDay(day)}` : ""}>
      {error && <div className="notice error" role="alert">Non riesco a caricare i pasti di questo giorno.</div>}
      {!rows && !error && <p className="muted">Caricamento…</p>}
      {d && (
        <div className="stack dd">
          {d.kcal !== null && (
            <p className="dd-total"><strong className="num">{signedKcal(d.kcal)}</strong> rispetto al piano
              {d.missing > 0 && <small className="muted">{d.missing === 1 ? "1 alimento non ha valori e non è contato" : `${d.missing} alimenti non hanno valori e non sono contati`}</small>}</p>
          )}
          {d.note && <p className="dd-note">«{d.note}»</p>}
          {d.meals.length === 0 && <p className="muted">Nessun pasto diverso dal piano.</p>}
          {d.meals.map(m => (
            <section key={m.key} className="ios-group dd-meal" aria-label={m.name}>
              <div className="dd-head">
                <h3>{m.name}</h3>
                {m.tag && <span className="badge soft">{m.tag}</span>}
                {m.kcal !== null && <span className="num dd-kcal">{signedKcal(m.kcal)}</span>}
              </div>
              {m.lines.length > 0 && (
                <ul>
                  {m.lines.map((l, i) => <li key={i}><span>{l.name}{l.was && <small className="muted">{l.was}</small>}</span><span className="num">{l.qty}</span></li>)}
                </ul>
              )}
              {(m.open || m.ai || m.note) && (
                <p className="dd-foot">{m.note && <span>«{m.note}»</span>}
                  {(m.open || m.ai) && <small className="muted">{[m.open ? "In programma, non ancora confermato" : "", m.ai ? "Valori stimati con l'IA" : ""].filter(Boolean).join(" · ")}</small>}</p>
              )}
            </section>
          ))}
        </div>
      )}
    </Sheet>
  );
}
