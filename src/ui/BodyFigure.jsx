// Figura stilizzata del corpo con la zona allenata in evidenza (chip delle zone nel catalogo esercizi, Nave 10/12).
// Disegnata qui con forme semplici: niente immagini esterne. zone: nome della zona di src/lib/exerciseCatalog.js.
const PARTS = {
  torso: <rect x="12" y="15" width="16" height="21" rx="4" />,
  chest: <rect x="12.5" y="15.5" width="15" height="8" rx="3.5" />,
  delts: <><circle cx="10" cy="17.5" r="3.4" /><circle cx="30" cy="17.5" r="3.4" /></>,
  abs: <rect x="14.5" y="24.5" width="11" height="10.5" rx="3" />,
  arms: <><rect x="5.2" y="20" width="4" height="11.5" rx="2" /><rect x="30.8" y="20" width="4" height="11.5" rx="2" /></>,
  forearms: <><rect x="4.2" y="32.5" width="3.8" height="10.5" rx="1.9" /><rect x="32" y="32.5" width="3.8" height="10.5" rx="1.9" /></>,
  hips: <rect x="13" y="35.5" width="14" height="5.5" rx="2.5" />,
  thighs: <><rect x="13.2" y="40" width="6.3" height="13" rx="3" /><rect x="20.5" y="40" width="6.3" height="13" rx="3" /></>,
  calves: <><rect x="13.8" y="54" width="5.2" height="9.5" rx="2.5" /><rect x="21" y="54" width="5.2" height="9.5" rx="2.5" /></>,
};
const ZONES = {
  Gambe: ["hips", "thighs", "calves"],
  Petto: ["chest"],
  Spalle: ["delts"],
  Schiena: ["torso", "delts"],
  Braccia: ["arms", "forearms"],
  Core: ["abs"],
};

export default function BodyFigure({ zone, size = 34 }) {
  const on = new Set(ZONES[zone] || []);
  const order = ["torso", "chest", "abs", "delts", "arms", "forearms", "hips", "thighs", "calves"];
  return (
    <svg className="body-fig" viewBox="0 0 40 66" width={size * 0.62} height={size} aria-hidden="true">
      <circle cx="20" cy="7.5" r="5" className="bf-base" />
      <rect x="18" y="12" width="4" height="3.5" rx="1" className="bf-base" />
      {order.map(k => <g key={k} className={on.has(k) ? "bf-on" : "bf-base"}>{PARTS[k]}</g>)}
    </svg>
  );
}
