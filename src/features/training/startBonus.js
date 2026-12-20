import { newId } from "../../lib/trainingOutbox.js";

// Avvia un allenamento bonus oggi e restituisce il suo indirizzo: si apre nella schermata della seduta,
// con gli esercizi scelti man mano (Nave 19/12 sera).
export function startBonus(data, athleteId, day) {
  const id = newId();
  data.outbox.putWorkout({
    id, athlete_id: athleteId, program_id: null, session_id: null, session_name: "Allenamento bonus", bonus: true,
    performed_on: day, status: "in_progress", notes: "", exercise_notes: { _bonus: [] }, started_at: new Date().toISOString(), finished_at: null,
  });
  data.sync().catch(() => {});
  return `/allenamento/bonus/${id}`;
}
