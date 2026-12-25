// Identità del prodotto in un solo punto: nome, logo e colori.
// Vis Æ Vis è il marchio di uno studio: sul dominio (navelab.it) lo mostra solo il suo indirizzo, dal database.
const STUDIO = {
  name: "Vis Æ Vis",
  shortName: "Vis Æ Vis",
  tagline: "Il tuo percorso di allenamento e alimentazione",
  // Accento provvisorio (verde bosco), da rivedere con il marchio definitivo.
  // Il resto dell'interfaccia usa i toni caldi di src/styles/base.css.
  accent: { light: "#1c3d32", dark: "#a9c7b6" },
  logoText: "VV",
  // Logo completo (login e inviti): una versione per lo sfondo chiaro e una per lo scuro.
  // Provvisorio, ricavato dal JPG del logo; sostituire con la versione vettoriale quando arriva.
  logo: { onLight: "brand/logo-scuro.png", onDark: "brand/logo-chiaro.png", alt: "Vis Æ Vis, Ruggero Fattore Studio" },
};

// Sul dominio, dove non c'è uno studio: il nome di chi pubblica l'app e nessun logo, finché Nave non sceglie quelli definitivi.
// Vite sostituisce la variabile nella build del dominio (deploy.yml). Su GitHub Pages, e in Node, resta com'era.
export const PLATFORM = { ...STUDIO, name: "NaveLab", shortName: "NaveLab", logoText: "NL", logo: null };

export const BRAND = import.meta.env?.VITE_STUDIO_DOMAIN ? PLATFORM : STUDIO;

// Chi usa l'app senza coach né studio non vede il marchio di uno studio: nome neutro e provvisorio, in attesa di
// quello che sceglierà Nave per l'app. Stessa forma di my_brand(), così vale ovunque si mostra il marchio.
export const NEUTRAL_BRAND = { brand_name: "Il mio percorso" };
