import { useEffect, useMemo, useRef, useState } from "react";
import { LineChart as LineIcon } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { todayIso } from "../../lib/format.js";
import { addDays } from "../../lib/checkinMath.js";
import { groupWeekly, weekEnds } from "../../lib/groupVolume.js";
import { loadSettings } from "../checkin/checkinApi.js";
import useChartWidth from "../progress/useChartWidth.js";
import { useDesk } from "../../ui/desk/useDesk.js";

// Volume per gruppo muscolare (Nave 20/12), in cima alla sezione Allenamento della scheda atleta:
// grafico a linee settimana per settimana, una linea per gruppo muscolare, con le serie allenanti totali
// oppure le ripetizioni totali della settimana. Il riscaldamento non conta.
const PERIODS = [[4, "1 mese"], [13, "3 mesi"], [26, "6 mesi"], [52, "1 anno"]];
const METRICS = { sets: { label: "Serie", unit: "serie" }, reps: { label: "Ripetizioni", unit: "rip." } };
// Colori distinti, leggibili su fondo chiaro e scuro; lo stesso gruppo ha sempre lo stesso colore.
const COLORS = ["#2F6FD6", "#E07A1F", "#2E9E6A", "#C2417A", "#8E5AC8", "#C9A227", "#0E9AA7", "#D64545", "#9C6B4E", "#5BA8E0", "#6B8E23", "#B5651D", "#7A7AB8", "#D97AA8", "#4F7F6F", "#A0A0A0"];
const PAD = { l: 44, r: 14, t: 20, b: 28 };
const short = iso => { const d = new Date(`${iso}T12:00:00`); return `${d.getDate()}/${d.getMonth() + 1}`; };
const fmt = v => Number(v).toLocaleString("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });

export default function GroupVolume({ athleteId }) {
  const [weeks, setWeeks] = useState(13);
  const [metric, setMetric] = useState("sets");
  const [hidden, setHidden] = useState([]);
  const [hover, setHover] = useState(null);
  const [data, setData] = useState(null);
  const svgRef = useRef(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const today = todayIso();
      const config = await loadSettings(athleteId).catch(() => null);
      const weekday = config?.weekday ?? 0;
      const from = addDays(weekEnds(today, weekday, 52)[0], -6);
      const [{ data: workouts }, { data: catalog }] = await Promise.all([
        supabase.from("workout_logs").select("id, performed_on, status").eq("athlete_id", athleteId).gte("performed_on", from),
        supabase.from("exercises").select("name, muscle_group"),
      ]);
      const ids = (workouts || []).filter(w => w.status === "done").map(w => w.id);
      const sets = [];
      for (let k = 0; k < ids.length; k += 150) {
        const { data: rows } = await supabase.from("set_logs").select("workout_id, exercise_name, reps, timed, kind, done_at").in("workout_id", ids.slice(k, k + 150));
        sets.push(...(rows || []));
      }
      if (alive) setData({ today, weekday, workouts: workouts || [], sets, catalog: catalog || [] });
    })().catch(() => alive && setData({ today: todayIso(), weekday: 0, workouts: [], sets: [], catalog: [] }));
    return () => { alive = false; };
  }, [athleteId]);

  // Il colore segue il gruppo sull'anno intero, così non cambia quando si cambia periodo.
  const colorOf = useMemo(() => {
    const all = data ? groupWeekly({ ...data, weeks: 52 }).groups.map(g => g.group) : [];
    return g => COLORS[Math.max(0, all.indexOf(g)) % COLORS.length];
  }, [data]);
  const res = useMemo(() => (data ? groupWeekly({ ...data, weeks }) : null), [data, weeks]);
  const groups = res ? res.groups.filter(g => g[metric].some(v => v > 0)) : [];
  const shown = groups.filter(g => !hidden.includes(g.group));
  const unit = METRICS[metric].unit;

  // Più largo e basso su computer: le scritte restano della stessa misura e il grafico non occupa tutto lo schermo.
  // Sul telefono il disegno è largo quanto lo schermo: così numeri e date restano leggibili.
  const [plotRef, phoneW] = useChartWidth();
  const [W, H] = { phone: [phoneW, 250], tablet: [900, 260], desk: [1100, 260] }[useDesk()];
  const plotW = W - PAD.l - PAD.r, plotB = H - PAD.b;
  const n = res?.weeks.length || 1;
  const step = plotW / Math.max(1, n - 1);
  const X = i => PAD.l + (n === 1 ? plotW / 2 : step * i);
  // Tacche intere e tonde (serie e ripetizioni sono numeri interi); la più alta sta sopra il valore massimo.
  const maxV = Math.max(1, ...shown.flatMap(g => g[metric]));
  const raw = maxV / 4, mag = 10 ** Math.floor(Math.log10(raw));
  const tick = Math.max(1, [1, 2, 5, 10].map(m => m * mag).find(st => st >= raw));
  const top = Math.ceil((maxV * 1.05) / tick) * tick;
  const ticks = Array.from({ length: Math.round(top / tick) + 1 }, (_, k) => k * tick);
  const Y = v => PAD.t + (1 - v / top) * (plotB - PAD.t);
  const every = Math.ceil(n / (W < 420 ? 5 : 7));
  const onMove = e => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box || !res) return;
    const x = ((e.clientX - box.left) / box.width) * W;
    const i = Math.max(0, Math.min(n - 1, Math.round((x - PAD.l) / (n === 1 ? 1 : step))));
    setHover({ i, left: (X(i) / W) * 100 });
  };
  const toggle = g => setHidden(h => (h.includes(g) ? h.filter(x => x !== g) : [...h, g]));
  const tipRows = hover ? shown.map(g => ({ group: g.group, value: g[metric][hover.i] })).sort((a, b) => b.value - a.value) : [];

  return (
    <section className="hf-card gv" aria-labelledby="gv-title">
      <div className="hf-head">
        <span className="hf-head-icon" aria-hidden="true"><LineIcon size={16} strokeWidth={2} /></span>
        <h2 id="gv-title" className="eyebrow-title">Volume per gruppo muscolare</h2>
      </div>
      <div className="gv-tools">
        <div className="seg" role="radiogroup" aria-label="Misura">
          {Object.entries(METRICS).map(([k, m]) => (
            <button key={k} type="button" role="radio" className="seg-btn" aria-checked={metric === k} onClick={() => setMetric(k)}>{m.label}</button>
          ))}
        </div>
        <div className="seg" role="radiogroup" aria-label="Periodo">
          {PERIODS.map(([w, label]) => (
            <button key={w} type="button" role="radio" className="seg-btn" aria-checked={weeks === w} onClick={() => setWeeks(w)}>{label}</button>
          ))}
        </div>
      </div>
      {!data && <p className="muted" style={{ margin: 0 }}>Caricamento…</p>}
      {data && groups.length === 0 && <p className="muted" style={{ margin: 0 }}>Nessuna serie allenante registrata nel periodo.</p>}
      {groups.length > 0 && (
        <>
          <p className="muted hint gv-note">
            {metric === "sets" ? "Serie allenanti totali" : "Ripetizioni totali delle serie allenanti"} di ogni settimana, per gruppo muscolare. Il riscaldamento non conta{metric === "reps" ? ", e nemmeno le serie a tempo" : ""}. Tocca un gruppo per nasconderlo o mostrarlo.
          </p>
          <div className="gv-legend" role="group" aria-label="Gruppi muscolari">
            {groups.map(g => (
              <button key={g.group} type="button" className="line-chip gv-chip" aria-pressed={!hidden.includes(g.group)} onClick={() => toggle(g.group)}>
                <i style={{ background: colorOf(g.group) }} aria-hidden="true" />{g.group}
              </button>
            ))}
            {hidden.length > 0 && <button type="button" className="btn link gv-all" onClick={() => setHidden([])}>Mostra tutti</button>}
            {hidden.length === 0 && groups.length > 1 && <button type="button" className="btn link gv-all" onClick={() => setHidden(groups.map(g => g.group))}>Nascondi tutti</button>}
          </div>
          <div className="dual-plot" ref={plotRef} onPointerLeave={() => setHover(null)}>
            <svg ref={svgRef} className="chart dual-chart gv-chart" viewBox={`0 0 ${W} ${H}`} role="img" onPointerMove={onMove} onPointerDown={onMove}
              aria-label={`${METRICS[metric].label} a settimana per gruppo muscolare, ultime ${n} settimane. Ultima settimana: ${shown.map(g => `${g.group} ${fmt(g[metric].at(-1))} ${unit}`).join(", ") || "nessun gruppo mostrato"}.`}>
              {ticks.map(t => (
                <g key={t}><line className="grid" x1={PAD.l} x2={W - PAD.r} y1={Y(t)} y2={Y(t)} />
                  <text x={PAD.l - 6} y={Y(t) + 4} textAnchor="end">{fmt(t)}</text></g>
              ))}
              <text className="axis-name" x={PAD.l - 6} y={PAD.t - 8} textAnchor="end">{unit}</text>
              {shown.map(g => {
                const d = g[metric].map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
                return (
                  <g key={g.group} style={{ fill: colorOf(g.group) }}>
                    <path className="dual-line" d={d} style={{ stroke: colorOf(g.group) }} />
                    {g[metric].map((v, i) => (
                      <circle key={i} cx={X(i)} cy={Y(v)} r="2.75"><title>{`${g.group}, settimana al ${short(res.weeks[i])}: ${fmt(v)} ${unit}`}</title></circle>
                    ))}
                  </g>
                );
              })}
              {hover && <line className="dual-guide" x1={X(hover.i)} x2={X(hover.i)} y1={PAD.t} y2={plotB} />}
              {hover && shown.map(g => <circle key={`h${g.group}`} className="dual-hover-dot" cx={X(hover.i)} cy={Y(g[metric][hover.i])} r="4.5" style={{ stroke: colorOf(g.group) }} />)}
              {res.weeks.map((w, i) => ((n - 1 - i) % every === 0) && (
                <text key={w} x={X(i)} y={H - 6} textAnchor="middle">{short(w)}</text>
              ))}
            </svg>
            {hover && shown.length > 0 && (
              <div className={`dual-tip${hover.left > 55 ? " left" : ""}`} style={{ left: `${hover.left}%` }} role="status">
                <strong>Settimana al {short(res.weeks[hover.i])}</strong>
                {tipRows.map(r => <span key={r.group}><i style={{ background: colorOf(r.group) }} aria-hidden="true" />{r.group}<b className="num">{fmt(r.value)} {unit}</b></span>)}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
