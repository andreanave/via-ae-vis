// Preferenze del coach (Nave 13/12), salvate nel profilo (colonna coach_prefs) così valgono su PC e telefono.
// Un coach come Rugge non cambia davvero scheda o dieta: può spegnere età e cambi di piano; un altro coach
// che lavora a scadenze le lascia accese.
import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase.js";

export const PREF_DEFAULTS = {
  planAgeDiet: true, // «Stessa dieta da…» sotto l'atleta e nell'elenco
  planAgeProgram: true, // «Stessi esercizi da…»
  planChangesDiet: true, // pulsante «Cambio di dieta» e segni sui grafici
  planChangesProgram: true, // pulsante «Cambio di scheda» e segni sui grafici
  reportWeeks: 6, // settimane dello storico report
  previewKeys: null, // voci dell'anteprima «Dall'ultima visita» (null = tutte)
  previewStyle: "list", // list | tiles | off
  chartKeys: null, // grafici mostrati e loro ordine (null = tutti)
  chartKnown: null, // grafici che esistevano quando il coach ha scelto i suoi: i nuovi compaiono lo stesso
  customChart: [], // dati del grafico e tabella su misura
  digestRules: null, // cosa fa arrivare una variazione nel Riepilogo { meal, workout, move, weight, weightKg }
  digestSeen: null, // { atleta: giorno } variazioni viste fino a quel giorno
  hiddenApproaches: [], // metodiche spente dal coach (19/12): non compaiono nel menu «Approccio»
  defaultRepMode: "range", // ripetizioni di un esercizio nuovo: range | fixed | rm
  reportHidden: {}, // { atleta: { weeks: [fine settimana], keys: [voci] } } colonne e righe nascoste dello storico report
  markLegend: null, // legenda dei colori sugli storici (null = quella di partenza, MARK_LEGEND)
};

const cache = new Map(); // id → prefs
const listeners = new Set();

export const withDefaults = p => ({ ...PREF_DEFAULTS, ...(p || {}) });

export async function loadCoachPrefs(id) {
  if (!id) return withDefaults();
  if (cache.has(id)) return cache.get(id);
  const { data } = await supabase.from("profiles").select("coach_prefs").eq("id", id).maybeSingle();
  if (cache.has(id)) return cache.get(id); // salvate mentre si leggeva: vincono le ultime scelte
  const prefs = withDefaults(data?.coach_prefs);
  cache.set(id, prefs);
  return prefs;
}

export async function saveCoachPrefs(id, patch) {
  const next = withDefaults({ ...(cache.get(id) || {}), ...patch });
  cache.set(id, next);
  listeners.forEach(fn => fn(id, next));
  const stored = Object.fromEntries(Object.entries(next).filter(([k, v]) => PREF_DEFAULTS[k] !== v));
  const { error } = await supabase.from("profiles").update({ coach_prefs: stored }).eq("id", id);
  return !error;
}

// [prefs, update(patch)]: prefs parte dai valori predefiniti finché il profilo non è letto.
export function useCoachPrefs(id) {
  const [prefs, setPrefs] = useState(() => cache.get(id) || withDefaults());
  useEffect(() => {
    let active = true;
    loadCoachPrefs(id).then(p => { if (active) setPrefs(p); }).catch(() => {});
    const fn = (who, p) => { if (who === id && active) setPrefs(p); };
    listeners.add(fn);
    return () => { active = false; listeners.delete(fn); };
  }, [id]);
  const update = useCallback(patch => saveCoachPrefs(id, patch), [id]);
  return [prefs, update];
}
