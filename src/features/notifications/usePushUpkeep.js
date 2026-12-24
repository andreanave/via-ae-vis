import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ensurePush } from "../../lib/push.js";

const EVERY = 60 * 60 * 1000;

// Tiene viva l'iscrizione alle notifiche e apre la pagina giusta quando se ne tocca una con l'app già aperta.
export function usePushUpkeep(userId, enabled) {
  const navigate = useNavigate();
  useEffect(() => {
    if (!enabled || !userId) return undefined;
    let last = 0;
    const check = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < EVERY) return;
      last = Date.now();
      ensurePush(userId).catch(() => { last = 0; });
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [userId, enabled]);
  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!sw) return undefined;
    const onMessage = e => {
      if (e.data?.type !== "app:apri") return;
      const to = String(e.data.hash || "").replace(/^#/, "");
      if (to.startsWith("/") && window.location.hash.slice(1) !== to) navigate(to);
    };
    sw.addEventListener("message", onMessage);
    return () => sw.removeEventListener("message", onMessage);
  }, [navigate]);
}
