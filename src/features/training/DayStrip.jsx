import { Check } from "lucide-react";

// "Giorno A · Spinta" → "A": nella striscia dei giorni c'è posto solo per la lettera.
// "Upper 1" → "U1": i nomi lunghi con un numero diventano iniziale + numero, così Upper 1 e Upper 2 restano distinti.
export const shortName = n => {
  const t = (n || "Seduta").replace(/^(giorno|seduta|allenamento)\s+/i, "").split(/\s*[·\-–:]\s*/)[0];
  if (t.length <= 5) return t;
  const m = t.match(/^(\p{L})\p{L}*\s*(\d+)$/u);
  if (m) return `${m[1].toUpperCase()}${m[2]}`;
  // "Upper A" → "UA", "Full Body" → "FB": niente puntini nella casella del giorno (Nave 10/12).
  const words = t.split(/\s+/).filter(Boolean);
  return words.length > 1 ? words.map(w => (/^\d+$/.test(w) ? w : w[0].toUpperCase())).join("").slice(0, 4) : t.slice(0, 4);
};

const what = d => (d.kind === "training" || d.kind === "done" ? shortName(d.session?.name) : d.kind === "skipped" ? "Salt." : "Off");
const fullWhat = d => (d.kind === "training" ? d.session?.name : d.kind === "done" ? `${d.session?.name || "Seduta"} fatta` : d.kind === "skipped" ? "saltata" : "riposo");

// Striscia dei 7 giorni (Nave 11/12: "qui non posso più premere per spostare l'allenamento"): con onPick ogni
// giorno è un tasto che apre cosa si può fare; senza, è solo da guardare (anteprima nel pannello).
// mark: giorni evidenziati nell'anteprima (quelli che cambiano).
export default function DayStrip({ days, today, onPick, selected = null, mark = [], label = "Prossimi giorni", disabled = () => false }) {
  return (
    <ol className={`rc-days${onPick ? " is-picker" : ""}`} aria-label={label}>
      {days.map(d => {
        const wd = new Date(`${d.day}T12:00:00`);
        const dow = d.day === today ? "Oggi" : wd.toLocaleDateString("it-IT", { weekday: "short" }).replace(".", "");
        const cls = `rc-day is-${d.kind}${d.day === today ? " today" : ""}${d.day === selected ? " picked" : ""}${mark.includes(d.day) ? " changed" : ""}`;
        const body = (<>
          <span className="rc-day-dow">{dow}</span>
          <span className="rc-day-n num">{wd.getDate()}</span>
          <span className="rc-day-what">{d.kind === "done" && <Check size={11} strokeWidth={3} aria-hidden="true" className="rc-ok" />}{what(d)}</span>
        </>);
        if (!onPick) return <li key={d.day} className={cls}>{body}</li>;
        const name = wd.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
        return (
          <li key={d.day} className={cls}>
            <button type="button" className="rc-day-btn" disabled={disabled(d)} aria-pressed={selected ? d.day === selected : undefined}
              aria-label={`${name}: ${fullWhat(d)}`} onClick={() => onPick(d)}>{body}</button>
          </li>
        );
      })}
    </ol>
  );
}
