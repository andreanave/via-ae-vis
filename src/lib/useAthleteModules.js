import { useEffect, useState } from "react";
import { supabase } from "./supabase.js";
import { soloState } from "./soloState.js";

// Moduli attivi dell'atleta (collegamenti con i coach, più quelli che gestisce da solo): decidono quali schede e quali voci mostrare. null = non ancora letti.
export function useAthleteModules(athleteId, enabled = true) {
  const [modules, setModules] = useState(null);
  useEffect(() => {
    if (!enabled || !athleteId) return undefined;
    let active = true;
    supabase.from("care_links").select("modules").eq("athlete_id", athleteId).eq("status", "active")
      .then(({ data }) => active && setModules(new Set([...(data || []).flatMap(r => r.modules || []), ...soloState().modules])));
    return () => { active = false; };
  }, [athleteId, enabled]);
  return modules;
}
