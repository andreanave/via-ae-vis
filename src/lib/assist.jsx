import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useAuth } from "../features/auth/AuthProvider.jsx";
import { setActAs, setAssistTarget, setReadOnly } from "./supabase.js";

// Assistenza del master: mostra l'app come un coach o un atleta specifico, in due modi.
// - Guardare (il primo, sempre): le letture usano i permessi del master e nel client ogni scrittura è bloccata (setReadOnly).
// - Modificare al suo posto (viewAs.edit, Nave 25/12): ogni richiesta porta la persona e il database applica i permessi di lei,
//   scrivendo nel registro (setActAs). Consensi, accesso, dispositivi e messaggi restano della persona.
const AssistContext = createContext(null);
const KEY = "app.assistAs";

const load = () => {
  try { return JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch { return null; }
};

export function AssistProvider({ children }) {
  const { profile } = useAuth();
  const [viewAs, setViewAs] = useState(load);
  // Cambiando modo le schermate si chiudono del tutto prima di riaprirsi: così un salvataggio in ritardo parte ancora
  // per la persona di prima e niente di ciò che era aperto passa da un modo all'altro.
  const [next, setNext] = useState(undefined); // undefined: fermo; altrimenti la persona da aprire (o null per uscire)
  // Finché il profilo non è caricato si resta prudenti: con una persona scelta, sola lettura.
  const master = Boolean(profile?.is_master);
  const acting = Boolean(master && viewAs?.edit);
  setReadOnly(Boolean(viewAs) && !acting && (!profile || master));
  setAssistTarget(viewAs && !acting && (!profile || master) ? viewAs.id : null);
  setActAs(acting ? viewAs.id : null);
  useEffect(() => {
    if (next === undefined) return;
    try { if (next) sessionStorage.setItem(KEY, JSON.stringify(next)); else sessionStorage.removeItem(KEY); } catch { /* ignora */ }
    setViewAs(next);
    setNext(undefined);
  }, [next]);
  const start = useCallback(target => setNext({ ...target, edit: false }), []);
  const edit = useCallback(on => setNext({ ...viewAs, edit: on }), [viewAs]);
  const stop = useCallback(() => setNext(null), []);
  return <AssistContext.Provider value={{ viewAs, start, edit, stop }}>{next === undefined ? children : null}</AssistContext.Provider>;
}

export const useAssist = () => useContext(AssistContext);

// Identità "effettiva" con cui costruire le schermate.
// assisting: il master guarda soltanto. acting: il master modifica al posto della persona. remote: uno dei due, cioè chi usa
// l'app non è la persona: niente notifiche, guide, «già letto», consensi o messaggi con il suo nome.
export function useActor() {
  const { profile, user } = useAuth();
  const { viewAs } = useAssist();
  const isMaster = Boolean(profile?.is_master);
  if (isMaster && viewAs) {
    const acting = Boolean(viewAs.edit);
    return { id: viewAs.id, fullName: viewAs.full_name, nickname: viewAs.nickname || "", avatarPath: viewAs.avatar_path, role: viewAs.role, isMaster: false,
      assisting: !acting, acting, remote: true };
  }
  return {
    id: user?.id,
    fullName: profile?.full_name || "",
    nickname: profile?.nickname || "",
    avatarPath: profile?.avatar_path || null,
    role: profile?.role || "athlete",
    isMaster,
    assisting: false,
    acting: false,
    remote: false,
  };
}
