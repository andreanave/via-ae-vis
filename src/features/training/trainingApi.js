import { practice } from "../../lib/practice.js";
import { usageMap } from "../../lib/exerciseCatalog.js";
import { cleanVideoUrl } from "../../lib/exerciseVideo.js";
import { supabase } from "../../lib/supabase.js";
import { fetchIn } from "../../lib/fetchPages.js";
import { createOutbox, newId } from "../../lib/trainingOutbox.js";

// "*": le colonne nuove (warmup_sets) arrivano senza rompere la lettura mentre la migrazione viene applicata.
export const EXERCISE_FIELDS = "*";

// Scheda completa: sedute ordinate, ciascuna con i suoi esercizi ordinati.
export async function loadProgram(programId) {
  const [p, s] = await Promise.all([
    supabase.from("programs").select("*").eq("id", programId).maybeSingle(),
    supabase.from("program_sessions").select("id, program_id, position, name, notes").eq("program_id", programId).order("position"),
  ]);
  if (p.error || s.error) throw p.error || s.error;
  if (!p.data) return null;
  const sessionIds = (s.data || []).map(x => x.id);
  const e = sessionIds.length
    ? await supabase.from("session_exercises").select(EXERCISE_FIELDS).in("session_id", sessionIds).order("position")
    : { data: [] };
  if (e.error) throw e.error;
  return {
    ...p.data,
    sessions: (s.data || []).map(x => ({ ...x, exercises: (e.data || []).filter(r => r.session_id === x.id) })),
  };
}

export async function loadActiveProgram(athleteId) {
  const { data, error } = await supabase.from("programs").select("id").eq("athlete_id", athleteId).eq("status", "active").maybeSingle();
  if (error) throw error;
  return data ? loadProgram(data.id) : null;
}

// Salva l'intera scheda: aggiorna ciò che c'è, cancella sedute ed esercizi tolti.
export async function saveProgram(program, original) {
  const { sessions, ...row } = program;
  const base = {
    id: row.id, athlete_id: row.athlete_id, professional_id: row.professional_id, name: row.name, notes: row.notes,
    training_weekdays: row.training_weekdays, starts_on: row.starts_on, updated_at: new Date().toISOString(),
  };
  // Rotazione con sedute ripetute: solo id di sedute che restano; se non ripete niente torna all'ordine semplice.
  const ids = new Set(sessions.map(s => s.id));
  const rotation = (row.rotation || []).filter(id => ids.has(id));
  if (row.rotation !== undefined) base.rotation = rotation.length > sessions.length || rotation.some((id, i) => id !== sessions[i]?.id) ? rotation : null;
  if (!original) base.status = "draft";
  const r1 = await supabase.from("programs").upsert(base, { onConflict: "id" });
  if (r1.error) throw r1.error;

  const keepSessions = new Set(sessions.map(s => s.id));
  const goneSessions = (original?.sessions || []).map(s => s.id).filter(id => !keepSessions.has(id));
  if (goneSessions.length) {
    const r = await supabase.from("program_sessions").delete().in("id", goneSessions);
    if (r.error) throw r.error;
  }
  if (sessions.length) {
    const r = await supabase.from("program_sessions").upsert(
      sessions.map((s, i) => ({ id: s.id, program_id: row.id, position: i, name: s.name, notes: s.notes || "" })), { onConflict: "id" });
    if (r.error) throw r.error;
  }
  const keepEx = new Set(sessions.flatMap(s => s.exercises.map(e => e.id)));
  const goneEx = (original?.sessions || []).flatMap(s => s.exercises.map(e => e.id)).filter(id => !keepEx.has(id));
  if (goneEx.length) {
    const r = await supabase.from("session_exercises").delete().in("id", goneEx);
    if (r.error) throw r.error;
  }
  const exRows = sessions.flatMap(s => s.exercises.map((e, i) => ({
    id: e.id, session_id: s.id, position: i, exercise_id: e.exercise_id || null, name: e.name.trim() || "Esercizio",
    group_label: e.group_label?.trim() || null, sets: Number(e.sets) || 1, reps: e.reps || "", load: e.load || "",
    tempo: e.tempo || "", rir: e.rir || "", rest_seconds: e.rest_seconds === "" || e.rest_seconds == null ? null : Number(e.rest_seconds),
    notes: e.notes || "", film: e.film || "", video_url: cleanVideoUrl(e.video_url) || null, bodyweight: Boolean(e.bodyweight), resistance: Boolean(e.bodyweight && e.resistance),
    set_details: e.set_details || [],
    ...(e.warmup_sets != null ? { warmup_sets: Math.min(5, Math.max(0, Number(e.warmup_sets) || 0)) } : {}),
    // Unilaterale (19/12 sera): si manda solo se la riga lo conosce, così prima della migrazione il salvataggio non si rompe.
    ...(e.unilateral != null ? { unilateral: Boolean(e.unilateral) } : {}),
  })));
  if (exRows.length) {
    const r = await supabase.from("session_exercises").upsert(exRows, { onConflict: "id" });
    if (r.error) throw r.error;
  }
  // Storico (Nave 14/12): dopo ogni salvataggio la fotografia della scheda, se è cambiata. Se non riesce la scheda
  // resta salvata lo stesso; la volta dopo la fotografia comprende anche queste modifiche.
  await supabase.rpc("save_program_version", { program: row.id }).then(() => {}, () => {});
}

// Versioni salvate di una scheda (storico del coach), dalla più vecchia.
export async function loadProgramVersions(programId) {
  const { data, error } = await supabase.from("program_versions")
    .select("id, program_id, saved_at, saved_by, snapshot, note, author:profiles!program_versions_saved_by_fkey(full_name)")
    .eq("program_id", programId).order("saved_at");
  if (error) throw error;
  return data || [];
}

// Le stesse fotografie per tutte le schede di un atleta: servono a sapere le ripetizioni richieste in ogni seduta svolta.
export async function loadAthleteVersions(athleteId) {
  const { data, error } = await supabase.from("program_versions").select("program_id, saved_at, snapshot").eq("athlete_id", athleteId).order("saved_at");
  if (error) throw error;
  return data || [];
}

// Copia di una scheda come nuova bozza (per il blocco successivo).
export const cloneProgram = program => {
  const ids = new Map(program.sessions.map(s => [s.id, newId()]));
  return {
    ...program,
    id: newId(), name: `${program.name} (copia)`, status: "draft", starts_on: new Date().toISOString().slice(0, 10),
    rotation: program.rotation ? program.rotation.map(id => ids.get(id)).filter(Boolean) : program.rotation,
    sessions: program.sessions.map(s => ({ ...s, id: ids.get(s.id), exercises: s.exercises.map(e => ({ ...e, id: newId() })) })),
  };
};

export const emptyExercise = () => ({
  id: newId(), exercise_id: null, name: "", group_label: "", sets: practice().training.newSets, reps: "", load: "", tempo: "", rir: "",
  rest_seconds: practice().training.newRest, notes: "", film: "", video_url: "", bodyweight: false, resistance: false, set_details: [], warmup_sets: 0, unilateral: false,
});

// Sedute registrate con le serie, dalla più recente.
export async function loadWorkouts(athleteId, limit = 40) {
  const { data: workouts, error } = await supabase.from("workout_logs").select("*")
    .eq("athlete_id", athleteId).order("performed_on", { ascending: false }).limit(limit);
  if (error) throw error;
  const ids = (workouts || []).map(w => w.id);
  // A pagine: dopo una cinquantina di sedute le serie superano le 1000 righe che il server manda per volta.
  const sets = ids.length ? await fetchIn("set_logs", "*", "workout_id", ids, q => q.order("id")) : [];
  return { workouts: workouts || [], sets };
}

export async function loadOverrides(athleteId, from) {
  const { data, error } = await supabase.from("schedule_overrides").select("day, kind, day_type, like_day, source, prev").eq("athlete_id", athleteId).gte("day", from);
  if (error) throw error;
  return data || [];
}

export async function loadCatalog(ownerId) {
  const { data, error } = await supabase.from("exercises").select("*").eq("owner_id", ownerId).order("name");
  if (error) throw error;
  return data || [];
}

/** Aggiunge più esercizi alla libreria in una volta sola: o entrano tutti o nessuno. */
export async function addExercises(rows) {
  if (!rows.length) return [];
  const { data, error } = await supabase.from("exercises").insert(rows).select("*");
  if (error) throw error;
  return data || [];
}

// Elimina una seduta registrata con le sue serie (Nave 10/12): l'atleta le sue, il coach dell'allenamento quelle
// dei suoi atleti. Esce anche dalla coda e dalla copia del registro su questo telefono; se un altro telefono la
// reinvia, il server la ignora (migrazione 20261210000100).
export async function deleteWorkout(workout) {
  const { error } = await supabase.from("workout_logs").delete().eq("id", workout.id);
  if (error) throw error;
  if (workout.athlete_id) createOutbox(workout.athlete_id).forget(workout.id);
}

// Chi usa ogni esercizio del catalogo (24/12). null = non si sa: l'elenco funziona lo stesso.
export async function loadExerciseUsage(ownerId) {
  const { data, error } = await supabase.rpc("exercise_usage", { coach: ownerId });
  return error ? null : usageMap(data);
}

export async function mergeExercises(keep, gone) {
  const { error } = await supabase.rpc("merge_exercises", { keep, gone });
  if (error) throw error;
}

// Cambia più esercizi insieme (gruppo, attrezzo, archivio).
export async function updateExercises(ids, patch) {
  const { error } = await supabase.from("exercises").update(patch).in("id", ids);
  if (error) throw error;
}
