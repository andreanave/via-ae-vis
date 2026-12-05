import { useEffect, useState } from "react";

// Ridisegna allo scoccare di ogni minuto e quando l'app torna in primo piano: così "dato per fatto" alle 13:00
// e il cambio di giorno a mezzanotte si vedono anche con la schermata rimasta aperta.
export default function useMinuteTick() {
  const [, setTick] = useState(0);
  useEffect(() => {
    let timer;
    const bump = () => setTick(t => t + 1);
    const schedule = () => { timer = setTimeout(() => { bump(); schedule(); }, 60000 - (Date.now() % 60000) + 50); };
    const onVisible = () => { if (document.visibilityState === "visible") bump(); };
    schedule();
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, []);
}
