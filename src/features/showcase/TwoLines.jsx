import { useEffect, useRef, useState } from "react";

// Le due linee del marchio lungo il racconto: nera il professionista, grigia l'atleta. A ogni passaggio si avvicina al testo
// la linea di chi lo fa, e nell'ultimo si incontrano nel punto rosso. Si disegnano mentre si scorre.
const smooth = pts => pts.slice(1).reduce((d, [x, y], i) => {
  const [px, py] = pts[i];
  const m = (py + y) / 2;
  return `${d} C${px} ${m} ${x} ${m} ${x} ${y}`;
}, `M${pts[0][0]} ${pts[0][1]}`);

// Posizioni delle due linee nella corsia larga `w`, dato il centro di ogni passaggio. `side`: da che parte sta il testo.
export function linePoints(steps, ys, w, sides) {
  const mid = w / 2;
  const far = mid * 0.72;
  const lines = { coach: [[mid - far / 2, 6]], atleta: [[mid + far / 2, 6]] };
  steps.forEach((who, i) => {
    for (const line of ["coach", "atleta"]) {
      const x = who === "insieme" ? mid : who === line ? mid + sides[i] * far : mid - sides[i] * far * 0.35;
      lines[line].push([x, ys[i]]);
    }
  });
  return lines;
}

export default function TwoLines({ steps }) {
  const ref = useRef(null);
  const [box, setBox] = useState(null);
  const [seen, setSeen] = useState(0); // fin dove è arrivato lo scorrimento, in pixel dentro il racconto

  useEffect(() => {
    const svg = ref.current;
    const host = svg.parentElement;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const measure = () => {
      const top = host.getBoundingClientRect().top;
      const lane = svg.getBoundingClientRect();
      const nodes = [...host.querySelectorAll("[data-node]")].map(e => e.getBoundingClientRect());
      const narrow = lane.left - host.getBoundingClientRect().left < 40;
      setBox({ w: lane.width, h: host.offsetHeight,
        ys: nodes.map(r => (narrow ? r.top + 14 : r.top + r.height / 2) - top),
        sides: nodes.map(r => (narrow || r.left >= lane.left ? 1 : -1)) });
    };
    const scroll = () => setSeen(s => Math.max(s, still ? Infinity : window.innerHeight * 0.72 - host.getBoundingClientRect().top));
    measure(); scroll();
    const watch = new ResizeObserver(measure);
    watch.observe(host);
    window.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("resize", scroll);
    return () => { watch.disconnect(); window.removeEventListener("scroll", scroll); window.removeEventListener("resize", scroll); };
  }, []);

  const pts = box && linePoints(steps, box.ys, box.w, box.sides);
  const last = box && box.ys.at(-1);
  return (
    <svg ref={ref} className="vt-lines" aria-hidden="true">
      {pts && (
        <>
          {/* Il ritaglio scende con lo scorrimento: le linee si scoprono dall'alto. */}
          <clipPath id="vt-seen"><rect x="-20" y="-10" width={box.w + 40} height={Math.max(0, Math.min(seen, box.h)) + 10} /></clipPath>
          <g clipPath="url(#vt-seen)" fill="none">
            <path className="vt-atleta" d={smooth(pts.atleta)} />
            <path className="vt-coach" d={smooth(pts.coach)} />
            {steps.slice(0, -1).map((who, i) => <circle key={i} className={`vt-${who}`} cx={pts[who][i + 1][0]} cy={box.ys[i]} r="7" />)}
          </g>
          <circle className={`vt-punto${seen >= last ? " on" : ""}`} cx={box.w / 2} cy={last} r="13" />
        </>
      )}
    </svg>
  );
}
