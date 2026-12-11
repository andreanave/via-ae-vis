import { useState } from "react";
import { Moon, Sun, SunMoon } from "lucide-react";
import { applyTheme, loadThemePreference, THEME_OPTIONS } from "./theme.js";

const ICON = { system: SunMoon, light: Sun, dark: Moon };

// Scelta dell'aspetto: Automatico (come il telefono), Chiaro o Scuro. Vale per tutta l'app.
export default function ThemePicker({ className = "" }) {
  const [theme, setTheme] = useState(loadThemePreference());
  const choose = value => { applyTheme(value); setTheme(value); };
  const Icon = ICON[theme] || SunMoon;
  return (
    <div className={`theme-picker ${className}`.trim()}>
      <div className="theme-picker-head">
        <Icon strokeWidth={1.5} aria-hidden="true" />
        <span id="theme-picker-label">Aspetto<small>{theme === "system" ? "Segue il tema del telefono" : "Scelto da te, anche in palestra"}</small></span>
      </div>
      <div className="seg theme-seg" role="radiogroup" aria-labelledby="theme-picker-label">
        {THEME_OPTIONS.map(o => (
          <button key={o.value} type="button" role="radio" className="seg-btn" aria-checked={theme === o.value}
            aria-selected={theme === o.value} onClick={() => choose(o.value)}>{className.includes("side") && o.value === "system" ? <><span aria-hidden="true">Auto</span><span className="sr-only">{o.label}</span></> : o.label}</button>
        ))}
      </div>
    </div>
  );
}
