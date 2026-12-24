import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Snowflake } from "lucide-react";
import { setWinter, takeSnowfall, useWinter, winterSeason } from "../lib/winter.js";

// Neve e abeti dentro la fascia in cima alle schermate. Va messo come ultimo figlio di .hf-band.
export function BandSnow() {
  if (!useWinter()) return null;
  return <span className="xm-band" aria-hidden="true"><i className="xm-far" /><i className="xm-near" /><i className="xm-trees" /></span>;
}

// Fiocchi sparsi in modo regolare ma non ripetitivo, sempre uguali: niente numeri a caso a ogni disegno.
const FLAKES = Array.from({ length: 34 }, (_, i) => ({
  left: `${(i * 61.8) % 100}%`,
  "--size": `${8 + ((i * 7) % 5) * 3}px`,
  "--drift": `${((i * 37) % 90) - 45}px`,
  animationDuration: `${6 + ((i * 5) % 7) * 0.6}s`,
  animationDelay: `${((i * i * 7) % 34) * 0.14}s`,
}));

// Nevicata leggera a tutto schermo alla prima apertura del giorno: dura pochi secondi e non blocca i tocchi.
// ready: non parte in palestra né durante un check-in.
export function Snowfall({ ready }) {
  const on = useWinter();
  const [falling, setFalling] = useState(false);
  useEffect(() => {
    if (!on) { setFalling(false); return; }
    if (!ready || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    if (takeSnowfall()) setFalling(true);
  }, [on, ready]);
  useEffect(() => {
    if (!falling) return undefined;
    const t = setTimeout(() => setFalling(false), 15000);
    return () => clearTimeout(t);
  }, [falling]);
  if (!falling || !ready) return null;
  return createPortal(<div className="xm-snowfall" aria-hidden="true">{FLAKES.map((style, i) => <i key={i} style={style} />)}</div>, document.body);
}

// Interruttore nelle impostazioni: c'è solo nel periodo delle feste.
export function WinterSwitch() {
  const on = useWinter();
  if (!winterSeason()) return null;
  return (
    <li>
      <label className="xm-switch">
        <Snowflake strokeWidth={1.6} aria-hidden="true" />
        <span>Tema natalizio<small>Neve e decorazioni, fino al 7 gennaio</small></span>
        <input type="checkbox" role="switch" className="ios-switch" checked={on} onChange={e => setWinter(e.target.checked)} />
      </label>
    </li>
  );
}
