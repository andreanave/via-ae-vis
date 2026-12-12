import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useActor } from "../../lib/assist.jsx";
import Chat from "./Chat.jsx";
import AthleteAside from "./AthleteAside.jsx";

const WIDE = "(min-width: 1200px)";
const useWide = () => {
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia?.(WIDE).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(WIDE);
    if (!mq) return undefined;
    const on = () => setWide(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
};

// Chat a tutta pagina. Per il coach su PC (Nave 11/12) accanto ci sono i dati dell'atleta: ultimo check-in,
// peso, ultima seduta e note private. Su telefono resta la chat da sola.
export default function ChatRoute() {
  const { linkId } = useParams();
  const actor = useActor();
  const wide = useWide();
  const isProfessional = actor.role === "professional";
  if (!wide || !isProfessional) return <Chat />;
  return (
    <div className="chat-split">
      <Chat />
      <AthleteAside linkId={linkId} professionalId={actor.id} readOnly={actor.assisting} />
    </div>
  );
}
