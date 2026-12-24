import { useEffect, useRef, useState } from "react";
import { loadPrefs, savePrefs } from "./prefsApi.js";

// Preferenze delle notifiche: si salvano appena cambiano; se il salvataggio non riesce si torna a com'era.
export function usePrefs(userId) {
  const [prefs, setPrefs] = useState(null);
  const [state, setState] = useState(""); // "" | saving | saved | error | failed
  const saved = useRef(null);
  const queue = useRef(Promise.resolve());
  const last = useRef(0);
  useEffect(() => {
    let active = true;
    setPrefs(null); setState("");
    loadPrefs(userId).then(p => { if (active) { saved.current = p; setPrefs(p); } }).catch(() => active && setState("failed"));
    return () => { active = false; };
  }, [userId]);
  const change = patch => {
    const next = { ...prefs, ...patch };
    const id = ++last.current;
    setPrefs(next); setState("saving");
    // Uno alla volta, nell'ordine dei tocchi: vince sempre l'ultimo.
    queue.current = queue.current.then(async () => {
      try {
        await savePrefs(userId, next);
        saved.current = next;
        if (id === last.current) { setState("saved"); setTimeout(() => id === last.current && setState(""), 1500); }
      } catch {
        if (id === last.current) { setPrefs(saved.current); setState("error"); }
      }
    });
  };
  return { prefs, state, change };
}
