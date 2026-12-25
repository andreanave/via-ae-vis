import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase.js";
import { setSoloOpen } from "./masterApi.js";

// Chi è già seguito può interrompere e continuare da solo? Spento finché Nave non lo accende: gli autonomi invitati non dipendono da qui.
export default function SoloSwitch() {
  const [open, setOpen] = useState(undefined);
  const [error, setError] = useState("");
  useEffect(() => { supabase.from("solo_config").select("open").maybeSingle().then(({ data }) => setOpen(data ? data.open : null), () => {}); }, []);
  if (open == null) return null;
  const change = async value => {
    setOpen(value); setError("");
    try { await setSoloOpen(value); } catch { setOpen(!value); setError("Non riesco a salvare. Riprova."); }
  };
  return (
    <>
      <label className="gx-check"><input type="checkbox" className="check" checked={open} onChange={e => change(e.target.checked)} />
        <span>Gli atleti seguiti possono continuare da soli<small>Vedono «Interrompi» e, se un coach smette di seguirli, tengono l'app con il loro storico. Chi inviti come autonomo può farlo sempre.</small></span></label>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}
