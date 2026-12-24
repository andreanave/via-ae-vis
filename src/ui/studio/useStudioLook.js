import { useEffect } from "react";
import { BRAND } from "../../config/brand.js";
import { setStudioAccent } from "../theme.js";

// L'app prende l'aspetto dello studio: colore, titolo della scheda del browser e icona proposta da iPhone
// per «Aggiungi alla schermata Home» (che non accetta SVG). Uscendo torna quello della piattaforma.
// personal: colore scelto dall'atleta per sé, che vince su quello dello studio.
export function useStudioLook(brand, personal) {
  const { accent: studio, brand_name: name, icon_url: icon } = brand || {};
  const accent = personal || studio;
  useEffect(() => { setStudioAccent(accent); return () => setStudioAccent(null); }, [accent]);
  useEffect(() => {
    if (!name) return undefined;
    document.title = name;
    return () => { document.title = BRAND.name; };
  }, [name]);
  useEffect(() => {
    const link = document.querySelector('link[rel="apple-touch-icon"]');
    if (!link || !icon || /\.svg(\?|$)/i.test(icon)) return undefined;
    const before = link.getAttribute("href");
    link.setAttribute("href", icon);
    return () => link.setAttribute("href", before);
  }, [icon]);
}
