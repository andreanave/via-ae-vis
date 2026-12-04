import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase.js";
import { addDays } from "../../lib/checkinMath.js";
import { formatDuration } from "../../lib/checkinFields.js";
import { todayIso } from "../../lib/format.js";
import { crossWeeks } from "../../lib/crossWeek.js";
import { loadEntries, loadSettings } from "../checkin/checkinApi.js";

// Grafico del coach che incrocia, settimana per settimana, peso e calorie del piano,
// con sotto le sedute fatte e il giorno di invio del report; poi la tabella con tutti i numeri.
const W = 640, H = 230, PAD = { l: 40, r: 12, t: 22, b: 58 };
const short = iso => { const d = new Date(`${iso}T12:00:00`); return `${d.getDate()}/${d.getMonth() + 1}`; };
const dayName = iso => new Date(iso).toLocaleDateString("it-IT", { weekday: "short", day: "numeric" });
const n0 = v => (v == null ? "—" : Math.round(v).toLocaleString("it-IT", { useGrouping: "always" }));
const n1 = v => (v == null ? "—" : v.toLocaleString("it-IT", { maximumFractionDigits: 1, minimumFractionDigits: 1 }));
const range = (vals, pad = 0.15) => {
  const lo = Math.min(...vals), hi = Math.max(...vals); const span = hi - lo || Math.abs(hi) * 0.04 || 1;
  return [lo - span * pad, hi + span * pad];
};

export default function CrossChart({ athleteId, weeks = 12 }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    let active = true;
    (async () => {
      const today = todayIso();
      const from = addDays(today, -7 * weeks - 7);
      const [config, entries, workouts, weeklies, plans] = await Promise.all([
        loadSettings(athleteId).catch(() => null),
        loadEntries(athleteId, from, today).catch(() => []),
        supabase.from("workout_logs").select("performed_on, status").eq("athlete_id", athleteId).gte("performed_on", from).then(r => r.data || []),
        supabase.from("weekly_checkins").select("week_end, status, confirmed_at").eq("athlete_id", athleteId).gte("week_end", from).then(r => r.data || []),
        supabase.from("nutrition_plans").select("id, title, version, status, valid_from, activated_at, created_at, content").eq("athlete_id", athleteId).neq("status", "draft").then(r => r.data || []),
      ]);
      if (active) setData({ today, weekday: config?.weekday ?? 0, entries, workouts, weeklies, plans });
    })();
    return () => { active = false; };
  }, [athleteId, weeks]);

  const rows = useMemo(() => (data ? crossWeeks({ ...data, weeks }) : null), [data, weeks]);
  if (!rows) return <p className="muted">Caricamento…</p>;

  const wVals = rows.map(r => r.weight).filter(v => v != null);
  const kVals = rows.map(r => r.plan?.kcal).filter(v => v != null);
  const step = (W - PAD.l - PAD.r) / rows.length;
  const X = i => PAD.l + step * (i + 0.5);
  const plotB = H - PAD.b;
  const [wLo, wHi] = wVals.length ? range(wVals) : [0, 1];
  const [kLo, kHi] = kVals.length ? range(kVals, 0.4) : [0, 1];
  const YW = v => PAD.t + (1 - (v - wLo) / (wHi - wLo)) * (plotB - PAD.t);
  const YK = v => PAD.t + (1 - (v - kLo) / (kHi - kLo)) * (plotB - PAD.t);
  const wPts = rows.map((r, i) => (r.weight == null ? null : [X(i), YW(r.weight)])).filter(Boolean);
  // Calorie del piano a gradini: cambiano solo quando cambia il piano.
  const kPath = rows.map((r, i) => (r.plan ? [i, r.plan.kcal] : null)).filter(Boolean)
    .map(([i, k], j) => `${j ? "L" : "M"}${(X(i) - step / 2).toFixed(1)},${YK(k).toFixed(1)} L${(X(i) + step / 2).toFixed(1)},${YK(k).toFixed(1)}`).join(" ");
  const maxW = Math.max(1, ...rows.map(r => r.workouts));
  const barTop = plotB + 18, barH = 16;

  return (
    <div className="cross">
      <div className="cross-legend">
        <span><i className="sw weight" />Peso medio (kg)</span>
        <span><i className="sw kcal" />Kcal del piano</span>
        <span><i className="sw work" />Sedute fatte</span>
        <span><i className="sw report" />Report inviato</span>
      </div>
      <div className="table-scroll"><svg className="chart cross-chart" viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label={`Ultime ${weeks} settimane: peso medio, calorie del piano, sedute e report inviati. Valori nella tabella sotto.`}>
        {wVals.length > 0 && [wLo + (wHi - wLo) * 0.15, (wLo + wHi) / 2, wHi - (wHi - wLo) * 0.15].map(t => (
          <g key={t}><line className="grid" x1={PAD.l} x2={W - PAD.r} y1={YW(t)} y2={YW(t)} />
            <text x={PAD.l - 6} y={YW(t) + 4} textAnchor="end">{n1(t)}</text></g>
        ))}
        {rows.map((r, i) => r.plan && r.plan.kcal !== rows[i - 1]?.plan?.kcal && (
          <text key={`k${r.weekEnd}`} className="kcal-label" x={X(i) - step / 2 + 4} y={YK(r.plan.kcal) - 6}>{n0(r.plan.kcal)} kcal</text>
        ))}
        {kPath && <path className="plan-line" d={kPath} />}
        {wPts.length > 1 && <path className="line" d={wPts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} />}
        <g className="dots">{rows.map((r, i) => r.weight != null && (
          <circle key={r.weekEnd} cx={X(i)} cy={YW(r.weight)} r="3"><title>{`Settimana al ${short(r.weekEnd)}: ${n1(r.weight)} kg`}</title></circle>
        ))}</g>
        {rows.map((r, i) => (
          <g key={`b${r.weekEnd}`}>
            {r.workouts > 0 && <rect className="work-bar" x={X(i) - step * 0.22} width={step * 0.44} y={barTop + barH * (1 - r.workouts / maxW)} height={barH * (r.workouts / maxW)} rx="2"><title>{`${r.workouts} sedute`}</title></rect>}
            {r.reportAt && <circle className="report-dot" cx={X(i)} cy={plotB + 8} r="4"><title>{`Report inviato ${dayName(r.reportAt)}`}</title></circle>}
            {(i % 2 === rows.length % 2 || i === rows.length - 1) && <text x={X(i)} y={H - 6} textAnchor="middle">{short(r.weekEnd)}</text>}
          </g>
        ))}
      </svg></div>
      <div className="table-scroll">
        <table className="data-table cross-table">
          <thead>
            <tr><th>Settimana al</th><th>Report</th><th className="n">Peso</th><th className="n">Sonno</th><th className="n">Passi</th><th className="n">Sedute</th><th className="n">Kcal piano</th><th className="n">P · C · G</th></tr>
          </thead>
          <tbody>
            {[...rows].reverse().map(r => (
              <tr key={r.weekEnd}>
                <th scope="row" className="num">{short(r.weekEnd)}</th>
                <td>{r.reportAt ? dayName(r.reportAt) : <span className="muted">non inviato</span>}</td>
                <td className="n num">{n1(r.weight)}</td>
                <td className="n num">{r.sleep == null ? "—" : formatDuration(r.sleep)}</td>
                <td className="n num">{n0(r.steps)}</td>
                <td className="n num">{r.workouts}</td>
                <td className="n num">{n0(r.plan?.kcal)}</td>
                <td className="n num">{r.plan ? `${r.plan.protein} · ${r.plan.carbs} · ${r.plan.fat}` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted hint" style={{ margin: 0 }}>Calorie e macro sono quelli previsti dal piano attivo in quella settimana (media dei giorni A e B), non quanto mangiato.</p>
    </div>
  );
}
