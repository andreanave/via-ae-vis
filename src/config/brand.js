// Identità del prodotto in un solo punto: nome, logo, icone e colori.
import { STUDIO_DOMAIN, studioAddress } from "../lib/address.js";

// PhysioGraph è l'app di base (Nave 26/12): regole, colori del logo e sorgenti in docs/MARCHIO.md.
export const PLATFORM = {
  name: "PhysioGraph",
  shortName: "PhysioGraph",
  tagline: "I dati al coach, la strada all'atleta.",
  // Colori dell'interfaccia, gli stessi del logo (Nave 26/12): nero e grigio anche nei pulsanti. Il rosso resta solo nel logo,
  // perché nell'app vuol dire errore. Gli studi tengono il loro colore. tints: fasce, bolle e testi, come in studioColors.js.
  accent: { light: "#141413", dark: "#f5f5f3" },
  tints: { mid: "#65635e", deep: "#232322", soft: "#c9c7c1", pale: "#e7e6e3" },
  logoText: "PG",
  // Logo completo (login e inviti): una versione per lo sfondo chiaro e una per lo scuro.
  logo: { onLight: "brand/physiograph/logo-verticale-chiaro.svg", onDark: "brand/physiograph/logo-verticale-scuro.svg", alt: "PhysioGraph" },
  // In orizzontale, per la testata della vetrina.
  logoWide: { onLight: "brand/physiograph/logo-chiaro.svg", onDark: "brand/physiograph/logo-scuro.svg" },
  // Simbolo accanto al nome, nella barra e nel menu.
  icon: "brand/physiograph/icona.svg",
  // Scheda del browser, app installata e notifiche (`badge`: sagoma bianca per la barra di stato di Android).
  // index.html usa questi stessi file.
  icons: {
    favicon: "brand/physiograph/icona.svg", touch: "brand/physiograph/icona-180.png", any192: "brand/physiograph/icona-192.png",
    any512: "brand/physiograph/icona-512.png", maskable: "brand/physiograph/icona-maskable-512.png", badge: "brand/physiograph/notifica-96.png",
  },
  screenshotWide: "brand/physiograph/anteprima-computer.png",
  manifest: "manifest.webmanifest",
};

// Vis Æ Vis è il marchio di uno studio. Nell'app arriva dal database come per ogni studio; qui resta ciò che serve prima
// di entrare e a chi installa l'app dal suo indirizzo (visaevis.navelab.it), che tiene nome e icona di sempre.
export const STUDIO = {
  ...PLATFORM,
  address: "visaevis",
  name: "Vis Æ Vis",
  shortName: "Vis Æ Vis",
  tagline: "Il tuo percorso di allenamento e alimentazione",
  logoText: "VV",
  // Il verde di sempre: gli altri toni sono già scritti nei CSS.
  accent: { light: "#1c3d32", dark: "#a9c7b6" },
  tints: null,
  // Provvisorio, ricavato dal JPG del logo; sostituire con la versione vettoriale quando arriva.
  logo: { onLight: "brand/logo-scuro.png", onDark: "brand/logo-chiaro.png", alt: "Vis Æ Vis, Ruggero Fattore Studio" },
  icon: null,
  icons: {
    favicon: "brand/icona-192.png", touch: "brand/icona-180.png", any192: "brand/icona-192.png",
    any512: "brand/icona-512.png", maskable: "brand/icona-512.png", badge: "brand/notifica-96.png",
  },
  screenshotWide: "brand/anteprima-computer.png",
  manifest: "manifest-visaevis.webmanifest",
};

// Una sola build serve tutti gli indirizzi del dominio: decide quello aperto. Fuori dal dominio (vecchio indirizzo su
// GitHub Pages, sviluppo in locale) resta Vis Æ Vis. Le notifiche seguono la stessa regola in public/sw-notifiche.js.
export const brandFor = (host, domain = STUDIO_DOMAIN) =>
  (!domain || studioAddress(host, domain) === STUDIO.address ? STUDIO : PLATFORM);
export const BRAND = brandFor(globalThis.location?.hostname);

// Chi usa l'app senza coach né studio vede sempre PhysioGraph, da qualunque indirizzo entri.
// Stessa forma di my_brand(), così vale ovunque si mostra il marchio.
export const NEUTRAL_BRAND = {
  brand_name: PLATFORM.name, logo_light_url: PLATFORM.logo.onLight, logo_dark_url: PLATFORM.logo.onDark, icon_url: PLATFORM.icon,
};
