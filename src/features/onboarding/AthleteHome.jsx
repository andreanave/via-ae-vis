import { useEffect, useState } from "react";
import { useActor } from "../../lib/assist.jsx";
import { callName } from "../../lib/format.js";
import TodayHome from "../athlete/TodayHome.jsx";
import AthleteSetup from "./AthleteSetup.jsx";
import { loadOpenSetups, loadSetup } from "./setupApi.js";
import { isSolo } from "../../lib/soloState.js";

// Home dell'atleta: finché un coach non ha chiuso l'avvio mostra la schermata di primo avvio, poi quella di sempre.
export default function AthleteHome() {
  const actor = useActor();
  const [state, setState] = useState(undefined);

  useEffect(() => {
    let active = true;
    // Chi usava già l'app da solo non riparte da capo: resta sulla sua giornata, la scheda per il coach è nel riquadro in cima.
    if (isSolo()) { setState(null); return undefined; }
    (async () => {
      const links = await loadOpenSetups(actor.id);
      if (!links.length) return null;
      const link = links[0];
      const setup = await loadSetup(actor.id, link.professional?.id, { asAthlete: true });
      return { link, setup };
    })().then(s => active && setState(s)).catch(() => active && setState(null));
    return () => { active = false; };
  }, [actor.id]);

  if (state === undefined) return <p className="muted center">Caricamento…</p>;
  if (!state) return <TodayHome />;
  const name = callName(actor.fullName, actor.nickname);
  return <AthleteSetup name={name} link={state.link} setup={state.setup} athleteId={actor.id} />;
}
