import { useRef, useState } from "react";
import useChartWidth from "./useChartWidth.js";
// Grafici leggeri in SVG, senza librerie: linea con punti e barre. Colori dai token del tema.
const H = 160, PAD = { l: 36, r: 8, t: 10, b: 22 };
const shortDay = iso => { const d = new Date(`${iso}T12:00:00`); return `${d.getDate()}/${d.getMonth() + 1}`; };
const fmt = (n, d) => n.toLocaleString("it-IT", { maximumFractionDigits: d, minimumFractionDigits: 0, useGrouping: "always" });

const scale = (values, padding = 0.1) => {
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || Math.abs(max) * 0.05 || 1;
  return [min - span * padding, max + span * padding];
};

// Curva morbida tra i punti (Catmull-Rom convertita in Bézier, tensione bassa per non inventare picchi).
const smooth = pts => pts.map(([x, y], i) => {
  if (i === 0) return `M${x.toFixed(1)},${y.toFixed(1)}`;
  const [x0, y0] = pts[i - 2] || pts[i - 1], [x1, y1] = pts[i - 1], [x3, y3] = pts[i + 1] || [x, y];
  const t = 0.18;
  const clamp = v => Math.min(Math.max(v, Math.min(y1, y)), Math.max(y1, y)); // niente picchi oltre i punti veri
  const c1 = [x1 + (x - x0) * t, clamp(y1 + (y - y0) * t)], c2 = [x - (x3 - x1) * t, clamp(y - (y3 - y1) * t)];
  return `C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}`;
}).join(" ");

/** Linea delle medie settimanali (points: [{x: iso, value}]) con eventuali valori giornalieri in grigio (raw). */
export function LineChart({ points, raw = [], decimals = 1, unit = "", label }) {
  const [ref, W] = useChartWidth();
  const valid = points.filter(p => p.value !== null);
  if (valid.length === 0) return <p className="muted" style={{ margin: 0 }}>Ancora nessun dato.</p>;
  const all = [...valid.map(p => p.value), ...raw.map(p => p.value)];
  const [lo, hi] = scale(all);
  const xs = points.map(p => p.x);
  const x0 = new Date(`${xs[0]}T12:00:00`).getTime() - 6 * 864e5, x1 = new Date(`${xs.at(-1)}T12:00:00`).getTime();
  const X = iso => PAD.l + ((new Date(`${iso}T12:00:00`).getTime() - x0) / (x1 - x0 || 1)) * (W - PAD.l - PAD.r);
  const Y = v => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const ticks = [lo + (hi - lo) * 0.1, (lo + hi) / 2, hi - (hi - lo) * 0.1];
  const pts = valid.map(p => [X(p.x), Y(p.value)]);
  const path = smooth(pts);
  const area = `${path} L${pts.at(-1)[0].toFixed(1)},${H - PAD.b} L${pts[0][0].toFixed(1)},${H - PAD.b} Z`;
  const last = valid.at(-1);
  return (
    <svg ref={ref} className="chart" viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={`${label}: ultima media ${fmt(last.value, decimals)}${unit ? ` ${unit}` : ""}`}>
      {ticks.map(t => (
        <g key={t}><line className="grid" x1={PAD.l} x2={W - PAD.r} y1={Y(t)} y2={Y(t)} />
          <text x={PAD.l - 6} y={Y(t) + 4} textAnchor="end">{fmt(t, decimals)}</text></g>
      ))}
      {raw.filter(p => new Date(`${p.x}T12:00:00`).getTime() >= x0).map(p => <circle key={`r${p.x}`} className="raw" cx={X(p.x)} cy={Y(p.value)} r="2" />)}
      {valid.length > 1 && <path className="area" d={area} />}
      <path className="line" d={path} />
      <g className="dots">{valid.map(p => <circle key={p.x} className={p === last ? "last" : undefined} cx={X(p.x)} cy={Y(p.value)} r={p === last ? 5 : 2.5}><title>{`Settimana al ${shortDay(p.x)}: ${fmt(p.value, decimals)}${unit ? ` ${unit}` : ""}${p.count ? ` (${p.count} rilevazioni)` : ""}`}</title></circle>)}</g>
      {[points[0], points[Math.floor(points.length / 2)], points.at(-1)].map(p => (
        <text key={`x${p.x}`} x={X(p.x)} y={H - 4} textAnchor="middle">{shortDay(p.x)}</text>
      ))}
    </svg>
  );
}

/** Barre per settimana (sedute fatte). */
export function BarChart({ bars, label }) {
  const [ref, W] = useChartWidth();
  const max = Math.max(1, ...bars.map(b => b.value));
  const bw = (W - PAD.l - PAD.r) / bars.length;
  const Y = v => PAD.t + (1 - v / max) * (H - PAD.t - PAD.b);
  return (
    <svg ref={ref} className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}: ${bars.map(b => b.value).join(", ")}`}>
      {[0, max].map(t => (
        <g key={t}><line className="grid" x1={PAD.l} x2={W - PAD.r} y1={Y(t)} y2={Y(t)} />
          <text x={PAD.l - 6} y={Y(t) + 4} textAnchor="end">{t}</text></g>
      ))}
      {bars.map((b, i) => (
        <g key={b.x}>
          <rect className="bar" x={PAD.l + i * bw + bw * 0.2} width={bw * 0.6} y={Y(b.value)} height={Math.max(0, Y(0) - Y(b.value))} rx="3">
            <title>{`Settimana al ${shortDay(b.x)}: ${b.value}${b.note ? ` · ${b.note}` : ""}`}</title>
          </rect>
          {(i === 0 || i === bars.length - 1 || i === Math.floor(bars.length / 2)) &&
            <text x={PAD.l + i * bw + bw / 2} y={H - 4} textAnchor="middle">{shortDay(b.x)}</text>}
        </g>
      ))}
    </svg>
  );
}

/** Mini linea per una riga di tabella (carichi). */
export function Sparkline({ points, label }) {
  const w = 120, h = 32;
  const vals = points.map(p => p.value);
  const [lo, hi] = scale(vals, 0.15);
  const d = points.map((p, i) => `${i ? "L" : "M"}${(i / (points.length - 1 || 1)) * (w - 4) + 2},${(1 - (p.value - lo) / (hi - lo)) * (h - 4) + 2}`).join(" ");
  return <svg className="chart" viewBox={`0 0 ${w} ${h}`} style={{ width: w }} role="img" aria-label={label}><path className="line" d={d} /></svg>;
}

/**
 * Grafico dell'Andamento (10/12): linea o barre, con il valore preciso del punto toccato.
 * points: [{ x: iso, value|null, ... }]; describe(p) = testo del punto scelto (data, conteggi).
 * Tocca o trascina sul grafico (o usa le frecce) per leggere ogni punto; la linea tratteggiata è la media.
 */
export function TrendChart({ points, kind = "line", decimals = 1, unit = "", label, describe, mean = null, floor = null, format = null }) {
  const valid = points.map((p, i) => ({ ...p, i })).filter(p => p.value !== null);
  const [sel, setSel] = useState(null);
  const svgRef = useRef(null);
  const [boxRef, W] = useChartWidth();
  if (valid.length === 0) return <p className="muted" style={{ margin: 0 }}>Nessun dato in questo periodo.</p>;
  const TH = 180, PB = 24;
  const vals = valid.map(p => p.value);
  let [lo, hi] = kind === "bar" ? [0, Math.max(1, ...vals)] : scale(mean === null ? vals : [...vals, mean], 0.12);
  if (floor) { lo = Math.min(lo, floor[0]); hi = Math.max(hi, floor[1]); }
  const n = points.length;
  const plotW = W - PAD.l - PAD.r;
  const bw = plotW / n;
  const X = i => (kind === "bar" ? PAD.l + bw * i + bw / 2 : PAD.l + (n === 1 ? plotW / 2 : (plotW * i) / (n - 1)));
  const Y = v => PAD.t + (1 - (v - lo) / (hi - lo || 1)) * (TH - PAD.t - PB);
  const ticks = kind === "bar" ? [0, Math.round(hi / 2), hi].filter((t, i, a) => a.indexOf(t) === i) : [lo + (hi - lo) * 0.1, (lo + hi) / 2, hi - (hi - lo) * 0.1];
  const picked = valid.find(p => p.i === sel) || valid.at(-1);
  const path = valid.map((p, k) => `${k ? "L" : "M"}${X(p.i).toFixed(1)},${Y(p.value).toFixed(1)}`).join(" ");
  const pickAt = clientX => {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r) return;
    const vx = ((clientX - r.left) / r.width) * W;
    const best = valid.reduce((a, b) => (Math.abs(X(b.i) - vx) < Math.abs(X(a.i) - vx) ? b : a));
    setSel(best.i);
  };
  const onKey = e => {
    const k = valid.indexOf(picked);
    if (e.key === "ArrowLeft" && k > 0) { setSel(valid[k - 1].i); e.preventDefault(); }
    if (e.key === "ArrowRight" && k < valid.length - 1) { setSel(valid[k + 1].i); e.preventDefault(); }
  };
  const every = Math.max(1, Math.ceil(n / (W < 420 ? 5 : 6)));
  const labels = points.map((p, i) => i).filter(i => (n - 1 - i) % every === 0);
  const text = format ? format(picked.value) : `${fmt(picked.value, decimals)}${unit ? ` ${unit}` : ""}`;
  return (
    <div className="trend" ref={boxRef}>
      <p className="trend-read" aria-live="polite"><strong className="num">{text}</strong>{describe && <span className="muted"> · {describe(picked)}</span>}</p>
      <svg ref={svgRef} className="chart trend-chart" viewBox={`0 0 ${W} ${TH}`} role="img" tabIndex={0}
        aria-label={`${label}. Valore scelto: ${text}${describe ? `, ${describe(picked)}` : ""}. Frecce per spostarsi.`}
        onPointerDown={e => pickAt(e.clientX)} onPointerMove={e => { if (e.buttons || e.pointerType === "mouse") pickAt(e.clientX); }} onKeyDown={onKey}>
        {ticks.map(t => (
          <g key={t}><line className="grid" x1={PAD.l} x2={W - PAD.r} y1={Y(t)} y2={Y(t)} />
            <text x={PAD.l - 6} y={Y(t) + 4} textAnchor="end">{fmt(t, kind === "bar" ? 0 : decimals)}</text></g>
        ))}
        {mean !== null && kind === "line" && <line className="mean" x1={PAD.l} x2={W - PAD.r} y1={Y(mean)} y2={Y(mean)} />}
        <line className="cursor" x1={X(picked.i)} x2={X(picked.i)} y1={PAD.t} y2={TH - PB} />
        {kind === "bar"
          ? valid.map(p => <rect key={p.x} className={`bar${p === picked ? " on" : ""}`} x={X(p.i) - Math.min(bw * 0.32, 14)} width={Math.min(bw * 0.64, 28)} y={Y(p.value)} height={Math.max(0, Y(0) - Y(p.value))} rx="3" />)
          : <>
            {valid.length > 1 && <path className="line" d={path} />}
            <g className="dots">{valid.map(p => <circle key={p.x} cx={X(p.i)} cy={Y(p.value)} r={n > 60 ? 1.8 : 3} />)}</g>
            <circle className="picked" cx={X(picked.i)} cy={Y(picked.value)} r="6" />
          </>}
        {labels.map(i => <text key={`x${i}`} x={X(i)} y={TH - 6} textAnchor="middle">{shortDay(points[i].x)}</text>)}
      </svg>
    </div>
  );
}
