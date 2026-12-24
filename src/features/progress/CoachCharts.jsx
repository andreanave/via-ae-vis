import { useEffect, useMemo, useRef, useState } from "react";
import { Flag, LayoutList, Maximize2, MoreHorizontal, SlidersHorizontal, Table2 } from "lucide-react";
import Menu from "../../ui/Menu.jsx";
import { useCoachPrefs } from "../../lib/coachPrefs.js";
import { supabase } from "../../lib/supabase.js";
import { addDays } from "../../lib/checkinMath.js";
import { todayIso } from "../../lib/format.js";
import { crossWeeks } from "../../lib/crossWeek.js";
import { CHARTS, SCALES, VARIABLES, axisDomain, cleanRanges, niceTicks, seriesOf } from "../../lib/coachCharts.js";
import { loadEntries, loadSettings } from "../checkin/checkinApi.js";
import { workoutSetCounts } from "../../lib/groupVolume.js";
import Sheet from "../../ui/Sheet.jsx";
import { CHANGE_AREAS, changeLabel, placeChanges } from "../../lib/planChanges.js";
import useChartWidth from "./useChartWidth.js";
import "../../styles/comunicati-1112.css";

// Grafici del Report del coach (6/12): due assi per grafico, una linea per variabile, colori fissi.
const H = 250, WIDE = { l: 52, r: 52, t: 20, b: 28 }, NARROW = { l: 38, r: 38, t: 20, b: 28 };
// Periodi in mesi (Nave 10/12): i grafici restano a punti settimanali.
const PERIODS = [{ weeks: 4, label: "1 mese" }, { weeks: 13, label: "3 mesi" }, { weeks: 26, label: "6 mesi" }, { weeks: 52, label: "1 anno" }];
const short = iso => { const d = new Date(`${iso}T12:00:00`); return `${d.getDate()}/${d.getMonth() + 1}`; };
const fmt = (v, d = 0) => (v === null || v === undefined ? "—" : Number(v).toLocaleString("it-IT", { maximumFractionDigits: d, useGrouping: "always" }));
// Decimali delle tacche secondo il passo (2,5 resta 2,5 e non diventa 3).
const tickFmt = (t, ticks) => { const st = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : 1; return fmt(t, st % 1 ? 1 : 0); };

function DualChart({ chart, rows, ranges, marks = [], onExpand, hidden = [], big = false, showValues = false }) {
  // Al passaggio del mouse (o col dito) una riga verticale e il riquadro con i valori di quella settimana (Nave 13/12).
  const [hover, setHover] = useState(null);
  const svgRef = useRef(null);
  const [plotRef, W] = useChartWidth();
  const PAD = W < 420 ? NARROW : WIDE;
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
  const lines = [...chart.left.map(k => [k, L]), ...chart.right.map(k => [k, R])].filter(([k]) => !hidden.includes(k)).map(([key, ax]) => {
    const pts = seriesOf(rows, key).map((p, i) => (p.value === null ? null : { cx: X(i), cy: ax.Y(p.value), week: p.x, value: p.value }));
    // Le settimane senza dato interrompono la linea.
    const d = pts.map((p, i) => (p ? `${pts[i - 1] ? "L" : "M"}${p.cx.toFixed(1)},${p.cy.toFixed(1)}` : "")).join(" ");
    return { key, v: VARIABLES[key], pts: pts.filter(Boolean), d };
  });
  const clip = `clip-${chart.id}`;
  const last = lines.map(l => `${l.v.label} ${fmt(l.pts.at(-1)?.value, l.v.decimals)}${l.v.unit ? ` ${l.v.unit}` : ""}`).join(", ");
  const every = Math.ceil(rows.length / (W < 420 ? 5 : big ? 12 : 7));
  const onMove = e => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box) return;
    const x = ((e.clientX - box.left) / box.width) * W;
    const i = Math.max(0, Math.min(rows.length - 1, Math.round((x - PAD.l) / (rows.length === 1 ? 1 : step))));
    setHover({ i, left: (X(i) / W) * 100 });
  };
  const hoverRows = hover && lines.map(l => {
    const p = l.pts.find(q => q.week === rows[hover.i].weekEnd);
    return { key: l.key, label: l.v.label, color: l.v.color, text: p ? `${fmt(p.value, l.v.decimals)}${l.v.unit ? ` ${l.v.unit}` : ""}` : "—" };
  });
  const hoverMarks = hover ? flags.filter(f => Math.round(f.pos) === hover.i) : [];

  return (
    <figure className="dual">
      <figcaption className="dual-head">
        <div className="dual-title-row">
          <h3>{chart.title}</h3>
          {onExpand && (
            <button type="button" className="icon-btn dual-expand" aria-label={`Apri «${chart.title}» a schermo grande`} onClick={onExpand}>
              <Maximize2 size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>
        <ul className="dual-legend">
          {lines.map(l => (
            <li key={l.key}><i style={{ background: l.v.color }} aria-hidden="true" />{l.v.label}
              <span className="muted">{chart.left.includes(l.key) ? " · sx" : " · dx"}</span></li>
          ))}
        </ul>
      </figcaption>
      <div className="dual-plot" ref={plotRef} onPointerLeave={() => setHover(null)}>
      <svg ref={svgRef} className="chart dual-chart" viewBox={`0 0 ${W} ${H}`} role="img" onPointerMove={onMove} onPointerDown={onMove}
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
        {showValues && lines.map(l => l.pts.map(p => (
          <text key={`v${l.key}${p.week}`} className="dual-value" x={p.cx} y={p.cy - 7} textAnchor="middle" style={{ fill: l.v.color }}>{fmt(p.value, l.v.decimals)}</text>
        )))}
        {hover && <line className="dual-guide" x1={X(hover.i)} x2={X(hover.i)} y1={PAD.t} y2={plotB} />}
        {hover && lines.map(l => { const p = l.pts.find(q => q.week === rows[hover.i].weekEnd); return p && <circle key={`h${l.key}`} className="dual-hover-dot" cx={p.cx} cy={p.cy} r="5" style={{ stroke: l.v.color }} />; })}
        {rows.map((r, i) => ((rows.length - 1 - i) % every === 0) && (
          <text key={r.weekEnd} x={X(i)} y={H - 6} textAnchor="middle">{short(r.weekEnd)}</text>
        ))}
      </svg>
      {hover && (
        <div className={`dual-tip${hover.left > 60 ? " left" : ""}`} style={{ left: `${hover.left}%` }} role="status">
          <strong>Settimana al {short(rows[hover.i].weekEnd)}</strong>
          {hoverRows.map(h => <span key={h.key}><i style={{ background: h.color }} aria-hidden="true" />{h.label}<b className="num">{h.text}</b></span>)}
          {hoverMarks.map(m => <span key={m.area} className="dual-tip-mark">{m.items.map(changeLabel).join("; ")}</span>)}
        </div>
      )}
      </div>
    </figure>
  );
}

export default function CoachCharts({ athleteId, professionalId, readOnly }) {
  const [weeks, setWeeks] = useState(13);
  const [data, setData] = useState(null);
  const [ranges, setRanges] = useState({});
  const [editing, setEditing] = useState(null); // bozza dei limiti nel pannello
  const [saveState, setSaveState] = useState("");
  // Grafici scelti, su misura e cambi di piano attivi per il coach (Nave 13/12).
  const [prefs, updatePrefs] = useCoachPrefs(professionalId);
  const [big, setBig] = useState(null); // grafico aperto a schermo grande
  const [bigHidden, setBigHidden] = useState([]);
  const [bigValues, setBigValues] = useState(false);
  const [panel, setPanel] = useState(null); // "choose" | "custom"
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
        supabase.from("workout_logs").select("id, performed_on, status").eq("athlete_id", athleteId).gte("performed_on", from).then(r => r.data || []),
        supabase.from("weekly_checkins").select("week_end, status, confirmed_at").eq("athlete_id", athleteId).gte("week_end", from).then(r => r.data || []),
        supabase.from("nutrition_plans").select("id, title, version, status, valid_from, activated_at, created_at, content").eq("athlete_id", athleteId).neq("status", "draft").then(r => r.data || []),
        supabase.from("coach_notes").select("chart_ranges").eq("athlete_id", athleteId).eq("professional_id", professionalId).maybeSingle()
          .then(r => r.data?.chart_ranges || {}, () => ({})),
        supabase.from("plan_changes").select("area, kind, title, changed_on, note, note_seen_at").eq("athlete_id", athleteId).gte("changed_on", from)
          .then(r => r.data || [], () => []),
      ]);
      // Serie allenanti di ogni seduta fatta (riscaldamento escluso), a blocchi per non fare richieste troppo lunghe.
      const doneIds = workouts.filter(w => w.status === "done").map(w => w.id);
      const sets = [];
      for (let k = 0; k < doneIds.length; k += 150) {
        const { data: rows } = await supabase.from("set_logs").select("workout_id, kind, done_at").in("workout_id", doneIds.slice(k, k + 150));
        sets.push(...(rows || []));
      }
      const counts = workoutSetCounts(sets);
      const withSets = workouts.map(w => ({ ...w, sets: w.status === "done" ? counts.get(w.id) || 0 : null }));
      if (!active) return;
      setData({ today, weekday: config?.weekday ?? 0, entries, workouts: withSets, weeklies, plans, changes });
      setRanges(saved || {});
    })();
    return () => { active = false; };
  }, [athleteId, professionalId]);

  const rows = useMemo(() => (data ? crossWeeks({ ...data, weeks }) : null), [data, weeks]);
  const areasOn = [prefs.planChangesDiet && "nutrition", prefs.planChangesProgram && "training"].filter(Boolean);
  const marks = useMemo(() => (rows ? placeChanges((data.changes || []).filter(c => areasOn.includes(c.area)), rows) : []), [rows, data, areasOn.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const marksOn = showMarks && areasOn.length > 0;
  const custom = (prefs.customChart || []).filter(k => VARIABLES[k]);
  const customChart = useMemo(() => {
    if (!custom.length) return null;
    const scales = [...new Set(custom.map(k => VARIABLES[k].scale))];
    const left = custom.filter(k => VARIABLES[k].scale === scales[0]);
    const right = custom.filter(k => VARIABLES[k].scale === scales[1]);
    return { id: "custom", title: "Il tuo grafico", left, right: right.length ? right : left };
  }, [custom.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  // Grafici nuovi (serie allenanti e kcal, 19/12): compaiono anche a chi aveva già scelto i suoi, finché non li toglie.
  const known = prefs.chartKnown || ["kcal-macro", "kcal-weight", "weight-steps", "kcal-load"];
  const keys = prefs.chartKeys ? [...prefs.chartKeys, ...CHARTS.map(c => c.id).filter(id => !known.includes(id) && !prefs.chartKeys.includes(id))] : CHARTS.map(c => c.id);
  const chosen = keys.map(id => CHARTS.find(c => c.id === id)).filter(Boolean);
  const allCharts = [...chosen, ...(customChart ? [customChart] : [])];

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
      {/* Un'unica barra (Nave 13/12: «pulsanti troppo dispersi»): periodo a sinistra, il resto nel menu «…». */}
      <div className="dual-toolbar">
        <div className="seg" role="group" aria-label="Periodo dei grafici">
          {PERIODS.map(p => <button key={p.weeks} type="button" className="seg-btn" aria-pressed={weeks === p.weeks} onClick={() => setWeeks(p.weeks)}>{p.label}</button>)}
        </div>
        <Menu label="Strumenti dei grafici" buttonClass="btn ghost sm dual-more" icon={MoreHorizontal} items={[
          areasOn.length > 0 && { label: showMarks ? "Nascondi i cambi di piano" : "Mostra i cambi di piano", icon: Flag, onSelect: toggleMarks },
          { label: "Scegli i grafici", hint: "Quali vedere e in che ordine", icon: LayoutList, onSelect: () => setPanel("choose") },
          { label: "Grafico e tabella su misura", hint: "Scegli tu i dati", icon: Table2, onSelect: () => setPanel("custom") },
          { label: "Minimi e massimi", icon: SlidersHorizontal, onSelect: () => { setSaveState(""); setEditing(Object.fromEntries(Object.keys(SCALES).map(k => [k, { min: ranges[k]?.min ?? "", max: ranges[k]?.max ?? "" }]))); } },
        ].filter(Boolean)} />
      </div>
      {allCharts.map(c => <DualChart key={c.id} chart={c} rows={rows} ranges={ranges} marks={marksOn ? marks : []} onExpand={() => { setBig(c); setBigHidden([]); }} />)}
      {customChart && <CustomTable rows={rows} keys={custom} />}
      {marksOn && (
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

      {/* Schermo grande (Nave 13/12): grafico più alto, linee da accendere e spegnere, valori sui punti. */}
      <Sheet open={Boolean(big)} onClose={() => setBig(null)} title={big?.title || "Grafico"} wide>
        {big && (
          <div className="dual-big stack" style={{ gap: "0.75rem" }}>
            <div className="dual-big-tools">
              <div className="seg sm" role="group" aria-label="Periodo">
                {PERIODS.map(p => <button key={p.weeks} type="button" className="seg-btn" aria-pressed={weeks === p.weeks} onClick={() => setWeeks(p.weeks)}>{p.label}</button>)}
              </div>
              <button type="button" className="btn ghost sm" aria-pressed={bigValues} onClick={() => setBigValues(v => !v)}>Valori sui punti</button>
            </div>
            <div className="chips" role="group" aria-label="Linee da mostrare">
              {[...big.left, ...big.right.filter(k => !big.left.includes(k))].map(k => (
                <button key={k} type="button" className="chip line-chip" aria-pressed={!bigHidden.includes(k)}
                  onClick={() => setBigHidden(h => (h.includes(k) ? h.filter(x => x !== k) : [...h, k]))}>
                  <i style={{ background: VARIABLES[k].color }} aria-hidden="true" />{VARIABLES[k].label}
                </button>
              ))}
            </div>
            <DualChart chart={big} rows={rows} ranges={ranges} marks={marksOn ? marks : []} hidden={bigHidden} big showValues={bigValues} />
            <CustomTable rows={rows} keys={[...big.left, ...big.right.filter(k => !big.left.includes(k))].filter(k => !bigHidden.includes(k))} />
          </div>
        )}
      </Sheet>

      <Sheet open={panel === "choose"} onClose={() => setPanel(null)} title="Scegli i grafici">
        <ChartChooser chosen={chosen.map(c => c.id)} readOnly={readOnly} onChange={ids => updatePrefs({ chartKeys: ids, chartKnown: CHARTS.map(c => c.id) })} />
      </Sheet>
      <Sheet open={panel === "custom"} onClose={() => setPanel(null)} title="Grafico e tabella su misura">
        <CustomPicker keys={custom} readOnly={readOnly} onChange={keys => updatePrefs({ customChart: keys })} />
      </Sheet>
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

// Tabella dei valori settimanali delle variabili scelte (Nave 13/12: «grafico personalizzabile messo in tabella»).
function CustomTable({ rows, keys }) {
  if (!keys.length) return null;
  return (
    <div className="table-scroll dual-table">
      <table className="data-table">
        <thead><tr><th>Settimana al</th>{keys.map(k => <th key={k} className="n">{VARIABLES[k].label}{VARIABLES[k].unit ? ` (${VARIABLES[k].unit})` : ""}</th>)}</tr></thead>
        <tbody>
          {[...rows].reverse().map(r => (
            <tr key={r.weekEnd}>
              <th scope="row">{short(r.weekEnd)}</th>
              {keys.map(k => { const v = VARIABLES[k].pick(r); return <td key={k} className="n">{fmt(v === undefined ? null : v, VARIABLES[k].decimals)}</td>; })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ChartChooser({ chosen, readOnly, onChange }) {
  const move = (id, d) => { const i = chosen.indexOf(id), j = i + d; if (j < 0 || j >= chosen.length) return; const n = [...chosen]; [n[i], n[j]] = [n[j], n[i]]; onChange(n); };
  return (
    <div className="ios-form">
      <ul className="ios-group">
        {[...chosen.map(id => CHARTS.find(c => c.id === id)), ...CHARTS.filter(c => !chosen.includes(c.id))].map(c => (
          <li key={c.id} className="ios-row chart-choose-row">
            <label className="ios-label" htmlFor={`ch-${c.id}`}>{c.title}</label>
            {chosen.includes(c.id) && !readOnly && (
              <span className="chart-move">
                <button type="button" className="icon-btn" aria-label={`Sposta su «${c.title}»`} onClick={() => move(c.id, -1)}>↑</button>
                <button type="button" className="icon-btn" aria-label={`Sposta giù «${c.title}»`} onClick={() => move(c.id, 1)}>↓</button>
              </span>
            )}
            <input id={`ch-${c.id}`} type="checkbox" role="switch" className="ios-switch" disabled={readOnly} checked={chosen.includes(c.id)}
              onChange={e => onChange(e.target.checked ? [...chosen, c.id] : chosen.filter(x => x !== c.id))} />
          </li>
        ))}
      </ul>
    </div>
  );
}

// Fino a 4 dati su al massimo due scale (una per asse).
function CustomPicker({ keys, readOnly, onChange }) {
  const scales = [...new Set(keys.map(k => VARIABLES[k].scale))];
  return (
    <div className="ios-form">
      <p className="muted hint" style={{ margin: "0 0.5rem" }}>Fino a 4 dati e al massimo due unità di misura, una per asse. Compare sotto gli altri grafici, con la tabella dei valori.</p>
      <ul className="ios-group">
        {Object.entries(VARIABLES).map(([k, v]) => {
          const on = keys.includes(k);
          const blocked = !on && (keys.length >= 4 || (scales.length >= 2 && !scales.includes(v.scale)));
          return (
            <li key={k}>
              <label className="ios-row"><span className="ios-label"><span className="dot-label"><i className="line-dot" style={{ background: v.color }} aria-hidden="true" />{v.label}</span>{blocked && <small>Già due unità di misura o 4 dati</small>}</span>
                <input type="checkbox" role="switch" className="ios-switch" disabled={readOnly || blocked} checked={on}
                  onChange={e => onChange(e.target.checked ? [...keys, k] : keys.filter(x => x !== k))} />
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
