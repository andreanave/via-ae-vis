import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { myCommunities } from "./communityApi.js";

const OPTIONS = [
  { value: "off", label: "Non iscritto", sub: "L'atleta non vede il canale dello studio." },
  { value: "on", label: "Iscritto", sub: "Riceve i post dello studio, li commenta e mette 💪." },
  { value: "post", label: "Iscritto e può pubblicare", sub: "In più pubblica i suoi post (foto, risultati), che gli altri commentano." },
];

// Interruttore del coach, atleta per atleta (Nave 7/12): chi è iscritto al canale dello studio.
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
        La community è il canale {studio ? <>di <strong>{studio.name}</strong></> : "del tuo studio"}: pubblicate tu, gli altri coach dello studio
        e gli atleti a cui lo permetti. Ogni post arriva a tutti gli iscritti, che possono commentarlo. Puoi fissare o togliere qualsiasi post.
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
