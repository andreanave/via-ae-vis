import { useEffect, useMemo, useState } from "react";
import { Flag, SlidersHorizontal } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { addDays } from "../../lib/checkinMath.js";
import { todayIso } from "../../lib/format.js";
import { crossWeeks } from "../../lib/crossWeek.js";
import { CHARTS, SCALES, VARIABLES, axisDomain, cleanRanges, niceTicks, seriesOf } from "../../lib/coachCharts.js";
import { loadEntries, loadSettings } from "../checkin/checkinApi.js";
import Sheet from "../../ui/Sheet.jsx";
import { CHANGE_AREAS, changeLabel, placeChanges } from "../../lib/planChanges.js";
import "../../styles/comunicati-1112.css";

// Grafici del Report del coach (6/12): due assi per grafico, una linea per variabile, colori fissi.
const W = 560, H = 250, PAD = { l: 52, r: 52, t: 20, b: 28 };
// Periodi in mesi (Nave 10/12): i grafici restano a punti settimanali.
const PERIODS = [{ weeks: 4, label: "1 mese" }, { weeks: 13, label: "3 mesi" }, { weeks: 26, label: "6 mesi" }, { weeks: 52, label: "1 anno" }];
const short = iso => { const d = new Date(`${iso}T12:00:00`); return `${d.getDate()}/${d.getMonth() + 1}`; };
const fmt = (v, d = 0) => (v === null || v === undefined ? "—" : Number(v).toLocaleString("it-IT", { maximumFractionDigits: d, useGrouping: "always" }));
// Decimali delle tacche secondo il passo (2,5 resta 2,5 e non diventa 3).
const tickFmt = (t, ticks) => { const st = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : 1; return fmt(t, st % 1 ? 1 : 0); };

function DualChart({ chart, rows, ranges, marks = [] }) {
  const plotW = W - PAD.l - PAD.r, plotB = H - PAD.b;
  const step = plotW / Math.max(1, rows.length - 1);
  const X = i => PAD.l + (rows.length === 1 ? plotW / 2 : step * i);
  // Il segno di una dieta o scheda nuova sta un po' sopra il grafico; se due cadono vicini il secondo scende.
  let lastX = -99, lane = 0;
  const flags = marks.map(m => { const x = X(m.pos); lane = x - lastX < 16 ? lane + 1 : 0; lastX = x; return { ...m, x, y: PAD.t - 2 + lane * 15 }; });
  const side = keys => {
    const scale = VARIABLES[keys[0]].scale;
    const dom = axisDomain(scale, keys.flatMap(k => seriesOf(rows, k).map(p => p.value)), ranges);
    const Y = v => PAD.t + (1 - (v - dom.min) / (dom.max - dom.min)) * (plotB - PAD.t);
    return { scale, dom, Y, ticks: niceTicks(dom.min, dom.max) };
  };
  const L = side(chart.left), R = side(chart.right);
  const lines = [...chart.left.map(k => [k, L]), ...chart.right.map(k => [k, R])].map(([key, ax]) => {
    const pts = seriesOf(rows, key).map((p, i) => (p.value === null ? null : { cx: X(i), cy: ax.Y(p.value), week: p.x, value: p.value }));
    // Le settimane senza dato interrompono la linea.
    const d = pts.map((p, i) => (p ? `${pts[i - 1] ? "L" : "M"}${p.cx.toFixed(1)},${p.cy.toFixed(1)}` : "")).join(" ");
    return { key, v: VARIABLES[key], pts: pts.filter(Boolean), d };
  });
  const clip = `clip-${chart.id}`;
  const last = lines.map(l => `${l.v.label} ${fmt(l.pts.at(-1)?.value, l.v.decimals)}${l.v.unit ? ` ${l.v.unit}` : ""}`).join(", ");
  const every = Math.ceil(rows.length / 7);

  return (
    <figure className="dual">
      <figcaption className="dual-head">
        <h3>{chart.title}</h3>
        <ul className="dual-legend">
          {lines.map(l => (
            <li key={l.key}><i style={{ background: l.v.color }} aria-hidden="true" />{l.v.label}
              <span className="muted">{chart.left.includes(l.key) ? " · sx" : " · dx"}</span></li>
          ))}
        </ul>
      </figcaption>
      <svg className="chart dual-chart" viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label={`${chart.title}, ultime ${rows.length} settimane. Ultimi valori: ${last}.`}>
        <defs><clipPath id={clip}><rect x={PAD.l} y={PAD.t - 4} width={plotW} height={plotB - PAD.t + 8} /></clipPath></defs>
        {L.ticks.map(t => (
          <g key={`l${t}`}><line className="grid" x1={PAD.l} x2={W - PAD.r} y1={L.Y(t)} y2={L.Y(t)} />
            <text x={PAD.l - 6} y={L.Y(t) + 4} textAnchor="end">{tickFmt(t, L.ticks)}</text></g>
        ))}
        {R.ticks.map(t => (
          <text key={`r${t}`} x={W - PAD.r + 6} y={R.Y(t) + 4} textAnchor="start">{tickFmt(t, R.ticks)}</text>
        ))}
        <text className="axis-name" x={PAD.l - 6} y={PAD.t - 8} textAnchor="end">{SCALES[L.scale].unit || ""}</text>
        <text className="axis-name" x={W - PAD.r + 6} y={PAD.t - 8} textAnchor="start">{SCALES[R.scale].unit || ""}</text>
        {flags.map(f => (
          <g key={`${f.area}${f.day}`} className={`plan-mark ${f.area}`}>
            <line x1={f.x} x2={f.x} y1={PAD.t} y2={plotB} />
            <circle cx={f.x} cy={f.y} r="7" />
            <text x={f.x} y={f.y + 3.5} textAnchor="middle">{CHANGE_AREAS[f.area].short}</text>
            <title>{`${short(f.day)}: ${f.items.map(changeLabel).join("; ")}`}</title>
          </g>
        ))}
        <g clipPath={`url(#${clip})`}>
          {lines.map(l => <path key={l.key} className="dual-line" d={l.d} style={{ stroke: l.v.color }} />)}
          {lines.map(l => (
            <g key={`p${l.key}`} style={{ fill: l.v.color }}>
              {l.pts.map(p => (
                <circle key={p.week} cx={p.cx} cy={p.cy} r="3"><title>{`${l.v.label}, settimana al ${short(p.week)}: ${fmt(p.value, l.v.decimals)}${l.v.unit ? ` ${l.v.unit}` : ""}`}</title></circle>
              ))}
            </g>
          ))}
        </g>
        {rows.map((r, i) => ((rows.length - 1 - i) % every === 0) && (
          <text key={r.weekEnd} x={X(i)} y={H - 6} textAnchor="middle">{short(r.weekEnd)}</text>
        ))}
      </svg>
    </figure>
  );
}

export default function CoachCharts({ athleteId, professionalId, readOnly }) {
  const [weeks, setWeeks] = useState(13);
  const [data, setData] = useState(null);
  const [ranges, setRanges] = useState({});
  const [editing, setEditing] = useState(null); // bozza dei limiti nel pannello
  const [saveState, setSaveState] = useState("");
  // Segni dei cambi di scheda e alimentazione (Nave 11/12), accesi di base; la scelta resta sul dispositivo.
  const [showMarks, setShowMarks] = useState(() => { try { return localStorage.getItem("app.coach.chartMarks") !== "off"; } catch { return true; } });
  const toggleMarks = () => setShowMarks(v => { try { localStorage.setItem("app.coach.chartMarks", v ? "off" : "on"); } catch { /* */ } return !v; });

  useEffect(() => {
    let active = true;
    (async () => {
      const today = todayIso();
      const from = addDays(today, -7 * 52 - 7);
      const [config, entries, workouts, weeklies, plans, saved, changes] = await Promise.all([
        loadSettings(athleteId).catch(() => null),
        loadEntries(athleteId, from, today).catch(() => []),
        supabase.from("workout_logs").select("performed_on, status").eq("athlete_id", athleteId).gte("performed_on", from).then(r => r.data || []),
        supabase.from("weekly_checkins").select("week_end, status, confirmed_at").eq("athlete_id", athleteId).gte("week_end", from).then(r => r.data || []),
        supabase.from("nutrition_plans").select("id, title, version, status, valid_from, activated_at, created_at, content").eq("athlete_id", athleteId).neq("status", "draft").then(r => r.data || []),
        supabase.from("coach_notes").select("chart_ranges").eq("athlete_id", athleteId).eq("professional_id", professionalId).maybeSingle()
          .then(r => r.data?.chart_ranges || {}, () => ({})),
        supabase.from("plan_changes").select("area, kind, title, changed_on, note, note_seen_at").eq("athlete_id", athleteId).gte("changed_on", from)
          .then(r => r.data || [], () => []),
      ]);
      if (!active) return;
      setData({ today, weekday: config?.weekday ?? 0, entries, workouts, weeklies, plans, changes });
      setRanges(saved || {});
    })();
    return () => { active = false; };
  }, [athleteId, professionalId]);

  const rows = useMemo(() => (data ? crossWeeks({ ...data, weeks }) : null), [data, weeks]);
  const marks = useMemo(() => (rows ? placeChanges(data.changes || [], rows) : []), [rows, data]);

  const save = async () => {
    const next = cleanRanges(editing);
    setSaveState("saving");
    const { error } = await supabase.from("coach_notes")
      .upsert({ athlete_id: athleteId, professional_id: professionalId, chart_ranges: next }, { onConflict: "athlete_id,professional_id" });
    if (error) { setSaveState("error"); return; }
    setRanges(next); setSaveState(""); setEditing(null);
  };
  const auto = useMemo(() => {
    if (!rows) return {};
    // Limiti automatici di ogni scala, mostrati come suggerimento nel pannello.
    return Object.fromEntries(Object.keys(SCALES).map(s => {
      const keys = Object.keys(VARIABLES).filter(k => VARIABLES[k].scale === s);
      return [s, axisDomain(s, keys.flatMap(k => seriesOf(rows, k).map(p => p.value)))];
    }));
  }, [rows]);

  if (!rows) return <p className="muted">Caricamento…</p>;
  return (
    <div className="dual-charts">
      <div className="dual-toolbar">
        <div className="seg" role="group" aria-label="Periodo dei grafici">
          {PERIODS.map(p => <button key={p.weeks} type="button" className="seg-btn" aria-pressed={weeks === p.weeks} onClick={() => setWeeks(p.weeks)}>{p.label}</button>)}
        </div>
        <button type="button" className="btn ghost sm" aria-pressed={showMarks} onClick={toggleMarks}>
          <Flag size={16} strokeWidth={1.5} aria-hidden="true" />Cambi di piano
        </button>
        <button type="button" className="btn ghost sm" onClick={() => { setSaveState(""); setEditing(Object.fromEntries(Object.keys(SCALES).map(k => [k, { min: ranges[k]?.min ?? "", max: ranges[k]?.max ?? "" }]))); }}>
          <SlidersHorizontal size={16} strokeWidth={1.5} aria-hidden="true" />Minimi e massimi
        </button>
      </div>
      {CHARTS.map(c => <DualChart key={c.id} chart={c} rows={rows} ranges={ranges} marks={showMarks ? marks : []} />)}
      {showMarks && (
        <div className="plan-marks-list">
          <h3 className="eyebrow">Cambi nel periodo</h3>
          {marks.length === 0 && <p className="muted hint" style={{ margin: 0 }}>Nessuna dieta o scheda nuova in questo periodo.</p>}
          {marks.length > 0 && (
            <ul>
              {[...marks].reverse().map(m => (
                <li key={`${m.area}${m.day}`} className={`plan-mark-row ${m.area}`}>
                  <span className="plan-mark-dot" aria-hidden="true">{CHANGE_AREAS[m.area].short}</span>
                  <span className="num">{short(m.day)}</span>
                  <span>{m.items.map(changeLabel).join(" · ")}
                    {m.items.filter(c => c.note).map((c, i) => (
                      <span key={i} className="plan-mark-note">«{c.note}»{c.note_seen_at ? " · letta" : " · non ancora letta"}</span>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="muted hint" style={{ margin: 0 }}>Medie settimanali dai report dell'atleta. Kcal e macro sono quelli del piano attivo in quella settimana, non quanto mangiato.</p>

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title="Minimi e massimi degli assi">
        {editing && (
          <div className="ios-form">
            <p className="muted hint" style={{ margin: "0 0.5rem" }}>Valgono solo per questo atleta e in tutti i grafici dove compare la scala. Lascia vuoto per il valore automatico.</p>
            {Object.entries(SCALES).map(([key, s]) => (
              <div key={key}>
                <h3 className="ios-header">{s.label}{s.unit ? ` (${s.unit})` : ""}</h3>
                <ul className="ios-group">
                  {["min", "max"].map(f => (
                    <li key={f} className="ios-row">
                      <label className="ios-label" htmlFor={`rng-${key}-${f}`}>{f === "min" ? "Minimo" : "Massimo"}</label>
                      <input id={`rng-${key}-${f}`} className="ios-input num" inputMode="decimal" readOnly={readOnly}
                        placeholder={`auto ${fmt(auto[key]?.[f], key === "weight" ? 1 : 0)}`} value={editing[key][f]}
                        onChange={e => setEditing({ ...editing, [key]: { ...editing[key], [f]: e.target.value } })} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {saveState === "error" && <div className="notice error">Non riesco a salvare. Riprova tra poco.</div>}
            {!readOnly && <button type="button" className="btn block" disabled={saveState === "saving"} onClick={save}>{saveState === "saving" ? "Salvataggio…" : "Salva"}</button>}
          </div>
        )}
      </Sheet>
    </div>
  );
}
