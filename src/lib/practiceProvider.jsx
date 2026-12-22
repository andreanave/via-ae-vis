import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { supabase } from "./supabase.js";
import { useActor } from "./assist.jsx";
import { setPractice } from "./practice.js";

// Legge le regole di chi usa l'app (o della persona assistita) e le tiene sul telefono, così valgono anche senza rete.
const KEY = id => `app.practice.${id}`;
const readCache = id => { try { return id ? JSON.parse(localStorage.getItem(KEY(id))) : null; } catch { return null; } };
const REFRESH_MS = 5 * 60 * 1000;
const Ctx = createContext(async () => {});

export function PracticeProvider({ children }) {
  const actor = useActor();
  useState(() => setPractice(readCache(actor.id))); // prima che le schermate si disegnino
  const [version, setVersion] = useState(0);

  useEffect(() => {
    setPractice(readCache(actor.id));
    if (!actor.id) return undefined;
    let active = true;
    let last = 0;
    const load = async () => {
      last = Date.now();
      const { data, error } = await supabase.rpc("practice_for", actor.assisting ? { target: actor.id } : {});
      if (!active || error) return; // senza rete restano le ultime regole lette
      setPractice(data);
      try { localStorage.setItem(KEY(actor.id), JSON.stringify(data)); } catch { /* spazio pieno */ }
    };
    load().catch(() => {});
    const visible = () => { if (document.visibilityState === "visible" && Date.now() - last > REFRESH_MS) load().catch(() => {}); };
    document.addEventListener("visibilitychange", visible);
    return () => { active = false; document.removeEventListener("visibilitychange", visible); };
  }, [actor.id, actor.assisting, version]);

  const refresh = useCallback(() => setVersion(v => v + 1), []);
  return <Ctx.Provider value={refresh}>{children}</Ctx.Provider>;
}

export const useRefreshPractice = () => useContext(Ctx);
