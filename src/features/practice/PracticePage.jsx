import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import "../../styles/metodo-2212.css";
import Band from "../../ui/Band.jsx";
import { useActor } from "../../lib/assist.jsx";
import { confirmLeave } from "../../lib/unsavedGuard.jsx";
import IntakeFormEditor from "../onboarding/IntakeFormEditor.jsx";
import BrandEditor from "./BrandEditor.jsx";
import PracticeEditor from "./PracticeEditor.jsx";
import ControllerForm from "../privacy/ControllerForm.jsx";
import { Block, Choice } from "./fields.jsx";
import { loadMyStudio } from "./practiceApi.js";

const SECTIONS = [["aspetto", "Aspetto"], ["allenamento", "Allenamento"], ["alimentazione", "Nutrizione"], ["questionario", "Questionario"], ["privacy", "Privacy"]];

// «Il mio metodo» (Nave 21/12): la base dell'app è uguale per tutti, qui ogni studio e ogni coach la adatta.
export default function PracticePage() {
  const actor = useActor();
  const [params, setParams] = useSearchParams();
  const section = SECTIONS.some(([k]) => k === params.get("sez")) ? params.get("sez") : "allenamento";
  const [studio, setStudio] = useState(undefined);
  const [scope, setScope] = useState(null); // "studio" | "coach": il titolare scrive di solito per tutto lo studio
  const load = useCallback(() => loadMyStudio(actor.id).then(s => { setStudio(s); setScope(v => v || (s?.owner ? "studio" : "coach")); })
    .catch(() => setStudio(null)), [actor.id]);
  useEffect(() => { setStudio(undefined); setScope(null); load(); }, [load]);
  const readOnly = actor.assisting;
  const go = async key => { if (key !== section && await confirmLeave()) setParams({ sez: key }, { replace: true }); };
  const changeScope = async key => { if (key !== scope && await confirmLeave()) setScope(key); };
  const area = { allenamento: "training", alimentazione: "nutrition" }[section];

  return (
    <section className="hf-page hf-flow pm-page">
      <Band eyebrow={studio?.brand_name || studio?.name || "Impostazioni"} title="Il mio metodo"
        sub="Parti dalla base dell'app e cambia solo quello che fai in modo diverso. Vale per i tuoi atleti, non per quelli degli altri studi." />
      <div className="pm-bar">
        <div className="pm-tabs"><Choice label="Sezione" value={section} options={SECTIONS} onChange={go} /></div>
        {area && studio?.owner && (
          <div className="pm-scope">
            <Choice label="Per chi valgono" value={scope} onChange={changeScope} options={[["studio", "Tutto lo studio"], ["coach", "Solo i miei atleti"]]} />
          </div>
        )}
      </div>
      {studio === undefined ? <p className="muted">Caricamento…</p> : (
        <>
          {area && (scope === "studio"
            ? <PracticeEditor key={`studio-${area}`} studioId={studio.id} area={area} readOnly={readOnly} />
            : <PracticeEditor key={`coach-${area}`} studioId={studio?.id} coachId={actor.id} area={area} readOnly={readOnly} />)}
          {section === "aspetto" && (studio?.owner
            ? <BrandEditor key={studio.id} studio={studio} readOnly={readOnly} onSaved={load} />
            : <div className="notice">{studio
              ? "Nome, logo e colore sono dello studio: si cambiano dall'account del titolare."
              : "Nome, logo e colore si impostano sullo studio, e il tuo account non ne ha ancora uno. Chiedi all'amministratore dell'app di crearlo."}</div>)}
          {section === "privacy" && (studio?.owner
            ? <Block title="Chi risponde dei dati degli atleti" foot="Titolare dei dati è lo studio. Queste righe compaiono nell'informativa che ogni atleta legge prima di dare il consenso. Per gli atleti con meno di 18 anni lo studio si prende la responsabilità e si accorda con i genitori.">
                <div className="hf-card"><ControllerForm studioId={studio.id} readOnly={readOnly} /></div></Block>
            : <div className="notice">Il titolare dei dati degli atleti è lo studio: i suoi dati li scrive l'account del titolare.</div>)}
          {section === "questionario" && <IntakeFormEditor professionalId={actor.id} readOnly={readOnly} />}
        </>
      )}
    </section>
  );
}
