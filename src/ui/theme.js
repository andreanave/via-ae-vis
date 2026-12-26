import { BRAND } from "../config/brand.js";
import { DEFAULT_STUDIO_COLOR, studioColor } from "../config/studioColors.js";

const KEY = "app.theme"; // "light" | "dark" | "system"

export const loadThemePreference = () => {
  try { return localStorage.getItem(KEY) || "system"; } catch { return "system"; }
};

// Il tema è una scelta personale: chiaro, scuro o automatico (segue il telefono).
// Vale ovunque, anche nella seduta in palestra.
const darkQuery = typeof window !== "undefined" ? window.matchMedia?.("(prefers-color-scheme: dark)") : null;
export const resolveTheme = (pref, systemDark = !!darkQuery?.matches) =>
  pref === "dark" || pref === "light" ? pref : systemDark ? "dark" : "light";
const resolve = pref => resolveTheme(pref);

// Colore dello studio. Di solito viene da src/config/studioColors.js, che ha già i toni per i due temi. Un colore
// di prima dell'elenco continua a funzionare: i toni si calcolano qui sotto. null = colore della piattaforma.
let studioAccent = null;
const HEX = /^#?([0-9a-f]{6})$/i;
const mix = (hex, toward, amount) => {
  const a = parseInt(hex, 16), b = parseInt(toward, 16);
  const ch = (x, y) => Math.round(x + (y - x) * amount);
  const r = ch(a >> 16, b >> 16), g = ch((a >> 8) & 255, (b >> 8) & 255), bl = ch(a & 255, b & 255);
  return `#${((r << 16) | (g << 8) | bl).toString(16).padStart(6, "0")}`;
};
const luminance = hex => {
  const n = parseInt(hex.slice(1), 16);
  const lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
};
// Testo sul colore dello studio: tra inchiostro e carta, quello con il contrasto più alto (revisione 5/12 sera:
// la soglia fissa sulla luminanza lasciava alcune tinte medie sotto 4,5:1).
export const contrastRatio = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export const onAccentFor = accent => (contrastRatio(accent, "#141413") >= contrastRatio(accent, "#f8f7f4") ? "#141413" : "#f8f7f4");
export const accentFor = (theme, studioAccent) => {
  const listed = studioColor(studioAccent);
  if (listed) return listed[theme];
  const m = studioAccent && HEX.exec(studioAccent);
  if (!m) return BRAND.accent[theme];
  return theme === "dark" ? mix(m[1], "f1efea", 0.6) : until(m[1], "141413", "#f8f7f4", 4.5);
};
// Sposta un colore verso un altro finché si legge sullo sfondo dato (un giallo chiaro come testo sulla carta non si legge).
const until = (hex, toward, on, ratio) => {
  for (let a = 0; a < 1; a += 0.05) { const c = mix(hex, toward, a); if (contrastRatio(c, on) >= ratio) return c; }
  return `#${toward}`;
};
// Il colore dello studio com'è davvero nel tema chiaro (scurito solo se non si leggerebbe).
export const readableAccent = hex => { const m = HEX.exec(hex || ""); return m ? until(m[1], "141413", "#f8f7f4", 4.5) : null; };

// Tinte del marchio usate nei fogli di stile (fasce scure, bolle della chat, testi verdi del tema scuro).
// Con il verde bosco non si impostano: valgono i valori scritti nei CSS. Senza colore di studio valgono quelli del marchio.
export function brandTints(accent) {
  const m = HEX.exec(accent || "");
  if (!m) return BRAND.tints ? { "--brand-deep": BRAND.tints.deep, "--brand-mid": BRAND.tints.mid, "--brand-soft": BRAND.tints.soft, "--brand-pale": BRAND.tints.pale } : {};
  if (`#${m[1].toLowerCase()}` === DEFAULT_STUDIO_COLOR) return {};
  const listed = studioColor(accent);
  if (listed) return { "--brand-deep": listed.deep, "--brand-mid": listed.mid, "--brand-soft": listed.dark, "--brand-pale": mix(m[1], "ffffff", 0.84) };
  return {
    "--brand-deep": until(m[1], "141413", "#eef1ec", 8),
    "--brand-mid": until(m[1], "141413", "#ffffff", 5),
    "--brand-soft": until(m[1], "f8f7f4", "#1c1c1b", 9),
    "--brand-pale": mix(m[1], "ffffff", 0.84),
  };
}
const TINTS = ["--brand-deep", "--brand-mid", "--brand-soft", "--brand-pale"];

export const applyTheme = pref => {
  const theme = resolve(pref);
  const root = document.documentElement;
  root.dataset.theme = theme;
  const accent = accentFor(theme, studioAccent);
  root.style.setProperty("--accent", accent);
  root.style.setProperty("--on-accent", onAccentFor(accent));
  const tints = brandTints(studioAccent);
  for (const k of TINTS) if (tints[k]) root.style.setProperty(k, tints[k]); else root.style.removeProperty(k);
  try { localStorage.setItem(KEY, pref); } catch { /* storage non disponibile */ }
  return theme;
};

export const THEME_OPTIONS = [
  { value: "system", label: "Automatico" },
  { value: "light", label: "Chiaro" },
  { value: "dark", label: "Scuro" },
];

// In automatico l'app cambia insieme al telefono, anche mentre è aperta.
darkQuery?.addEventListener?.("change", () => {
  if (loadThemePreference() === "system") applyTheme("system");
});

export const setStudioAccent = hex => {
  studioAccent = hex || null;
  applyTheme(loadThemePreference());
};


