import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Flame } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { todayIso } from "../../lib/format.js";
import { loadWorkouts } from "./trainingApi.js";
import { areaDistribution, monthGrid, monthKey, monthLabel, monthStats, shiftMonth, splitAreas, weeksInARow } from "../../lib/monthReport.js";
import Band from "../../ui/Band.jsx";
import "../../styles/ritocchi-2512.css";

const DOW = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
const hm = min => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`);
const kg = v => `${Math.round(v).toLocaleString("it-IT", { useGrouping: "always" })} kg`;

// Report del mese (Nave 10/12, sul modello di Hevy): quattro numeri col confronto sul mese prima,
// calendario dei giorni allenati, settimane di fila e serie per zona del corpo.
export default function MonthReport() {
  const actor = useActor();
  const [data, setData] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [key, setKey] = useState(() => monthKey(new Date()));
  const today = todayIso();

  useEffect(() => {
    let alive = true;
    loadWorkouts(actor.id, 400).then(d => alive && setData(d)).catch(() => alive && setData({ workouts: [], sets: [] }));
    supabase.from("exercises").select("name, muscle_group").then(({ data: rows }) => alive && setCatalog(rows || []));
    return () => { alive = false; };
  }, [actor.id]);

  const now = useMemo(() => data && monthStats(data.workouts, data.sets, key), [data, key]);
  const isCurrent = key === monthKey(new Date());
  // Il mese in corso si confronta con lo stesso tratto del mese prima: al 5 del mese non deve sembrare un crollo.
  const day = isCurrent ? Number(today.slice(8, 10)) : 31;
  const before = useMemo(() => data && monthStats(data.workouts, data.sets, shiftMonth(key, -1), day), [data, key, day]);
  const areas = useMemo(() => data && areaDistribution(data.workouts, data.sets, key, catalog), [data, key, catalog]);
  const streak = data ? weeksInARow(data.workouts, today) : 0;
  const prevName = monthLabel(shiftMonth(key, -1)).split(" ")[0].toLowerCase();
  const zones = areas && splitAreas(areas);

  const tiles = now && [
    ["Allenamenti", now.workouts, before.workouts, String],
    ["Durata", now.minutes, before.minutes, hm],
    ["Volume", now.volume, before.volume, kg],
    ["Serie", now.sets, before.sets, String],
  ];
  const max = areas ? Math.max(1, ...areas.map(a => a.sets)) : 1;

  return (
    <section className="hf-page month-report">
      <Band back={{ to: "/allenamento", label: "Allenamento" }} eyebrow="Report del mese" title={monthLabel(key)}>
        <div className="mr-nav">
          <button type="button" className="icon-btn on-band" aria-label="Mese precedente" onClick={() => setKey(shiftMonth(key, -1))}><ChevronLeft size={20} strokeWidth={1.75} aria-hidden="true" /></button>
          <button type="button" className="icon-btn on-band" aria-label="Mese successivo" disabled={isCurrent} onClick={() => setKey(shiftMonth(key, 1))}><ChevronRight size={20} strokeWidth={1.75} aria-hidden="true" /></button>
        </div>
      </Band>
      <div className="hf-cards">
        {!data && <p className="muted">Caricamento…</p>}
        {now && (
          <>
            {isCurrent && <p className="mr-compare">Mese in corso, confrontato con {prevName} fino allo stesso giorno.</p>}
            <ul className="mr-tiles" aria-label="Riepilogo">
              {tiles.map(([label, v, p, fmt]) => (
                <li key={label} className="hf-card mr-tile">
                  <span className="mr-label">{label}</span>
                  <strong className="num">{fmt(v)}</strong>
                  <small className="muted"><span className={v > p ? "mr-up" : v < p ? "mr-down" : ""}>{v > p ? "↑" : v < p ? "↓" : "="}</span> {fmt(p)} a {prevName}</small>
                </li>
              ))}
            </ul>

            <div className="hf-card mr-cal">
              <div className="hf-head">
                <h2>Giorni di allenamento</h2>
                <span className="hf-meta mr-streak"><Flame size={16} strokeWidth={1.75} aria-hidden="true" />{streak} {streak === 1 ? "settimana" : "settimane"} di fila</span>
              </div>
              <div className="mr-grid" role="grid" aria-label={`Calendario di ${monthLabel(key)}`}>
                {DOW.map(d => <span key={d} className="mr-dow" role="columnheader">{d}</span>)}
                {monthGrid(key).map((day, i) => day
                  ? <span key={day} role="gridcell" className={`mr-day num${now.days.includes(day) ? " on" : ""}${day === today ? " today" : ""}`}
                      aria-label={`${Number(day.slice(8))}${now.days.includes(day) ? ", allenamento fatto" : ""}`}>{Number(day.slice(8))}</span>
                  : <span key={`e${i}`} className="mr-day empty" aria-hidden="true" />)}
              </div>
            </div>

            <div className="hf-card mr-areas">
              <div className="hf-head"><h2>Distribuzione per zona</h2><span className="hf-meta">serie fatte</span></div>
              {!zones.done.length ? <p className="muted">Nessuna serie registrata in questo mese.</p> : (
                <ul className="mr-bars">
                  {zones.done.map(a => (
                    <li key={a.name}>
                      <span className="mr-bar-name">{a.name}</span>
                      <span className="mr-bar"><span style={{ width: `${(a.sets / max) * 100}%` }} /></span>
                      <span className="num mr-bar-n">{a.sets}</span>
                    </li>
                  ))}
                </ul>
              )}
              {zones.done.length > 0 && zones.none.length > 0 && <p className="muted mr-none">Ancora nessuna serie: {zones.none.join(", ").toLowerCase()}.</p>}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
