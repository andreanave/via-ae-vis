import Band from "../../ui/Band.jsx";
import { useActor } from "../../lib/assist.jsx";
import CheckinSettingsEditor from "../checkin/CheckinSettingsEditor.jsx";
import NutritionPanel from "../nutrition/NutritionPanel.jsx";
import ProgramEditor from "../training/ProgramEditor.jsx";

// Le schermate con cui un atleta autonomo gestisce da sé scheda, dieta e domande: gli stessi editor del coach, sui propri dati.
export const SoloProgramPage = () => <ProgramEditor />;

export function SoloDietPage() {
  const actor = useActor();
  return (
    <section className="hf-page hf-flow solo-page">
      <Band back={{ to: "/alimentazione", label: "Nutrizione" }} eyebrow="Nutrizione" title="La mia dieta" sub="Il piano del tuo nutrizionista, da PDF, Excel, Word o testo." />
      <NutritionPanel athleteId={actor.id} actorId={actor.id} readOnly={actor.assisting} />
    </section>
  );
}

export function SoloQuestionsPage() {
  const actor = useActor();
  return (
    <section className="hf-page hf-flow solo-page">
      <Band back={{ to: "/report", label: "Report" }} eyebrow="Report" title="Domande del report" sub="Scegli cosa segnare la mattina, la sera e a fine settimana." />
      <CheckinSettingsEditor athleteId={actor.id} readOnly={actor.assisting} />
    </section>
  );
}
