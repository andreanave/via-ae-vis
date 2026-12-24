// Che tastiera e che suggerimenti dare a ogni campo (Nave 23/12: «c'è qualche campo che dà dei suggerimenti di testo
// errati», «sfruttare le funzioni di inserimento del cellulare»). Vale per tutta l'app, anche per i campi nuovi:
// gli attributi si aggiungono quando il campo compare, e solo se la schermata non li ha già scelti.
//   ricerca       niente maiuscola automatica né correttore (cambiava «skyr» o il nome di un esercizio), tasto Cerca
//   e-mail, link  tastiera adatta, niente maiuscole né correttore
//   numeri        tastierino, niente suggerimenti
//   testo libero  maiuscola a inizio frase e correttore in italiano, ma mai i contatti o le password del telefono

const SKIP = /^(checkbox|radio|range|button|submit|reset|file|color|image|hidden)$/;
const PICKER = /^(date|time|datetime-local|month|week)$/;

export function hintsFor({ tag = "input", type = "text", inputMode = "", placeholder = "", autoComplete = "" }) {
  const t = (type || "text").toLowerCase();
  if (SKIP.test(t)) return {};
  if (tag === "textarea") return { autocomplete: "off", autocapitalize: "sentences", spellcheck: "true" };
  if (PICKER.test(t)) return { autocomplete: "off" };
  const plain = { autocapitalize: "none", autocorrect: "off", spellcheck: "false" };
  if (t === "password") return plain;
  if (t === "email") return { ...plain, inputmode: "email" };
  if (t === "search") return { ...plain, autocomplete: "off", enterkeyhint: "search" };
  if (t === "url" || inputMode === "url" || /^https?:/i.test(placeholder)) return { ...plain, autocomplete: "off", inputmode: "url" };
  if (t === "number" || inputMode === "numeric" || inputMode === "decimal") return { ...plain, autocomplete: "off", enterkeyhint: "done" };
  // Colori (#1C3D32) e sigle come RIR «2-1-0» o TUT «3-1-1-1»: non sono parole.
  if (/^(#[0-9a-f]{3,8}|\d[\d\s o\-–]*)$/i.test(placeholder.trim())) return { ...plain, autocomplete: "off" };
  // Un campo che vuole davvero i dati della persona (nome, soprannome) lo dice con autocomplete.
  if (autoComplete && autoComplete !== "off") return { autocapitalize: "words", spellcheck: "false" };
  return { autocomplete: "off", autocapitalize: "sentences", enterkeyhint: "done" };
}

export function applyHints(el) {
  const get = k => el.getAttribute(k) || "";
  const hints = hintsFor({ tag: el.tagName.toLowerCase(), type: get("type"), inputMode: get("inputmode"), placeholder: get("placeholder"), autoComplete: get("autocomplete") });
  for (const [k, v] of Object.entries(hints)) if (!el.hasAttribute(k)) el.setAttribute(k, v);
  // I gestori di password (1Password, LastPass, Bitwarden) propongono credenziali nei campi con «nome» nell'etichetta.
  if (hints.autocomplete === "off" && get("autocomplete") === "off") {
    for (const k of ["data-1p-ignore", "data-lpignore", "data-bwignore"]) if (!el.hasAttribute(k)) el.setAttribute(k, "true");
  }
  if (noContacts({ autocomplete: get("autocomplete"), name: get("name"), type: get("type") || "text" })) el.setAttribute("name", "search");
}

// Su iPhone autocomplete="off" non basta: Safari lo ignora per i contatti (lo scrive Apple) e indovina il tipo di campo dai testi
// vicini, così in una nota proponeva «Inserisci info» e gli indirizzi dell'ufficio (Nave 24/12). Un campo di nome «search» è
// invece escluso, purché autocomplete sia «off». I campi che vogliono davvero i dati della persona restano come sono.
export const noContacts = ({ autocomplete = "", name = "", type = "text" }) =>
  autocomplete === "off" && !name && !SKIP.test(type) && !PICKER.test(type) && type !== "password" && type !== "email";

const SEL = "input, textarea";
export function watchFields(root = document) {
  root.querySelectorAll?.(SEL).forEach(applyHints);
  const obs = new MutationObserver(list => {
    for (const m of list) {
      // React toglie il nome a ogni aggiornamento di un campo che non ne dichiara uno: si rimette.
      if (m.type === "attributes") { if (m.target.matches(SEL)) applyHints(m.target); continue; }
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.matches(SEL)) applyHints(n);
        else n.querySelectorAll(SEL).forEach(applyHints);
      }
    }
  });
  obs.observe(root.body || root, { childList: true, subtree: true, attributes: true, attributeFilter: ["name"] });
  return () => obs.disconnect();
}
