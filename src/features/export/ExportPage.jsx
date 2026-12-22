import { useState } from "react";
import { useActor } from "../../lib/assist.jsx";
import { nameWithNickname } from "../../lib/format.js";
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
      <Band back={{ to: "/", label: "Indietro", fromAnywhere: true }} eyebrow="Impostazioni" title="Esporta i tuoi dati" />
      <div className="hf-cards">
        <ExportPanel mode="self" athleteIds={[actor.id]} label={actor.nickname || actor.fullName || "i-miei-dati"} me={actor.id} />
      </div>
    </section>
  );
}

// Coach (Nave 13/12): tutti gli atleti oppure solo quelli scelti, anche uno solo, con il periodo che vuoi.
function CoachExport({ actor }) {
  const { athletes, error } = useCoachAthletes(actor.id);
  const [who, setWho] = useState("all"); // all | pick
  const [picked, setPicked] = useState([]);
  const list = (athletes || []).filter(a => a.pauseState !== "archived" || picked.includes(a.id));
  const chosen = who === "all" ? (athletes || []) : (athletes || []).filter(a => picked.includes(a.id));
  const one = chosen.length === 1 ? chosen[0] : null;
  const toggle = id => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));
  return (
    <section className="hf-page export-page">
      <Band eyebrow={athletes ? `${athletes.length} ${athletes.length === 1 ? "atleta" : "atleti"}` : "Atleti"} title="Esporta in Excel"
        sub="Tutti i tuoi atleti, solo quelli che scegli o uno solo, con il periodo che vuoi." />
      <div className="hf-cards">
        {error && <div className="notice error">{error}</div>}
        {athletes === null && <p className="muted">Caricamento…</p>}
        {athletes?.length === 0 && <p className="muted">Nessun atleta da esportare.</p>}
        {athletes?.length > 0 && (
          <>
            <div className="hf-card stack" style={{ gap: "0.5rem" }}>
              <h3 className="ios-header" style={{ margin: 0 }}>Atleti</h3>
              <div className="seg" role="radiogroup" aria-label="Quali atleti">
                <button type="button" role="radio" className="seg-btn" aria-checked={who === "all"} aria-selected={who === "all"} onClick={() => setWho("all")}>Tutti · {athletes.length}</button>
                <button type="button" role="radio" className="seg-btn" aria-checked={who === "pick"} aria-selected={who === "pick"} onClick={() => setWho("pick")}>Scegli{picked.length ? ` · ${picked.length}` : ""}</button>
              </div>
              {who === "pick" && (
                <ul className="ios-group export-pick">
                  {list.map(a => (
                    <li key={a.id}><label className="ios-row"><span className="ios-label">{nameWithNickname(a.full_name, a.nickname) || "Atleta"}</span>
                      <input type="checkbox" className="check" checked={picked.includes(a.id)} onChange={() => toggle(a.id)} /></label></li>
                  ))}
                </ul>
              )}
            </div>
            {chosen.length === 0 ? <p className="muted">Scegli almeno un atleta.</p> : (
              <ExportPanel key={chosen.map(a => a.id).join()} mode={one ? "athlete" : "all"} athleteIds={chosen.map(a => a.id)}
                label={one ? (one.nickname || one.full_name) : "atleti"}
                names={Object.fromEntries(chosen.map(a => [a.id, a.full_name]))}
                modules={[...new Set(chosen.flatMap(a => a.modules || []))]} />
            )}
          </>
        )}
      </div>
    </section>
  );
}
