import { NO_GROUP, areaOf } from "../lib/exerciseCatalog.js";
import "../styles/muscoli-2512.css";

// Figura del corpo con il gruppo muscolare acceso (Nave 24/12, catalogo esercizi più chiaro). Disegno nostro, metà destra
// specchiata; colori dai token, quindi segue il tema e i colori dello studio.
// zoom: ritaglio sulla metà del corpo che serve (righe dell'elenco); senza, corpo intero (scheda dell'esercizio).
const BODY = "M50 6 C55 6 58 10 58 16 C58 21 56 25 54 27 L54.5 31 C60 34 67 34 72 37.5 C76.5 41 77 47 77.5 53 L80 67 C83 76 86 86 87.5 95 C88.5 99 88 103 86 105 C83.500 106 82 102 81 98 C78 88 74 79 72 70 L69 57 C68 63 66.500 69 66 75 C65.500 82 68 89 70 97 C73 109 72 124 69 137 C70.500 146 69 160 65 176 L67 184 C67 186.500 57 186.500 56.500 184 L57.500 175 C55 161 54 150 55 139 C53 127 52 115 50 106 Z";
const FRONT = {
  "Deltoide frontale": "M65.500 37 C70 38 72.500 42 72 48 C69 48.500 66 46 64.500 42 Z",
  "Deltoide laterale": "M70 37.500 C75.500 40 77 46 77 53 C74.500 52 73.200 49 73 45 C72.800 42 71.500 39.500 70 37.500 Z",
  Pettorali: "M51 39 C56 36.500 62 37.500 64 41.500 C65.500 45 69 48.500 69 50 C66.500 56 57 58 51 54 Z",
  Bicipiti: "M71 51 C75.500 51.500 78.200 58 78.500 66 C76 68.500 73.500 67.500 72.500 63 C71.500 59 70.500 55 71 51 Z",
  Avambracci: "M73.500 69.500 C77 67.500 80 69 81.500 75 C84 82 86 89 86.500 95 L82.500 96.500 C79 87 75 78 73.500 69.500 Z",
  Addominali: "M51 57 C55 58.500 58.500 58 60.500 57.500 C62 68 61 80 58 88 C56 92.500 53 96 51 98 Z",
  "Abduttori coscia": "M66 84 C69 88 72 98 72 110 C68.500 107 65.500 99 65 91 Z",
  Quadricipiti: "M58 99 C62 96 66.500 101 69 110 C71 119 69.500 129 66.500 136 C62.500 138.500 58.500 136 57.500 131 C55.500 121 55 108 58 99 Z",
  "Adduttori coscia": "M50.800 101 C53 99 55.500 98.500 57 98.500 C54.500 107 54.500 117 55.500 127 C53 119 51.500 110 50.800 101 Z",
  Tibiali: "M59 142 C63 141 66.500 146 66 155 C65.500 163 63.500 170 62 174 L59.500 174 C57 163 56 150 59 142 Z",
};
const BACK = {
  "Upper-back": "M50.800 27 L53.500 32 C58 34.500 63 35.500 66 37 C65 42 63.500 47 65 52 C60 56 54.500 61 50.800 66 Z",
  "Deltoide posteriore": "M67 37 C73.500 38 77 44 77 52 C72.500 51.500 68 47.500 66 43 C65.800 40.500 66 38.500 67 37 Z",
  Tricipiti: "M70.500 52 C75.500 52 78.500 58.500 78.800 66.500 C76 69 73.200 67.500 72 63 C71 59.500 70 56 70.500 52 Z",
  Dorsali: "M51.500 68 C56 61.500 61 57 67.500 53.500 C68.500 61 66 71 62.500 79 C58.500 79.500 54 75 51.500 72 Z",
  "Erettori spinali": "M50.800 72 C53 75.500 56 78.500 59 80 C59 85 57.500 89 55.500 92 L50.800 93 Z",
  Glutei: "M50.800 95 C56 90 65 90 68.500 97 C70.500 104 66 111.500 58.500 112 C54.500 112 51.500 109.500 50.800 106 Z",
  Ischiocrurali: "M54.500 113.500 C60 114.500 66 112.500 70.500 108.500 C72 119 70 129 67 137 C63.500 138.500 59.500 138 57 136.500 C54.500 129 53.800 121 54.500 113.500 Z",
  Polpacci: "M57.500 141 C62 137.500 68 142 68 151 C67.800 159 65 165 62.500 168 C58.500 165 55 151 57.500 141 Z",
};
const LOWER = new Set(["Quadricipiti", "Ischiocrurali", "Glutei", "Adduttori coscia", "Abduttori coscia", "Polpacci", "Tibiali"]);
const VIEW = { up: "8 22 84 84", down: "6 88 88 88", all: "6 2 88 188" };

const Mirror = ({ d, className }) => <><path d={d} className={className} /><path d={d} className={className} transform="matrix(-1 0 0 1 100 0)" /></>;

export default function MuscleFigure({ group = "", area = "", zoom = false, size = 44, title }) {
  // Per una zona intera si accendono tutti i suoi gruppi del lato che ne mostra di più.
  const on = g => (group ? g === group : Boolean(area) && areaOf(g) === area);
  const count = set => Object.keys(set).filter(on).length;
  const back = count(BACK) > count(FRONT);
  const side = back ? BACK : FRONT;
  const lower = group ? LOWER.has(group) : area === "Gambe";
  const none = !group && (!area || area === NO_GROUP);
  return (
    <svg className={`muscle-fig${zoom ? " zoom" : ""}${none ? " none" : ""}`} viewBox={VIEW[!zoom || none ? "all" : lower ? "down" : "up"]} width={size} height={zoom ? size : size * 2.14}
      role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <Mirror d={BODY} className="mf-body" />
      {Object.entries(side).map(([g, d]) => <Mirror key={g} d={d} className={on(g) ? "mf-on" : "mf-part"} />)}
    </svg>
  );
}
