import { useEffect, useState } from "react";
import { useAuth } from "../../features/auth/AuthProvider.jsx";
import { supabase } from "../../lib/supabase.js";
import { setStudioAccent } from "../theme.js";

// Colore scelto dall'atleta per sé (Nave 24/12); null = quello dello studio. Sta nel profilo, quindi vale su tutti
// i suoi dispositivi; una copia sul telefono lo mostra anche quando il profilo non si carica (senza rete).
const KEY = id => `app.colore.${id}`;
const readCopy = id => { try { return localStorage.getItem(KEY(id)) || null; } catch { return null; } };
const writeCopy = (id, accent) => { try { if (accent) localStorage.setItem(KEY(id), accent); else localStorage.removeItem(KEY(id)); } catch { /* */ } };

// Colore personale della persona mostrata. Il master in «Vedi come» vede quello della persona che sta guardando.
export function usePersonalAccent(actor) {
  const { profile } = useAuth();
  const [seen, setSeen] = useState(null); // { id, accent } della persona assistita
  const athlete = actor.role === "athlete" && !actor.isMaster;
  const own = profile?.id === actor.id ? profile.accent : undefined;
  useEffect(() => { if (own !== undefined) writeCopy(actor.id, own); }, [actor.id, own]);
  useEffect(() => {
    if (!actor.assisting || !athlete) return undefined;
    let active = true;
    supabase.from("profiles").select("accent").eq("id", actor.id).maybeSingle()
      .then(({ data }) => { if (active) setSeen({ id: actor.id, accent: data?.accent || null }); });
    return () => { active = false; };
  }, [actor.assisting, actor.id, athlete]);
  if (!athlete) return null;
  if (actor.assisting) return seen?.id === actor.id ? seen.accent : null;
  return own === undefined ? readCopy(actor.id) : own;
}

// Cambia subito i colori, poi salva; se il salvataggio non riesce torna quello di prima.
export async function savePersonalAccent(id, accent, { studio, before }) {
  setStudioAccent(accent || studio);
  const { error } = await supabase.from("profiles").update({ accent }).eq("id", id);
  if (error) { setStudioAccent(before || studio); throw error; }
  writeCopy(id, accent);
}
