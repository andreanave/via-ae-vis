// Segni del coach sugli storici di allenamento (Nave 19/12): un colore della sua legenda e una nota,
// su una serie, un esercizio di una seduta o una seduta intera. Tabella coach_marks (RLS: solo il coach
// dell'allenamento; l'atleta vede quelli che il coach sceglie di condividere).
import { actingFor, supabase } from "./supabase.js";

// Legenda di partenza: quella del foglio di Rep Count di Nave. Il coach può cambiare nomi e colori e aggiungerne.
export const MARK_LEGEND = [
  { key: "up", color: "#7fbf7b", label: "Aumento del carico esterno e/o del numero di ripetizioni" },
  { key: "down", color: "#e9a3a3", label: "Riduzione del carico esterno e/o del numero di ripetizioni" },
  { key: "tech", color: "#9cc3e6", label: "Miglioramento della tecnica esecutiva" },
  { key: "pain", color: "#f2b27a", label: "Esercizio non eseguito del tutto o in parte per fastidi o dolori" },
  { key: "machine", color: "#9b8fd6", label: "Macchinario con una resistenza diversa (maggiore o minore)" },
  { key: "change", color: "#b9b9b9", label: "Cambiata una o più variabili dell'esercizio rispetto all'ultima seduta" },
  { key: "deload", color: "#e8cf62", label: "Scarico" },
];
export const legendOf = prefs => (Array.isArray(prefs?.markLegend) && prefs.markLegend.length ? prefs.markLegend : MARK_LEGEND);
export const swatch = (legend, key) => legend.find(x => x.key === key) || null;

export const setTarget = id => `set:${id}`;
export const workoutTarget = id => `workout:${id}`;

export async function loadMarks(athleteId) {
  const { data, error } = await supabase.from("coach_marks").select("*").eq("athlete_id", athleteId);
  if (error) return [];
  return data || [];
}

// Salva o toglie (colore e nota vuoti) il segno di un bersaglio.
export async function saveMark(athleteId, target, { color = "", note = "", shared = false }) {
  if (!color && !note.trim()) {
    const { error } = await supabase.from("coach_marks").delete().eq("athlete_id", athleteId).eq("target", target);
    if (error) throw error;
    return null;
  }
  const { data: { session } } = await supabase.auth.getSession();
  const row = { coach_id: actingFor() || session?.user?.id, athlete_id: athleteId, target, color, note: note.trim(), shared, updated_at: new Date().toISOString() };
  const { data, error } = await supabase.from("coach_marks").upsert(row, { onConflict: "coach_id,target" }).select("*").single();
  if (error) throw error;
  return data;
}
