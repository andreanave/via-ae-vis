import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase.js";
import { saveRow } from "../../lib/saveRow.js";
import { inOrder } from "../../lib/inOrder.js";
import { machineKey } from "./MachineSettings.jsx";

const LOCAL = athleteId => `app.pinned-notes.${athleteId}`;
// Se il telefono non riesce a scrivere (spazio pieno), le note restano in memoria e si inviano lo stesso.
const unsaved = new Map();
export const read = athleteId => {
  if (unsaved.has(athleteId)) return unsaved.get(athleteId);
  try { return JSON.parse(localStorage.getItem(LOCAL(athleteId))) || {}; } catch { return {}; }
};
export const write = (athleteId, v) => {
  try { localStorage.setItem(LOCAL(athleteId), JSON.stringify(v)); unsaved.delete(athleteId); } catch { unsaved.set(athleteId, v); }
};

// Note fisse degli esercizi (Nave 22/12): restano finché l'atleta non le toglie. Copia sul telefono per la palestra
// senza rete; quelle non ancora inviate ({ pending }) partono alla prossima apertura.
export function usePinnedNotes(athleteId, readOnly) {
  const [notes, setNotes] = useState(() => read(athleteId));
  const timers = useRef({});

  const update = useCallback((key, value) => {
    const next = { ...read(athleteId), [key]: value };
    write(athleteId, next);
    setNotes(next);
  }, [athleteId]);

  // Un invio alla volta per esercizio, sempre con l'ultimo testo scritto: due invii insieme potevano arrivare
  // al server al contrario e lasciare la nota vecchia.
  const push = useCallback(key => inOrder(`${athleteId}|${key}`, async () => {
    const entry = read(athleteId)[key];
    if (!entry?.pending) return;
    try {
      await saveRow(supabase, "machine_settings", { athlete_id: athleteId, exercise_key: key },
        { pinned_note: entry.text, exercise_name: entry.name, updated_by: athleteId, updated_at: new Date().toISOString() });
      if (read(athleteId)[key]?.text === entry.text) update(key, { ...entry, pending: false });
    } catch { /* resta da inviare */ }
  }), [athleteId, update]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!readOnly) for (const [key, e] of Object.entries(read(athleteId))) if (e.pending) await push(key);
      const { data, error } = await supabase.from("machine_settings").select("exercise_key, exercise_name, pinned_note")
        .eq("athlete_id", athleteId).neq("pinned_note", "");
      if (!active || error) return;
      const waiting = Object.entries(read(athleteId)).filter(([, e]) => e.pending);
      const next = { ...Object.fromEntries(data.map(r => [r.exercise_key, { text: r.pinned_note, name: r.exercise_name }])), ...Object.fromEntries(waiting) };
      write(athleteId, next);
      setNotes(next);
    })().catch(() => {});
    return () => { active = false; };
  }, [athleteId, readOnly, push]);

  const save = useCallback((ex, text) => {
    const key = machineKey(ex);
    const entry = { text: text.slice(0, 1000), name: ex.name, pending: true };
    update(key, entry);
    clearTimeout(timers.current[key]);
    timers.current[key] = setTimeout(() => push(key), 700);
  }, [push, update]);

  return { of: ex => notes[machineKey(ex)]?.text || "", save };
}
