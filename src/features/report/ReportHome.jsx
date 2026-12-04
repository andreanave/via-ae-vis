import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarCheck, ChartLine, Check, ChevronRight, ListTodo, Moon, Sunrise } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { addDays, formatNumber, weekEndFor } from "../../lib/checkinMath.js";
import { bristolList } from "../../lib/checkinFields.js";
import { todayIso } from "../../lib/format.js";
import { averageText, weekTable } from "../../lib/reportWeek.js";
import { loadEntries, loadSettings, loadWeekly } from "../checkin/checkinApi.js";
import Sheet from "../../ui/Sheet.jsx";
import AthleteHome from "../athlete/AthleteHome.jsx";
import NextAppointment from "./NextAppointment.jsx";

const MOMENTS = [
  { key: "morning", label: "Mattino", hint: "Sonno, energia, peso, intestino", icon: Sunrise },
  { key: "evening", label: "Fine giornata", hint: "Stress, stanchezza, fame e il resto", icon: Moon },
];
const greeting = () => { const h = new Date().getHours(); return h < 13 ? "Buongiorno" : h < 18 ? "Buon pomeriggio" : "Buonasera"; };
const shortDay = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { weekday: "narrow" });
// Valore compatto della cella del giorno.
const cell = (v, field) => {
  if (v === null || v === undefined) return "·";
  if (field.type === "text") return "✓";
  if (field.type === "choice") return "●";
  if (field.format === "duration") { const h = Math.floor(v); const m = Math.round((v - h) * 60); return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`; }
  if (field.type === "bristol") { const list = bristolList(v); return list.length ? list.join("·") : "0"; }
  return formatNumber(v, field);
};

// Scheda Report dell'atleta: si parte la mattina, la sera si aggiunge il resto, la media la fa l'app.
export default function ReportHome() {
  const actor = useActor();
  const [data, setData] = useState(undefined);
  const [dayOpen, setDayOpen] = useState(false);
  const today = todayIso();

  useEffect(() => {
    let active = true;
    (async () => {
      const config = await loadSettings(actor.id);
      if (!config) { if (active) setData(null); return; }
      const end = weekEndFor(today, config.weekday);
      const [entries, weekly] = await Promise.all([loadEntries(actor.id, addDays(end, -6), end), loadWeekly(actor.id, end)]);
      if (active) setData({ config, end, entries, weekly });
    })().catch(() => active && setData(null));
    return () => { active = false; };
  }, [actor.id, today]);

  const dateLabel = new Date().toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
  const week = data ? weekTable(data.config, data.entries, data.end) : null;
  const todayRow = m => data?.entries.find(e => e.day === today && e.moment === m);
  const weeklyOn = data && data.config.weekly.length > 0 && (data.end === today || data.weekly?.status === "draft");

  return (
    <section className="stack report-home">
      <div className="page-head">
        <span className="eyebrow">Report · {dateLabel}</span>
        <h1>{greeting()}{actor.fullName ? `, ${actor.fullName.split(" ")[0]}` : ""}</h1>
      </div>
      <NextAppointment athleteId={actor.id} />

      {data === undefined && <p className="muted">Caricamento…</p>}
      {data === null && <div className="notice">Il tuo coach non ha ancora scelto le domande del Report.</div>}

      {data && (
        <div className="report-moments">
          {MOMENTS.filter(m => data.config[m.key].length > 0).map((m, i, list) => {
            const row = todayRow(m.key);
            const firstOpen = list.findIndex(x => todayRow(x.key)?.status !== "done");
            const answered = Object.keys(row?.values || {}).length;
            const total = data.config[m.key].length;
            const done = row?.status === "done";
            const Icon = m.icon;
            return (
              <Link key={m.key} to={`/checkin/${m.key}`} className={`moment-card${done ? " done" : ""}${i === firstOpen ? " next" : ""}`}>
                <span className="row-icon" aria-hidden="true"><Icon size={20} strokeWidth={1.5} /></span>
                <span className="what">{i === firstOpen && <span className="next-label">Adesso</span>}<strong>{m.label}</strong><small>{done ? `Inviato · ${answered} su ${total}` : answered ? `In corso · ${answered} su ${total}` : m.hint}</small></span>
                {done ? <Check size={20} strokeWidth={1.5} color="var(--success)" aria-label="Inviato" role="img" /> : <ChevronRight size={20} strokeWidth={1.5} aria-hidden="true" />}
              </Link>
            );
          })}
          {weeklyOn && (
            <Link to="/settimanale" className={`moment-card${data.weekly?.status === "confirmed" ? " done" : ""}`}>
              <span className="row-icon" aria-hidden="true"><CalendarCheck size={20} strokeWidth={1.5} /></span>
              <span className="what"><strong>Check settimanale</strong><small>{data.weekly?.status === "confirmed" ? "Inviato al coach" : "Le medie sono già pronte, controlla e invia"}</small></span>
              <ChevronRight size={20} strokeWidth={1.5} aria-hidden="true" />
            </Link>
          )}
        </div>
      )}

      <div className="report-actions">
        <button type="button" className="btn secondary" onClick={() => setDayOpen(true)}><ListTodo size={18} strokeWidth={1.5} aria-hidden="true" />Programma di oggi</button>
        <Link to="/andamento" className="btn ghost"><ChartLine size={18} strokeWidth={1.5} aria-hidden="true" />Andamento</Link>
      </div>

      {week && week.rows.length > 0 && (
        <section className="panel" aria-labelledby="r-week">
          <h2 id="r-week" className="panel-title">Questa settimana</h2>
          <p className="muted hint" style={{ marginTop: 0 }}>Le medie si aggiornano da sole con quello che inserisci ogni giorno.</p>
          <div className="week-grid" role="table" aria-label="Valori della settimana">
            <div className="week-row head" role="row">
              <span role="columnheader" />
              {week.days.map(d => <span key={d} role="columnheader" className={d === today ? "today" : undefined}>{shortDay(d)}</span>)}
            </div>
            {week.rows.map(r => (
              <div key={r.key} className="week-row" role="row">
                <span role="rowheader" className="week-label">{r.field.label}<small>{averageText(r, formatNumber)}</small></span>
                {r.values.map((v, i) => <span key={week.days[i]} role="cell" className={`num${v === null ? " empty" : ""}`}>{cell(v, r.field)}</span>)}
              </div>
            ))}
          </div>
        </section>
      )}

      <Sheet open={dayOpen} onClose={() => setDayOpen(false)} title="Programma di oggi">
        <AthleteHome embedded />
      </Sheet>
    </section>
  );
}
