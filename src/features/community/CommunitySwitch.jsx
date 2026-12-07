import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { myCommunities } from "./communityApi.js";

const OPTIONS = [
  { value: "off", label: "Spenta", sub: "L'atleta non vede la community dello studio." },
  { value: "feed", label: "Bacheca", sub: "Legge e pubblica post, foto e risultati, commenta e mette 💪." },
  { value: "chat", label: "Bacheca e chat tra atleti", sub: "In più scrive in privato agli altri atleti con la chat accesa." },
];

// Interruttore del coach, atleta per atleta (Nave 7/12): chi entra nella community e se può chattare con gli altri.
export default function CommunitySwitch({ link, readOnly, onChanged }) {
  const [studio, setStudio] = useState(undefined);
  const [value, setValue] = useState(link.community || "off");
  const [state, setState] = useState("idle"); // idle | saving | saved | error
  useEffect(() => {
    let active = true;
    myCommunities().then(list => active && setStudio(list.find(c => c.level === "staff") || null)).catch(() => active && setStudio(null));
    return () => { active = false; };
  }, []);

  const choose = async v => {
    if (readOnly || v === value) return;
    const before = value;
    setValue(v); setState("saving");
    const { error } = await supabase.from("care_links").update({ community: v }).eq("id", link.id);
    if (error) { setValue(before); setState("error"); return; }
    setState("saved");
    onChanged?.(v);
  };

  if (studio === null && !link.studio_id) {
    return <div className="notice">Per usare la community serve uno studio: chiedi al master di aggiungerti a uno studio.</div>;
  }
  return (
    <div className="stack" style={{ gap: "0.75rem" }}>
      <p className="muted hint" style={{ margin: 0 }}>
        La community è lo spazio comune delle persone {studio ? <>di <strong>{studio.name}</strong></> : "del tuo studio"}: tu e gli altri coach dello studio
        la vedete sempre e potete fissare o togliere i post.
      </p>
      <div className="ios-group" role="radiogroup" aria-label="Community per questo atleta">
        {OPTIONS.map(o => (
          <button key={o.value} type="button" role="radio" aria-checked={value === o.value} disabled={readOnly}
            className="ios-row community-option" onClick={() => choose(o.value)}>
            <span className="ios-label"><strong>{o.label}</strong><small>{o.sub}</small></span>
            {value === o.value && <Check size={20} strokeWidth={2} className="community-check" aria-hidden="true" />}
          </button>
        ))}
      </div>
      <span className="muted" role="status" style={{ fontSize: "0.85rem" }}>
        {state === "saving" ? "Salvataggio…" : state === "saved" ? "Salvato" : state === "error" ? "Non salvato, riprova" : ""}
      </span>
      <Link to="/community" className="btn ghost">Apri la community</Link>
    </div>
  );
}
