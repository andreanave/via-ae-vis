import { useActor } from "../../lib/assist.jsx";
import WorkoutHistory from "./WorkoutHistory.jsx";
import Band from "../../ui/Band.jsx";

export default function MyWorkouts() {
  const actor = useActor();
  return (
    <section className="hf-page">
      <Band back={{ to: "/allenamento", label: "Allenamento" }} eyebrow="Storico" title="Le mie sedute" />
      <div className="hf-cards">
        <div className="hf-card"><WorkoutHistory athleteId={actor.id} editable={!actor.assisting} /></div>
      </div>
    </section>
  );
}
