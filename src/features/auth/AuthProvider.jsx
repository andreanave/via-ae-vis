import { freshReload } from "../../lib/freshReload.js";
import { createContext, useContext, useEffect, useState } from "react";
import { AS_SELF, supabase } from "../../lib/supabase.js";
import { releasePush } from "../../lib/push.js";
import { needsCode } from "../../lib/mfa.js";
import { flushOutbox } from "../../lib/outbox.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(undefined); // undefined = in caricamento
  const [profile, setProfile] = useState(null);
  const [recovery, setRecovery] = useState(false);
  const [codeAsked, setCodeAsked] = useState(false); // lo dice il database: codice attivato da un altro dispositivo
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
      .setHeader(AS_SELF, "1")
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error?.message?.includes("mfa_required")) { setCodeAsked(true); return; }
        const suspended = error?.message?.includes("account_suspended") ? { suspended_at: new Date().toISOString() } : {};
        setProfile(data ?? { id: session.user.id, role: "athlete", ...suspended });
      });
    return () => { active = false; };
  }, [session?.user?.id, profileVersion]);

  const value = {
    session,
    user: session?.user ?? null,
    profile,
    recovery,
    codeNeeded: Boolean(session) && (codeAsked || needsCode(session)),
    clearRecovery: () => setRecovery(false),
    // All'uscita l'app si riapre già aggiornata all'ultima versione (Nave 13/12), sulla pagina di accesso.
    signOut: async () => {
      // Prima parte quello che è ancora sul telefono; se non c'è rete resta in coda per il prossimo accesso.
      await Promise.race([flushOutbox(supabase).catch(() => 0), new Promise(ok => setTimeout(ok, 4000))]);
      await releasePush();
      // Solo questo dispositivo: uscire dal computer non deve far uscire anche il telefono.
      try { await supabase.auth.signOut({ scope: "local" }); } catch { /* la sessione locale si toglie comunque */ }
      await freshReload({ hash: "#/" });
    },
    refreshProfile: () => setProfileVersion(v => v + 1),
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
