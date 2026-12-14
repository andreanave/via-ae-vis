// Barra in basso ferma sull'iPhone (Nave 13/12: «mi sembra che la barra si muova ancora»).
// Su iOS 26 gli elementi fissi si spostano di qualche pixel quando la pagina intera comincia a scorrere,
// soprattutto dopo aver chiuso la tastiera (WebKit 297779, nessuna correzione nota). Nell'app installata
// sull'iPhone la pagina intera quindi non scorre più: scorre solo il contenitore dell'app (.shell),
// e la barra, che è fuori da quel movimento, resta dov'è. Nel browser e sul computer non cambia nulla.
const ROOT_CLASS = "inner-scroll";

export function setupInnerScroll() {
  if (typeof window === "undefined") return;
  const ios = window.navigator.standalone === true
    || (/iP(hone|ad|od)/.test(window.navigator.userAgent) && window.matchMedia?.("(display-mode: standalone)").matches);
  if (ios || window.localStorage?.getItem("app.inner-scroll") === "1") document.documentElement.classList.add(ROOT_CLASS);
}

const scrollBox = () => (document.documentElement.classList.contains(ROOT_CLASS) && document.querySelector(".shell")) || null;

export const scrollY = () => { const el = scrollBox(); return el ? el.scrollTop : window.scrollY; };
export const scrollToY = (top, behavior) => {
  const el = scrollBox();
  if (el) el.scrollTo({ top, behavior }); else window.scrollTo({ top, behavior });
};
// Ascolta lo scorrimento della pagina (della finestra o del contenitore dell'app); restituisce chi toglie l'ascolto.
export const onPageScroll = fn => {
  const target = scrollBox() || window;
  target.addEventListener("scroll", fn, { passive: true });
  return () => target.removeEventListener("scroll", fn);
};
