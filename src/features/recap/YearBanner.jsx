import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, X } from "lucide-react";
import { todayIso } from "../../lib/format.js";
import { bannerYear } from "../../lib/yearRecap.js";
import { hasYear } from "./yearApi.js";
import "../../styles/anno-2412.css";

const KEY = (id, year) => `app.anno.${year}.${id}`;

// Invito al riepilogo dell'anno nella schermata Oggi, dal 26 dicembre al 15 gennaio. Aperto o chiuso, non torna più:
// il riepilogo resta nella Dashboard.
export default function YearBanner({ athleteId }) {
  const year = bannerYear(todayIso());
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!year || !athleteId) return undefined;
    try { if (localStorage.getItem(KEY(athleteId, year))) return undefined; } catch { /* */ }
    let active = true;
    hasYear(athleteId, year).then(ok => active && setShow(ok)).catch(() => {});
    return () => { active = false; };
  }, [athleteId, year]);
  if (!show) return null;
  const seen = () => { try { localStorage.setItem(KEY(athleteId, year), "1"); } catch { /* */ } setShow(false); };
  return (
    <section className="hf-card year-banner" aria-label={`Il tuo ${year}`}>
      <Link to={`/anno?anno=${year}`} onClick={seen}>
        <strong>Il tuo {year} è pronto</strong>
        <span>Guarda com'è andata<ChevronRight size={18} strokeWidth={2} aria-hidden="true" /></span>
      </Link>
      <button type="button" className="icon-btn" aria-label="Nascondi" onClick={seen}><X size={18} strokeWidth={2} aria-hidden="true" /></button>
    </section>
  );
}
