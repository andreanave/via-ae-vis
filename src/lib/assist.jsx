import { createContext, useContext, useState } from "react";
import { useAuth } from "../features/auth/AuthProvider.jsx";
import { setAssistTarget, setReadOnly } from "./supabase.js";

// Modalità assistenza del master: mostra l'app come un coach o un atleta specifico.
// Le letture usano i permessi completi del master. Le scritture sono tutte bloccate nel client (setReadOnly):
// il master guarda, non modifica i dati della persona che sta aiutando.
const AssistContext = createContext(null);
const KEY = "app.assistAs";

const load = () => {
  try { return JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch { return null; }
};

export function AssistProvider({ children }) {
  const { profile } = useAuth();
  const [viewAs, setViewAs] = useState(load);
  // Finché il profilo non è caricato si resta prudenti: con una persona scelta, sola lettura.
  setReadOnly(Boolean(viewAs) && (!profile || profile.is_master));
  setAssistTarget(viewAs && (!profile || profile.is_master) ? viewAs.id : null);
  const start = target => {
    setReadOnly(true);
    setAssistTarget(target.id);
    setViewAs(target);
    try { sessionStorage.setItem(KEY, JSON.stringify(target)); } catch { /* ignora */ }
  };
  const stop = () => {
    setReadOnly(false);
    setAssistTarget(null);
    setViewAs(null);
    try { sessionStorage.removeItem(KEY); } catch { /* ignora */ }
  };
  return <AssistContext.Provider value={{ viewAs, start, stop }}>{children}</AssistContext.Provider>;
}

export const useAssist = () => useContext(AssistContext);

// Identità "effettiva" con cui costruire le schermate.
export function useActor() {
  const { profile, user } = useAuth();
  const { viewAs } = useAssist();
  const isMaster = Boolean(profile?.is_master);
  if (isMaster && viewAs) {
    return { id: viewAs.id, fullName: viewAs.full_name, nickname: viewAs.nickname || "", avatarPath: viewAs.avatar_path, role: viewAs.role, isMaster: false, assisting: true };
  }
  return {
    id: user?.id,
    fullName: profile?.full_name || "",
    nickname: profile?.nickname || "",
    avatarPath: profile?.avatar_path || null,
    role: profile?.role || "athlete",
    isMaster,
    assisting: false,
  };
}
