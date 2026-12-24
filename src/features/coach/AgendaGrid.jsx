import { useEffect, useState } from "react";
import { Repeat } from "lucide-react";
import { agendaLanes, timeOf } from "../../lib/agenda.js";

// Altezza di un'ora in px: su uno schermo alto le ore si allungano e la giornata riempie la pagina.
const HOUR_MIN = 48, HOUR_MAX = 84, AROUND = 330;
export const hourHeight = (viewport, hours) => Math.round(Math.min(HOUR_MAX, Math.max(HOUR_MIN, (viewport - AROUND) / Math.max(1, hours))));
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const weekday = d => new Date(`${d}T12:00:00`).toLocaleDateString("it-IT", { weekday: "short" });
const longDay = d => new Date(`${d}T12:00:00`).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
const nowMinutes = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };

// Griglia oraria della settimana o del giorno per computer e tablet: gli appuntamenti stanno alla loro ora, un clic
// su uno spazio vuoto ne crea uno lì. Le attività senza ora stanno in cima al giorno.
export default function AgendaGrid({ days, on, today, names, readOnly, onSlot, onAppt, onDay, renderTasks }) {
  const [now, setNow] = useState(nowMinutes);
  useEffect(() => { const t = setInterval(() => setNow(nowMinutes()), 60000); return () => clearInterval(t); }, []);
  const [viewport, setViewport] = useState(() => window.innerHeight);
  useEffect(() => { const f = () => setViewport(window.innerHeight); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  const cols = days.map(d => ({ d, lanes: agendaLanes(on(d).appts), tasks: on(d).tasks }));
  const all = cols.flatMap(c => c.lanes);
  const first = Math.floor(Math.min(7 * 60, ...all.map(x => x.from)) / 60);
  const last = Math.ceil(Math.max(21 * 60, ...all.map(x => x.to)) / 60);
  const HOUR = hourHeight(viewport, last - first);
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  const top = m => ((m - first * 60) / 60) * HOUR;
  const anyTasks = cols.some(c => c.tasks.length);

  const slot = (e, d) => {
    if (readOnly || e.target !== e.currentTarget) return;
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    onSlot(d, hhmm(Math.min(23 * 60 + 30, first * 60 + Math.floor((y / HOUR) * 2) * 30)));
  };

  return (
    <div className="ag-grid" style={{ "--ag-days": days.length, "--ag-hour": `${HOUR}px` }}>
      <div className="ag-row ag-head">
        <span />
        {days.map(d => (
          <button key={d} type="button" className={d === today ? "today" : undefined} aria-label={longDay(d)} onClick={() => onDay(d)}>
            {weekday(d)}<b className="num">{Number(d.slice(8))}</b>
          </button>
        ))}
      </div>
      {anyTasks && (
        <div className="ag-row ag-tasks">
          <small>Attività</small>
          {cols.map(c => <div key={c.d}>{c.tasks.length > 0 && renderTasks(c.d, c.tasks)}</div>)}
        </div>
      )}
      <div className="ag-row ag-body" style={{ height: hours.length * HOUR }}>
        <div className="ag-hours" aria-hidden="true">{hours.map((h, i) => (i ? <span key={h} className="num" style={{ top: i * HOUR }}>{h}:00</span> : null))}</div>
        {cols.map(c => (
          <div key={c.d} className={`ag-day${c.d === today ? " today" : ""}${readOnly ? "" : " can-add"}`} onClick={e => slot(e, c.d)}
            title={readOnly ? undefined : "Clicca per aggiungere un appuntamento"}>
            {c.d === today && now >= first * 60 && now <= last * 60 && <i className="ag-now" style={{ top: top(now) }} aria-hidden="true" />}
            {c.lanes.map(({ item: o, from, to, lane, lanes }) => (
              <button key={`${o.id}${o.start}`} type="button" className={`ag-appt${to - from < 45 ? " short" : ""}`} onClick={() => onAppt(o)}
                title={[`${timeOf(o.start)} ${o.title}`, names[o.athlete_id], o.shared && "condiviso con l'atleta"].filter(Boolean).join(" · ")}
                style={{ top: top(from), height: Math.max(22, top(to) - top(from) - 2), left: `${(lane / lanes) * 100}%`, width: `calc(${100 / lanes}% - 3px)` }}>
                <strong>{o.title}</strong>
                <span><span className="num">{timeOf(o.start)}</span>{o.athlete_id ? ` ${names[o.athlete_id] || "Atleta"}` : ""}</span>
                {o.seriesId && <Repeat size={12} strokeWidth={2} aria-label="Si ripete" />}
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
