// Colori fra cui ogni studio sceglie il proprio (Nave 23/12: niente colore libero, solo tinte che stanno bene
// con i contrasti). `light` è il colore salvato in studios.accent; gli altri toni sono le versioni già provate per
// il tema scuro e per fasce, bolle e testi. tests/studioColors.test.js controlla che ogni coppia si legga e che nessuna
// tinta si confonda con il rosso degli errori o il rame degli avvisi: per questo mancano rosso e arancio.
// Per aggiungerne una servono una riga qui e una migrazione che aggiorna public.studio_accent_ok.
export const STUDIO_COLORS = [
  { name: "Bosco", light: "#1c3d32", dark: "#9ca8a0" }, // quello di Vis Æ Vis, com'è sempre stato; gli altri toni sono scritti nei CSS
  { name: "Petrolio", light: "#115e59", dark: "#95cac4", mid: "#307671", deep: "#024a46" },
  { name: "Oliva", light: "#4a5a2a", dark: "#b7c69f", mid: "#5f7040", deep: "#39471d" },
  { name: "Notte", light: "#1f3a5f", dark: "#aac2e4", mid: "#4f6d95", deep: "#223a5b" },
  { name: "Mare", light: "#2b5c86", dark: "#a4c4e3", mid: "#3e6f9b", deep: "#194469" },
  { name: "Viola", light: "#5b3a8c", dark: "#c6bae1", mid: "#7a5aaf", deep: "#4f327a" },
  { name: "Prugna", light: "#6b2d5c", dark: "#dbb6d0", mid: "#975586", deep: "#642d57" },
  { name: "Vino", light: "#7d2a4a", dark: "#e0b6c3", mid: "#a84e6d", deep: "#702742" },
  { name: "Cacao", light: "#5a4334", dark: "#d4bbab", mid: "#7e6555", deep: "#523d30" },
  { name: "Grafite", light: "#33333a", dark: "#bfbfc7", mid: "#6a6a72", deep: "#333339" },
];

export const DEFAULT_STUDIO_COLOR = STUDIO_COLORS[0].light;

// Voce dell'elenco per un colore salvato (maiuscolo o minuscolo); undefined se è vuoto o di prima dell'elenco.
export const studioColor = hex => STUDIO_COLORS.find(c => c.light === (hex || "").toLowerCase());
