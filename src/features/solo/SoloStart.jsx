import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, ClipboardList, Dumbbell, UserRound, UtensilsCrossed } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { useSolo } from "../../lib/solo.jsx";
import { loadOpenSetups } from "../onboarding/setupApi.js";
import "../../styles/autonomi-2512.css";

// In cima a Oggi: i primi passi di chi usa l'app da solo, l'avviso a chi non è più seguito e la scheda che un nuovo coach chiede.
export default function SoloStart({ plan, program, loading }) {
  const actor = useActor();
  const { solo, followed, modules, canStart } = useSolo();
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!solo || !followed) return undefined;
    let active = true;
    loadOpenSetups(actor.id).then(list => active && setAsked(list.length > 0)).catch(() => {});
    return () => { active = false; };
  }, [solo, followed, actor.id]);
  if (actor.assisting || loading) return null;
  const rows = canStart
    ? [["/autonomia", UserRound, "Continua da solo", "Non hai più un coach: tieni il tuo storico e gestisci tu scheda e dieta"]]
    : [
      asked && ["/avvio/questionario", ClipboardList, "Scheda per il tuo coach", "Le informazioni con cui parte a seguirti"],
      modules.includes("training") && !program && ["/allenamento/scheda", Dumbbell, "Prepara la tua scheda", "Scrivila a mano o caricala da una foto"],
      modules.includes("nutrition") && !plan && ["/alimentazione/piano", UtensilsCrossed, "Carica la tua dieta", "Il file che ti ha dato il nutrizionista"],
    ].filter(Boolean);
  if (!rows.length) return null;
  return (
    <section className="hf-card" aria-labelledby="solo-start">
      <div className="hf-head"><h2 id="solo-start" className="eyebrow-title">Per iniziare</h2></div>
      <ul className="hf-rows">
        {rows.map(([to, Icon, title, text]) => (
          <li key={to}><Link to={to} className="hf-row">
            <span className="hf-head-icon" aria-hidden="true"><Icon size={16} strokeWidth={2} /></span>
            <span className="hf-row-text"><strong>{title}</strong><small className="muted">{text}</small></span>
            <ChevronRight size={18} strokeWidth={2} className="ios-chev" aria-hidden="true" />
          </Link></li>
        ))}
      </ul>
    </section>
  );
}
