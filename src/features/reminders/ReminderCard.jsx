import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlarmClock } from "lucide-react";
import { DEFAULTS, loadReminders, reminderTimes, saveReminders } from "./remindersApi.js";
import { loadDayTimes } from "../nutrition/mealLogApi.js";
import { timesForDay } from "../../lib/dayPlan.js";
import { todayIso } from "../../lib/format.js";
import PickerInput from "../../ui/PickerInput.jsx";

export const WEEKDAYS = [[1, "Lun"], [2, "Mar"], [3, "Mer"], [4, "Gio"], [5, "Ven"], [6, "Sab"], [0, "Dom"]];
const DAY_NAMES = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];

// Promemoria (Nave 10/12). Atleta: la sera il check-out prima di dormire se mancano voci, la mattina appena sveglio
// il check-in nuovo (e il check-out di ieri, se è rimasto aperto). Gli orari sono quelli della sua giornata. Coach: il riepilogo delle variazioni,
// una volta alla settimana nel giorno che sceglie (spento di base: riceve già le altre notifiche).
export default function ReminderCard({ userId, professional, readOnly = false }) {
  const [s, setS] = useState(null);
  const [state, setState] = useState("");
  const [times, setTimes] = useState(null);
  useEffect(() => { loadReminders(userId).then(setS).catch(() => setS({ ...DEFAULTS })); }, [userId]);
  useEffect(() => { if (!professional) loadDayTimes(userId).then(setTimes).catch(() => setTimes({})); }, [userId, professional]);
  const at = reminderTimes(timesForDay(times || {}, todayIso()), s || DEFAULTS);
  const change = async patch => {
    const before = s;
    setS({ ...s, ...patch });
    setState("saving");
    try { await saveReminders(userId, patch); setState("saved"); setTimeout(() => setState(""), 1500); }
    catch { setS(before); setState("error"); }
  };
  if (!s) return null;
  return (
    <section className="hf-card conn-card" aria-labelledby="conn-reminders">
      <div className="conn-head">
        <AlarmClock strokeWidth={1.6} aria-hidden="true" />
        <h2 id="conn-reminders" className="hf-card-title">{professional ? "Riepilogo della settimana" : "Promemoria del report"}</h2>
        <span className={`conn-state${(professional ? s.digest_weekday != null : s.checkin_on) ? " on" : ""}`}>
          {professional ? (s.digest_weekday != null ? `Il ${DAY_NAMES[s.digest_weekday]}` : "Spento") : (s.checkin_on ? "Sera e mattina" : "Spento")}
        </span>
      </div>
      {professional ? (
        <>
          <p className="muted">Una notifica alla settimana con gli atleti che hanno variazioni: pasti fuori piano o saltati, sedute saltate o spostate, peso cambiato di almeno 1 kg. Arriva solo se c'è qualcosa da guardare.</p>
          <div className="seg reminder-days" role="radiogroup" aria-label="Giorno del riepilogo">
            <button type="button" role="radio" className="seg-btn" aria-checked={s.digest_weekday == null} aria-selected={s.digest_weekday == null} disabled={readOnly} onClick={() => change({ digest_weekday: null })}>No</button>
            {WEEKDAYS.map(([d, label]) => (
              <button key={d} type="button" role="radio" className="seg-btn" aria-checked={s.digest_weekday === d} aria-selected={s.digest_weekday === d} disabled={readOnly}
                aria-label={DAY_NAMES[d]} onClick={() => change({ digest_weekday: d })}>{label}</button>
            ))}
          </div>
          {s.digest_weekday != null && (
            <label className="field inline-field">
              <span>Dalle ore</span>
              <PickerInput className="input" value={s.digest_at} disabled={readOnly} onCommit={v => change({ digest_at: v })} />
            </label>
          )}
        </>
      ) : (
        <>
          <p className="muted">
            La sera, prima di andare a dormire, ti ricordo il check-out se mancano voci. La mattina, appena sveglio,
            il check-in nuovo e il check-out di ieri se è rimasto aperto. Se hai già compilato tutto, niente.
          </p>
          <label className="inline-check">
            <input type="checkbox" role="switch" className="ios-switch" checked={s.checkin_on} disabled={readOnly} onChange={e => change({ checkin_on: e.target.checked })} />
            Ricordamelo
          </label>
          {s.checkin_on && (
            <p className="muted hint">
              Oggi: check-in alle {at.morning}, check-out alle {at.evening}. Li cambi (anche per giorno o turno) in{" "}
              {readOnly ? "Orari della giornata" : <Link to="/orari">Orari della giornata</Link>}.
            </p>
          )}
        </>
      )}
      {state === "saved" && <p className="muted hint" role="status">Salvato.</p>}
      {state === "error" && <p className="error" role="alert">Non sono riuscito a salvare. Riprova.</p>}
    </section>
  );
}
