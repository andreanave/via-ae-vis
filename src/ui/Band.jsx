import { Link } from "react-router-dom";
import { ChevronLeft } from "lucide-react";

// Fascia colorata in cima alle schermate (stile HubFit, 4/12): link per tornare indietro,
// data o contesto in piccolo, titolo grande, una riga di spiegazione e sotto quello che serve
// (giorni, tipo di giorno, pulsanti...). Il contenuto che segue va in <div className="hf-cards">,
// che sale sopra la fascia.
export default function Band({ eyebrow, title, sub, back, actions, flat, children }) {
  return (
    <header className={`hf-band${flat ? " flat" : ""}`}>
      {back && (
        <Link to={back.to} className="hf-back">
          <ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />{back.label}
        </Link>
      )}
      {eyebrow && <span className="hf-date">{eyebrow}</span>}
      <div className="hf-title-row">
        <h1>{title}</h1>
        {actions && <div className="hf-actions">{actions}</div>}
      </div>
      {sub && <p className="hf-sub">{sub}</p>}
      {children}
    </header>
  );
}
