import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase.js";
import { flushOutbox, pendingCount } from "../lib/outbox.js";
import { createOutbox } from "../lib/trainingOutbox.js";
import { useAuth } from "../features/auth/AuthProvider.jsx";
import LoginPage from "../features/auth/LoginPage.jsx";

// Vecchio indirizzo dopo il passaggio al dominio (docs/MIGRAZIONE.md, parte C). Il telefono tiene i dati non ancora
// spediti indirizzo per indirizzo: prima si spediscono da qui, poi si manda la persona al nuovo.
export default function MovedPage({ to }) {
  const { session, user } = useAuth();
  const [left, setLeft] = useState(undefined);
  const count = useCallback(() => pendingCount() + (user ? createOutbox(user.id).pendingCount() : 0), [user]);
  const send = useCallback(async () => {
    setLeft(undefined);
    if (user) await Promise.allSettled([flushOutbox(supabase), createOutbox(user.id).flush(supabase)]);
    setLeft(count());
  }, [user, count]);
  useEffect(() => {
    if (session === undefined) return undefined;
    send();
    window.addEventListener("online", send);
    return () => window.removeEventListener("online", send);
  }, [session, send]);

  // Inviti e link di attivazione mandati con il vecchio indirizzo: si aprono direttamente sul nuovo.
  const passOn = /^#\/(invito|attiva)\//.test(window.location.hash);
  useEffect(() => { if (passOn) window.location.replace(`${to}${window.location.hash}`); }, [passOn, to]);

  if (passOn || session === undefined || left === undefined) return <main className="center muted">Un momento…</main>;
  if (left > 0 && !user) return <LoginPage note="L'app ha un nuovo indirizzo. Su questo telefono ci sono dati non ancora spediti: entra ancora una volta qui e partono." />;
  return (
    <main className="center">
      <div className="auth-page">
        <h1>L'app ha un nuovo indirizzo</h1>
        {left > 0 ? (
          <>
            <p>Su questo telefono {left === 1 ? "c'è ancora un dato" : `ci sono ancora ${left} dati`} da spedire. Con la rete accesa partono da soli, poi puoi passare al nuovo indirizzo.</p>
            <button type="button" className="btn lg block" onClick={send}>Riprova ora</button>
          </>
        ) : (
          <>
            <p>Tutto quello che hai registrato è al sicuro. Apri il nuovo indirizzo ed entra con la tua e-mail e la tua password di sempre.</p>
            <a className="btn lg block" href={to}>Apri il nuovo indirizzo</a>
            <p className="muted">Se usavi l'icona sul telefono, togli la vecchia e aggiungi alla Home quella nuova, poi riattiva le notifiche.</p>
          </>
        )}
      </div>
    </main>
  );
}
