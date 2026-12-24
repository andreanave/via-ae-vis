import { Link, useLocation } from "react-router-dom";
import { useActor } from "../lib/assist.jsx";
import { ChevronLeft } from "lucide-react";
import { useBack } from "../lib/backNav.js";
import SectionTitle from "./SectionTitle.jsx";
import { BandSnow } from "./Winter.jsx";

// Fascia colorata in cima alle schermate (stile HubFit, 4/12): link per tornare indietro,
// data o contesto in piccolo, titolo grande, una riga di spiegazione e sotto quello che serve
// (giorni, tipo di giorno, pulsanti...). Il contenuto che segue va in <div className="hf-cards">,
// che sale sopra la fascia.
// Coach (Nave 13/12): ogni schermata diversa dall'elenco atleti ha il suo «Indietro», anche se la pagina non lo indica.
export default function Band({ eyebrow, title, sub, back: asked, actions, flat, children }) {
  const actor = useActor();
  const { pathname } = useLocation();
  const pro = actor.role === "professional" || actor.isMaster;
  const home = actor.isMaster ? { to: "/gestione", label: "Gestione" } : { to: "/", label: "Atleti" };
  const back = asked || (pro && pathname !== home.to ? home : null);
  const goBack = useBack(back?.to || "/", Boolean(back?.fromAnywhere));
  return (
    <header className={`hf-band${flat ? " flat" : ""}`}>
      {back && (
        <Link to={back.to} className={`hf-back${asked ? "" : " auto"}`} onClick={goBack}>
          <ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />{back.label}
        </Link>
      )}
      {eyebrow && <span className="hf-date">{eyebrow}</span>}
      <div className="hf-title-row">
        <SectionTitle>{title}</SectionTitle>
        {actions && <div className="hf-actions">{actions}</div>}
      </div>
      {sub && <p className="hf-sub">{sub}</p>}
      {children}
      <BandSnow />
    </header>
  );
}
