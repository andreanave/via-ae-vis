// Identità del prodotto in un solo punto: nome, logo e colori.
// Per il marchio definitivo (es. "Via ae Vis") basta cambiare questi valori e public/icon.svg.
export const BRAND = {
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

// Chi usa l'app senza coach né studio non vede il marchio di uno studio: nome neutro e provvisorio, in attesa di
// quello che sceglierà Nave per l'app. Stessa forma di my_brand(), così vale ovunque si mostra il marchio.
export const NEUTRAL_BRAND = { brand_name: "Il mio percorso" };
