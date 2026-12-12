import { useActor } from "../../lib/assist.jsx";
import Band from "../../ui/Band.jsx";
import ExportPanel from "./ExportPanel.jsx";
import { useCoachAthletes } from "../coach/AthleteList.jsx";

// Atleta: «Esporta i tuoi dati» (Nave 11/12, GDPR prima degli atleti veri), dalle impostazioni del menu.
// Tutti i fogli, anche delle sezioni che il coach ha spento: i dati di prima restano suoi.
// Coach: un solo file Excel con tutti i suoi atleti, un foglio per argomento (per un atleta solo: Esporta nella sua scheda).
export default function ExportPage() {
  const actor = useActor();
  const isProfessional = actor.role === "professional" || actor.isMaster;
  if (isProfessional) return <CoachExport actor={actor} />;
  return (
    <section className="hf-page export-page">
      <Band back={{ to: "/", label: "Indietro" }} eyebrow="Impostazioni" title="Esporta i tuoi dati" />
      <div className="hf-cards">
        <ExportPanel mode="self" athleteIds={[actor.id]} label={actor.nickname || actor.fullName || "i-miei-dati"} me={actor.id} />
      </div>
    </section>
  );
}

function CoachExport({ actor }) {
  const { athletes, error } = useCoachAthletes(actor.id);
  return (
    <section className="hf-page export-page">
      <Band eyebrow={athletes ? `${athletes.length} ${athletes.length === 1 ? "atleta" : "atleti"}` : "Atleti"} title="Esporta in Excel"
        sub="Per un atleta solo apri la sua scheda e tocca Esporta." />
      <div className="hf-cards">
        {error && <div className="notice error">{error}</div>}
        {athletes === null && <p className="muted">Caricamento…</p>}
        {athletes?.length === 0 && <p className="muted">Nessun atleta da esportare.</p>}
        {athletes?.length > 0 && (
          <ExportPanel mode="all" athleteIds={athletes.map(a => a.id)} label="atleti"
            names={Object.fromEntries(athletes.map(a => [a.id, a.full_name]))}
            modules={[...new Set(athletes.flatMap(a => a.modules || []))]} />
        )}
      </div>
    </section>
  );
}
