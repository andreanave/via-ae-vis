// Indirizzi dell'app sul dominio: quello della piattaforma (coaching.navelab.it) e uno per studio (visaevis.navelab.it).
// VITE_STUDIO_DOMAIN (es. "navelab.it") si imposta solo nella build del dominio. Vuoto, come su GitHub Pages: nessun
// indirizzo per studio e tutti i link restano sull'indirizzo aperto adesso.
export const STUDIO_DOMAIN = (import.meta.env?.VITE_STUDIO_DOMAIN || "").toLowerCase();

const LABEL = /^[a-z0-9][a-z0-9-]*$/;

// "visaevis.navelab.it" → "visaevis". L'indirizzo della piattaforma dà un nome che nessuno studio può avere: si vede il suo marchio.
export const studioAddress = (host, domain = STUDIO_DOMAIN) => {
  const h = (host || "").toLowerCase();
  if (!domain || !h.endsWith(`.${domain}`)) return null;
  const label = h.slice(0, -domain.length - 1);
  return LABEL.test(label) ? label : null;
};

// Indirizzo della piattaforma, senza studio: nessuno studio può prenderlo (vincolo studios_address_format).
export const isPlatformHost = (host, domain = STUDIO_DOMAIN) => studioAddress(host, domain) === "coaching";

// Inizio dei link da mandare a una persona: l'indirizzo del suo studio, se c'è, altrimenti quello aperto adesso.
// Conta perché l'app si installa dall'indirizzo del link e ogni indirizzo è un'app a sé sul telefono.
export const linkBase = (address, { domain = STUDIO_DOMAIN, here } = {}) =>
  (domain && address ? `https://${address}.${domain}/` : here);

// Dal vecchio indirizzo (VITE_MOVED_TO = "https://coaching.navelab.it/") a quello dello studio: cambia solo la prima parte.
export const movedUrl = (to, address) => {
  if (!address || !LABEL.test(address)) return to;
  const u = new URL(to);
  return `https://${address}.${u.hostname.split(".").slice(1).join(".")}/`;
};

// Come si scrive l'indirizzo: minuscolo, senza accenti, trattini al posto degli spazi.
export const toAddress = text => (text || "").toLowerCase().replace(/æ/g, "ae").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 30);

// Gli account di prova stanno su test.it, che è un dominio di altri: lì l'app non deve mai mandare e-mail.
export const isTestEmail = email => /@test\.it$/i.test((email || "").trim());

// E-mail scritta o incollata a mano: via gli spazi e la punteggiatura rimasti intorno («nome@studio.it.» preso da una frase).
export const cleanEmail = text => (text || "").trim().replace(/^[\s<("'«]+|[\s>)"'».,;:]+$/g, "").toLowerCase();
export const isEmail = email => /^[^\s@,;<>]+@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]{2,}$/i.test(email || "");
