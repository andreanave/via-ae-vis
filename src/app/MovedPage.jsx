import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase.js";
import { flushOutbox, pendingCount } from "../lib/outbox.js";
import { createOutbox, pendingOnDevice } from "../lib/trainingOutbox.js";
import { movedUrl } from "../lib/address.js";
import { isStandalone } from "../lib/push.js";
import { useAuth } from "../features/auth/AuthProvider.jsx";
import LoginPage from "../features/auth/LoginPage.jsx";

// Vecchio indirizzo dopo il passaggio al dominio (docs/MIGRAZIONE.md, parte C). Il telefono tiene i dati non ancora
// spediti indirizzo per indirizzo: prima si spediscono da qui, poi si manda la persona al nuovo.
// `to` è l'indirizzo della piattaforma; chi ha uno studio va al suo, così reinstalla l'app una volta sola.
// `direct`: chi apre dal browser senza accesso e senza dati da spedire passa al nuovo indirizzo senza vedere questa pagina.
const LINK = /^#\/(?:invito|attiva)\/([0-9a-f-]{36})/i;

// Se il database non risponde entro pochi secondi si va all'indirizzo della piattaforma, che funziona per tutti.
const findHome = (to, link) => Promise.race([
  supabase.rpc("moved_address", link ? { link } : {}).then(({ data }) => movedUrl(to, data), () => to),
  new Promise(done => setTimeout(() => done(to), 5000)),
]);

export default function MovedPage({ to, direct = false }) {
  const { session, user } = useAuth();
  const [left, setLeft] = useState(undefined);
  const [home, setHome] = useState(undefined);
  const count = useCallback(() => pendingCount() + (user ? createOutbox(user.id).pendingCount() : pendingOnDevice()), [user]);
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
  useEffect(() => {
    if (!passOn) return;
    const { hash } = window.location;
    findHome(to, hash.match(LINK)?.[1]).then(url => window.location.replace(`${url}${hash}`));
  }, [passOn, to]);
  useEffect(() => {
    if (passOn || session === undefined) return undefined;
    if (!user) { setHome(to); return undefined; }
    let active = true;
    setHome(undefined);
    findHome(to).then(url => active && setHome(url));
    return () => { active = false; };
  }, [passOn, session, user?.id, to]); // eslint-disable-line react-hooks/exhaustive-deps

  const jump = direct && !passOn && session === null && left === 0 && !isStandalone();
  useEffect(() => { if (jump) window.location.replace(`${to}${window.location.hash}`); }, [jump, to]);

  if (jump || passOn || session === undefined || left === undefined || !home) return <main className="center muted">Un momento…</main>;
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
            <p><strong>{new URL(home).hostname}</strong></p>
            <a className="btn lg block" href={home}>Apri il nuovo indirizzo</a>
            <p className="muted">Se usavi l'icona sul telefono, togli la vecchia e aggiungi alla Home quella nuova, poi riattiva le notifiche.</p>
          </>
        )}
      </div>
    </main>
  );
}
