import { useId } from "react";
import { Check } from "lucide-react";
import { DEFAULT_STUDIO_COLOR, STUDIO_COLORS, studioColor } from "../../config/studioColors.js";

// Scelta del colore di uno studio, uguale in «Il mio metodo» e nella Gestione: solo tinte dell'elenco.
// Ogni campione mostra il tono del tema chiaro e, sotto, quello del tema scuro.
export default function ColorChoice({ value, onChange, disabled }) {
  const name = useId();
  const current = value ? studioColor(value)?.light : DEFAULT_STUDIO_COLOR;
  return (
    <>
      <div className="sc-colors" role="radiogroup" aria-label="Colore dello studio">
        {STUDIO_COLORS.map(c => (
          <label key={c.light} className="sc-color">
            <input type="radio" name={name} value={c.light} checked={current === c.light} disabled={disabled} onChange={() => onChange(c.light)} />
            <span className="sc-swatch" style={{ background: `linear-gradient(${c.light} 68%, ${c.dark} 68%)` }}>{current === c.light && <Check size={20} strokeWidth={2.25} aria-hidden="true" />}</span>
            <span className="sc-name">{c.name}</span>
          </label>
        ))}
      </div>
      {!current && (
        <p className="sc-old"><span className="sc-dot" style={{ background: value }} aria-hidden="true" />Il colore di adesso non è fra questi: resta finché non ne scegli un altro.</p>
      )}
    </>
  );
}
