import BrandMark from "../BrandMark.jsx";
import { DEFAULT_STUDIO_COLOR } from "../../config/studioColors.js";
import { accentFor, brandTints, onAccentFor } from "../theme.js";

// Tinte scritte nei CSS per il colore della piattaforma (con gli altri colori le dà brandTints).
const BASE = { "--brand-deep": "#1f4033", "--brand-mid": "#3d7560", "--brand-soft": "#a9c7b6", "--brand-pale": "#d8f0e1" };

// Un pezzo di app dell'atleta nei due temi, con il nome, l'icona e il colore che si stanno scegliendo.
export default function StudioPreview({ studio, name, accent }) {
  return (
    <div className="sc-previews" role="img" aria-label="Come appare l'app nel tema chiaro e nel tema scuro">
      {["light", "dark"].map(theme => {
        const color = accentFor(theme, accent || DEFAULT_STUDIO_COLOR);
        const style = { ...BASE, ...brandTints(accent), "--sc-accent": color, "--sc-on": onAccentFor(color) };
        return (
          <div key={theme} className={`sc-preview ${theme}`} style={style} aria-hidden="true">
            <div className="sc-band">
              <BrandMark brand={{ ...studio, brand_name: name }} />
              <strong>Buongiorno!</strong>
              <span className="sc-pill">Inizia l'allenamento</span>
            </div>
            <div className="sc-body">
              <div className="sc-card"><b>Pranzo</b><span className="sc-link">Cambia</span></div>
              <span className="sc-bubble">Tutto fatto, coach</span>
              <span className="sc-btn">Salva</span>
            </div>
            <small>{theme === "dark" ? "Tema scuro" : "Tema chiaro"}</small>
          </div>
        );
      })}
    </div>
  );
}
