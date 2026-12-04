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

  // Giorni della settimana del Report: pieno = mattino e sera inviati, mezzo = almeno uno.
  const days = week ? week.days.map(d => {
    const sent = (data.entries || []).filter(e => e.day === d && e.status === "done").length;
    const need = MOMENTS.filter(m => data.config[m.key].length > 0).length || 1;
    return { d, state: sent >= need ? "full" : sent > 0 ? "half" : "none" };
  }) : [];
  const moments = data ? MOMENTS.filter(m => data.config[m.key].length > 0) : [];
  const doneCount = moments.filter(m => todayRow(m.key)?.status === "done").length + (weeklyOn && data.weekly?.status === "confirmed" ? 1 : 0);
  const totalCount = moments.length + (weeklyOn ? 1 : 0);
  const firstOpen = moments.findIndex(x => todayRow(x.key)?.status !== "done");

  return (
    <section className="hf-home report-home">
      <header className="hf-band">
        <span className="hf-date">{dateLabel}</span>
        <h1>{greeting()}{actor.fullName ? `, ${actor.fullName.split(" ")[0]}` : ""}</h1>
        {days.length > 0 && (
          <ol className="hf-days" aria-label="Report della settimana">
            {days.map(({ d, state }) => (
              <li key={d} className={`${state}${d === today ? " today" : ""}`} aria-label={`${d}: ${state === "full" ? "report completo" : state === "half" ? "in parte" : "nessun report"}`}>
                <span className="hf-dow">{shortDay(d)}</span>
                <span className="hf-dnum">{Number(d.slice(8))}</span>
              </li>
            ))}
          </ol>
        )}
      </header>

      <div className="hf-cards">
        <NextAppointment athleteId={actor.id} />
        {data === undefined && <div className="hf-card"><p className="muted" style={{ margin: 0 }}>Caricamento…</p></div>}
        {data === null && <div className="hf-card"><p style={{ margin: 0 }}>Il tuo coach non ha ancora scelto le domande del Report.</p></div>}

        {data && (
          <section className="hf-card" aria-labelledby="r-today">
            <div className="hf-head">
              <span className="hf-head-icon" aria-hidden="true"><ListTodo size={16} strokeWidth={2} /></span>
              <h2 id="r-today">Report di oggi</h2>
              <span className="hf-meta"><span className="num">{doneCount}/{totalCount}</span> completati</span>
            </div>
            <ul className="hf-rows">
              {moments.map((m, i) => {
                const row = todayRow(m.key);
                const answered = Object.keys(row?.values || {}).length;
                const total = data.config[m.key].length;
                const done = row?.status === "done";
                const Icon = m.icon;
                return (
                  <li key={m.key}>
                    <Link to={`/checkin/${m.key}`} className={`hf-row${done ? " done" : ""}${i === firstOpen ? " next" : ""}`}>
                      <span className="hf-ring" style={{ "--p": `${Math.round((answered / total) * 100)}%` }} aria-hidden="true"><Icon size={18} strokeWidth={1.75} /></span>
                      <span className="hf-row-text"><strong>{m.label}</strong><small>{done ? `Inviato · ${answered} su ${total}` : answered ? `In corso · ${answered} su ${total}` : m.hint}</small></span>
                      <span className={`hf-check${done ? " on" : ""}`} aria-label={done ? "Inviato" : "Da fare"} role="img">{done && <Check size={14} strokeWidth={3} />}</span>
                    </Link>
                  </li>
                );
              })}
              {weeklyOn && (
                <li>
                  <Link to="/settimanale" className={`hf-row${data.weekly?.status === "confirmed" ? " done" : ""}`}>
                    <span className="hf-ring" style={{ "--p": data.weekly?.status === "confirmed" ? "100%" : "0%" }} aria-hidden="true"><CalendarCheck size={18} strokeWidth={1.75} /></span>
                    <span className="hf-row-text"><strong>Check settimanale</strong><small>{data.weekly?.status === "confirmed" ? "Inviato al coach" : "Le medie sono già pronte, controlla e invia"}</small></span>
                    <span className={`hf-check${data.weekly?.status === "confirmed" ? " on" : ""}`} role="img" aria-label={data.weekly?.status === "confirmed" ? "Inviato" : "Da fare"}>{data.weekly?.status === "confirmed" && <Check size={14} strokeWidth={3} />}</span>
                  </Link>
                </li>
              )}
            </ul>
          </section>
        )}

        <div className="hf-tiles">
          <button type="button" className="hf-tile" onClick={() => setDayOpen(true)}>
            <span className="hf-head-icon" aria-hidden="true"><ListTodo size={16} strokeWidth={2} /></span>
            <strong>Programma di oggi</strong><small>Pasti, allenamento, integratori</small>
          </button>
          <Link to="/andamento" className="hf-tile">
            <span className="hf-head-icon alt" aria-hidden="true"><ChartLine size={16} strokeWidth={2} /></span>
            <strong>Andamento</strong><small>Peso, sonno e passi nel tempo</small>
          </Link>
        </div>

        {week && week.rows.length > 0 && (
          <section className="hf-card" aria-labelledby="r-week">
            <div className="hf-head">
              <span className="hf-head-icon" aria-hidden="true"><ChartLine size={16} strokeWidth={2} /></span>
              <h2 id="r-week">Questa settimana</h2>
              <Link to="/andamento" className="hf-meta link">Andamento<ChevronRight size={14} strokeWidth={2} aria-hidden="true" /></Link>
            </div>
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
            <p className="muted hint" style={{ margin: 0 }}>Le medie si aggiornano da sole con quello che inserisci ogni giorno.</p>
          </section>
        )}
      </div>

      <Sheet open={dayOpen} onClose={() => setDayOpen(false)} title="Programma di oggi">
        <AthleteHome embedded />
      </Sheet>
    </section>
  );
}
