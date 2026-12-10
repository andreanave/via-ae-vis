import { useState } from "react";
import { useActor } from "../../lib/assist.jsx";
import WorkoutHistory from "./WorkoutHistory.jsx";
import ExerciseHistory from "./ExerciseHistory.jsx";
import Band from "../../ui/Band.jsx";

// Storico dell'atleta: le sedute una per una, oppure esercizio per esercizio con grafico e record (Nave 10/12).
export default function MyWorkouts() {
  const actor = useActor();
  const [tab, setTab] = useState(() => (new URLSearchParams(window.location.hash.split("?")[1] || "").get("vista") === "esercizi" ? "exercises" : "sessions"));
  return (
    <section className="hf-page">
      <Band back={{ to: "/allenamento", label: "Allenamento" }} eyebrow="Storico" title={tab === "exercises" ? "I miei esercizi" : "Le mie sedute"} />
      <div className="hf-cards">
        <div role="tablist" className="seg">
          <button type="button" role="tab" aria-selected={tab === "sessions"} className="seg-btn" onClick={() => setTab("sessions")}>Sedute</button>
          <button type="button" role="tab" aria-selected={tab === "exercises"} className="seg-btn" onClick={() => setTab("exercises")}>Esercizi</button>
        </div>
        <div className="hf-card">
          {tab === "sessions" ? <WorkoutHistory athleteId={actor.id} editable={!actor.assisting} /> : <ExerciseHistory athleteId={actor.id} />}
        </div>
      </div>
    </section>
  );
}
