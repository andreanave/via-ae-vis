import { useEffect, useState } from "react";
import { AlarmClock } from "lucide-react";
import { DEFAULTS, loadReminders, saveReminders } from "./remindersApi.js";

export const WEEKDAYS = [[1, "Lun"], [2, "Mar"], [3, "Mer"], [4, "Gio"], [5, "Ven"], [6, "Sab"], [0, "Dom"]];
const DAY_NAMES = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];

// Promemoria (Nave 10/12). Atleta: il report di oggi se a sera mancano voci. Coach: il riepilogo delle variazioni,
// una volta alla settimana nel giorno che sceglie (spento di base: riceve già le altre notifiche).
export default function ReminderCard({ userId, professional, readOnly = false }) {
  const [s, setS] = useState(null);
  const [state, setState] = useState("");
  useEffect(() => { loadReminders(userId).then(setS).catch(() => setS({ ...DEFAULTS })); }, [userId]);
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
          {professional ? (s.digest_weekday != null ? `Il ${DAY_NAMES[s.digest_weekday]}` : "Spento") : (s.checkin_on ? `Alle ${s.checkin_at}` : "Spento")}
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
              <input type="time" className="input" value={s.digest_at} disabled={readOnly} onChange={e => e.target.value && change({ digest_at: e.target.value })} />
            </label>
          )}
        </>
      ) : (
        <>
          <p className="muted">Se a fine giornata mancano voci del report, ti arriva un promemoria gentile. Se hai già compilato tutto, niente.</p>
          <label className="inline-check">
            <input type="checkbox" role="switch" className="ios-switch" checked={s.checkin_on} disabled={readOnly} onChange={e => change({ checkin_on: e.target.checked })} />
            Ricordamelo
          </label>
          {s.checkin_on && (
            <label className="field inline-field">
              <span>Alle ore</span>
              <input type="time" className="input" value={s.checkin_at} disabled={readOnly} onChange={e => e.target.value && change({ checkin_at: e.target.value })} />
            </label>
          )}
        </>
      )}
      {state === "saved" && <p className="muted hint" role="status">Salvato.</p>}
      {state === "error" && <p className="error" role="alert">Non sono riuscito a salvare. Riprova.</p>}
    </section>
  );
}
