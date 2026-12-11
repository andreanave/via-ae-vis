import { useActor } from "../../lib/assist.jsx";
import ProgressView from "./ProgressView.jsx";
import Band from "../../ui/Band.jsx";

// Andamento visto dall'atleta (voce "Andamento" della barra in basso).
export default function ProgressPage() {
  const actor = useActor();
  return (
    <section className="hf-page">
      <Band back={{ to: "/dashboard", label: "Dashboard" }} eyebrow="Peso, sonno e passi" title="Andamento" />
      <div className="hf-cards">
        <ProgressView athleteId={actor.id} />
      </div>
    </section>
  );
}
