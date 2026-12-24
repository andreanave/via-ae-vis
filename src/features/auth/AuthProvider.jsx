import { freshReload } from "../../lib/freshReload.js";
import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase.js";
import { releasePush } from "../../lib/push.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(undefined); // undefined = in caricamento
  const [profile, setProfile] = useState(null);
  const [recovery, setRecovery] = useState(false);
  const [profileVersion, setProfileVersion] = useState(0);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session ?? null));
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      setSession(next ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session?.user) { setProfile(null); return; }
    let active = true;
    supabase
      .from("profiles")
      .select("*")
      .eq("id", session.user.id)
      .maybeSingle()
      .then(({ data }) => { if (active) setProfile(data ?? { id: session.user.id, role: "athlete" }); });
    return () => { active = false; };
  }, [session?.user?.id, profileVersion]);

  const value = {
    session,
    user: session?.user ?? null,
    profile,
    recovery,
    clearRecovery: () => setRecovery(false),
    // All'uscita l'app si riapre già aggiornata all'ultima versione (Nave 13/12), sulla pagina di accesso.
    signOut: async () => {
      await releasePush();
      try { await supabase.auth.signOut(); } catch { /* la sessione locale si toglie comunque */ }
      await freshReload({ hash: "#/" });
    },
    refreshProfile: () => setProfileVersion(v => v + 1),
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
