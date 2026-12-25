import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, Clock, Moon } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { useDraft } from "../../lib/useDraft.js";
import { clearDay, clearShift, saveOverrides } from "../../lib/dayOverrides.js";
import { dayTypeRow, isShifted, shiftRows } from "../../lib/dayShift.js";
import { dayShortLabel, dayTypeFor } from "../../lib/fiber/planDay.js";
import { postToCoach } from "../../lib/coachPost.js";
import { formatDay, todayIso } from "../../lib/format.js";
import { isAlone } from "../../lib/soloState.js";

// Cambia giornata (revisione 6/12): da Oggi e dal fondo del Report l'atleta sceglie il giorno che fa davvero
// (A, B... del piano, oppure Riposo), scrive il motivo e conferma una volta: cambiano insieme allenamento e
// nutrizione. Il motivo arriva al coach come post nella chat. Riposo sposta la settimana di un giorno.
const REASONS = ["Palestra chiusa", "Turno di lavoro", "Non mi sento bene", "Impegno", "Viaggio"];
const WD = new Intl.DateTimeFormat("it-IT", { weekday: "short" });

// Nave 19/12: più veloce. Si sceglie anche un giorno dei prossimi (non solo oggi) e il motivo si tocca tra i più comuni.
export default function ChangeDaySheet({ open, onClose, athleteId, content = null, weekdays = [], overrides = [], onChanged }) {
  const realToday = todayIso();
  const [today, setDay] = useState(realToday);
  const date = new Date(`${today}T12:00:00`);
  const [pick, setPick] = useState(null);
  const [reason, setReason] = useDraft("cambia-giornata");
  const [state, setState] = useState("idle");
  const days = content?.dayTypes || [];
  const current = content ? dayTypeFor(content, date, overrides) : null;
  const planned = content ? dayTypeFor(content, date) : null;
  const row = overrides.find(o => o.day === today);
  const shifted = isShifted(overrides, today);
  const options = [
    // Etichetta = il giorno del piano ("Giorno A"); sotto, cosa comporta. Due "Riposo" uguali confondevano (Nave 6/12).
    ...days.map(d => ({ key: `type:${d.key}`, label: dayShortLabel(d) === d.key ? `Giorno ${d.key}` : `Giorno ${d.key} · ${dayShortLabel(d)}`,
      sub: [d.training === true ? `seduta e pasti del giorno ${d.key}` : d.training === false ? `niente seduta, pasti del giorno ${d.key}` : `pasti del giorno ${d.key}`, d.key === planned?.key ? "da piano" : ""].filter(Boolean).join(" · "), type: d })),
    ...(!days.length ? [{ key: "training", label: "Allenamento", sub: "Faccio la seduta prevista" }] : []),
    { key: "rest", label: "Salto l'allenamento", sub: "Oggi riposo: le sedute scalano di un giorno", rest: true },
  ];
  // Un giorno solo traslato dallo spostamento (source "shift" ma kind "training") non è un riposo scelto oggi (Codex, #130).
  const restToday = shifted && row?.kind === "rest";
  const currentKey = restToday ? "rest" : row?.day_type ? `type:${row.day_type}` : current ? `type:${current.key}` : row?.kind === "training" ? "training" : null;
  const chosen = options.find(o => o.key === (pick || currentKey));

  const confirm = async e => {
    e.preventDefault();
    if (!chosen || !reason.trim() || chosen.key === currentKey) return;
    setState("saving");
    try {
      if (restToday && !chosen.rest) await clearShift(athleteId, today);
      const fresh = restToday && !chosen.rest ? overrides.filter(o => !(o.source === "shift" && o.day >= today)) : overrides;
      if (chosen.rest) await saveOverrides(shiftRows({ athleteId, today, weekdays, overrides: fresh }));
      else if (chosen.type) await saveOverrides([dayTypeRow({ athleteId, day: today, dayType: chosen.type, current: fresh.find(o => o.day === today) })]);
      // Senza piano alimentare: "Allenamento" va salvato esplicitamente, anche se il programma oggi dice riposo.
      else await saveOverrides([{ athlete_id: athleteId, day: today, kind: "training", day_type: null, like_day: null, source: "manual" }]);
      await postToCoach(athleteId, `Ho cambiato la giornata di ${today === realToday ? "oggi" : formatDay(today)} (${formatDay(today)}): ${chosen.label}.\nMotivo: ${reason.trim()}`,
        { type: "day_change", day: today, choice: chosen.label }).catch(() => {});
      setReason(""); setPick(null); setState("idle"); setDay(realToday);
      onChanged?.();
      onClose();
    } catch { setState("error"); }
  };
  const backToPlan = async () => {
    setState("saving");
    try {
      if (shifted) await clearShift(athleteId, today); else if (row) await clearDay(athleteId, today);
      setPick(null); setState("idle"); onChanged?.(); onClose();
    } catch { setState("error"); }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Cambia giornata">
      <form className="stack change-day" onSubmit={confirm}>
        <div className="change-day-days" role="radiogroup" aria-label="Quale giorno">
          {Array.from({ length: 7 }, (_, n) => { const d = new Date(`${realToday}T12:00:00`); d.setDate(d.getDate() + n); return d; }).map((d, n) => {
            const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            const on = iso === today;
            return (
              <button key={iso} type="button" role="radio" aria-checked={on} className={`chip${on ? " on" : ""}`} onClick={() => { setDay(iso); setPick(null); }}>
                {n === 0 ? "Oggi" : n === 1 ? "Domani" : `${WD.format(d)} ${d.getDate()}`}
              </button>
            );
          })}
        </div>
        <p className="muted hint" style={{ margin: 0 }}>Scegli la giornata che fai davvero {today === realToday ? "oggi" : `${formatDay(today)}`}: allenamento, pasti, macro e integratori cambiano insieme.</p>
        <div className="ios-group" role="radiogroup" aria-label="Giornata di oggi">
          {options.map(o => {
            const on = o.key === chosen?.key;
            return (
              <button key={o.key} type="button" role="radio" aria-checked={on} className="ios-row" onClick={() => setPick(o.key)}>
                <span className={`ios-tick${on ? " on" : ""}`} aria-hidden="true">{on ? <Check size={14} strokeWidth={3} /> : o.rest ? <Moon size={12} strokeWidth={2} /> : null}</span>
                <span className="ios-label"><strong>{o.label}</strong><small>{o.sub}{o.key === currentKey ? " · adesso" : ""}</small></span>
              </button>
            );
          })}
        </div>
        <label className="field">
          <span>Motivo del cambio</span>
          <textarea rows={2} required value={reason} onChange={e => setReason(e.target.value)} placeholder="Es. palestra chiusa, turno di lavoro, mi sento poco bene" />
        </label>
        <div className="change-day-reasons" aria-label="Motivi frequenti">
          {REASONS.map(r => <button key={r} type="button" className={`chip${reason.trim() === r ? " on" : ""}`} onClick={() => setReason(r)}>{r}</button>)}
        </div>
        <Link to="/orari" className="btn link change-day-times" onClick={onClose}><Clock size={16} strokeWidth={1.75} aria-hidden="true" /><span>Cambiano solo gli orari? Vai a Orari della giornata</span></Link>
        {state === "error" && <p className="error" role="alert" style={{ margin: 0 }}>Non sono riuscito a salvare: controlla la connessione e riprova.</p>}
        <div className="sheet-cta">
          <button type="submit" className="btn lg block" disabled={state === "saving" || !reason.trim() || !chosen || chosen.key === currentKey}>
            {state === "saving" ? "Salvo…" : "Conferma il cambio"}
          </button>
        </div>
        {!isAlone() && <p className="muted hint" style={{ margin: 0 }}>Il motivo arriva al coach nella chat.</p>}
        {(row || shifted) && <button type="button" className="btn ghost block" disabled={state === "saving"} onClick={backToPlan}>Torna alla giornata del piano</button>}
      </form>
    </Sheet>
  );
}
