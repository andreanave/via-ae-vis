import { useState } from "react";
import { Link } from "react-router-dom";
import { Archive, ArchiveRestore, ChevronRight, Combine, CopyPlus, Pencil, PlayCircle, Trash2 } from "lucide-react";
import Menu from "../../ui/Menu.jsx";
import MuscleFigure from "../../ui/MuscleFigure.jsx";
import { equipmentOf, missingInfo } from "../../lib/exerciseCatalog.js";
import { videoInfo } from "../../lib/exerciseVideo.js";
import { equipmentLabel, needsOf } from "../../lib/gymEquipment.js";
import { VideoButton } from "./ExerciseVideo.jsx";

const NAMES = { video: "il video", istruzioni: "le istruzioni", "gruppo muscolare": "il gruppo muscolare" };
const FEW = 6; // atleti mostrati subito
const inWords = list => (list.length > 1 ? `${list.slice(0, -1).join(", ")} e ${list.at(-1)}` : list[0]);

// Scheda di un esercizio del catalogo (Nave 24/12): prima si guarda, poi si modifica. Muscolo, video come lo vede
// l'atleta, istruzioni e chi lo sta facendo. usage: { athletes, programs }; null = non si sa (rete o database vecchio).
export default function ExerciseDetail({ ex, usage, readOnly, onEdit, onDuplicate, onMerge, onArchive, onDelete }) {
  const video = videoInfo(ex.video_url);
  const needs = needsOf(ex);
  const missing = missingInfo(ex).map(m => NAMES[m]);
  const [allPeople, setAllPeople] = useState(false);
  const athletes = usage?.athletes || [];
  // Schede in cui compare e che adesso nessuno usa: vecchie, in bozza o di atleti non più seguiti.
  const other = Math.max(0, (usage?.programs || 0) - athletes.length);
  const never = usage && usage.programs === 0;
  return (
    <div className="exd">
      {ex.archived_at && (
        <div className="notice exd-archived">
          <span>Archiviato: non compare quando scrivi una scheda.</span>
          {!readOnly && <button type="button" className="btn sm secondary" onClick={() => onArchive(false)}><ArchiveRestore size={16} strokeWidth={1.75} aria-hidden="true" />Ripristina</button>}
        </div>
      )}
      <div className="exd-hero">
        <MuscleFigure group={ex.muscle_group} size={76} title={ex.muscle_group ? `Muscolo principale: ${ex.muscle_group}` : undefined} />
        <dl>
          <div><dt>Muscolo</dt><dd>{ex.muscle_group || "Da scegliere"}</dd></div>
          <div><dt>Attrezzo</dt><dd>{equipmentOf(ex) || "Da scegliere"}</dd></div>
          <div><dt>In palestra serve</dt><dd>{needs === null ? "Da indicare" : needs.length ? needs.map(equipmentLabel).join(", ") : "Niente, si fa ovunque"}</dd></div>
          {ex.bodyweight && <div><dt>Carico</dt><dd>Solo il peso aggiunto</dd></div>}
        </dl>
      </div>

      {!readOnly && (
        <div className="exd-actions">
          <button type="button" className="btn" onClick={onEdit}><Pencil size={16} strokeWidth={1.75} aria-hidden="true" />Modifica</button>
          <Menu label="Altre azioni sull'esercizio" items={[
            { label: "Duplica", hint: "Per creare una variante", icon: CopyPlus, onSelect: onDuplicate },
            !ex.archived_at && { label: "Unisci a un altro…", hint: "Se è un doppione", icon: Combine, onSelect: onMerge },
            "-",
            ex.archived_at ? { label: "Ripristina", icon: ArchiveRestore, onSelect: () => onArchive(false) }
              : { label: "Archivia", hint: "Le schede che lo usano non cambiano", icon: Archive, onSelect: () => onArchive(true) },
            // Si elimina solo quello che nessuna scheda ha mai usato: per gli altri c'è l'archivio.
            never && { label: "Elimina", icon: Trash2, danger: true, onSelect: onDelete },
          ]} />
        </div>
      )}

      {video && (
        <VideoButton url={ex.video_url} name={ex.name} instructions={ex.instructions} className="exd-video" label={`Guarda il video di ${ex.name}`}>
          {video.thumb && <img src={video.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />}
          <span><PlayCircle size={22} strokeWidth={1.75} aria-hidden="true" />{video.embed || video.file ? "Guarda il video" : `Apri su ${video.site}`}</span>
        </VideoButton>
      )}
      {ex.instructions?.trim() && <><h3 className="ios-header">Istruzioni</h3><p className="pre exd-text">{ex.instructions}</p></>}
      {missing.length > 0 && !readOnly && (
        <button type="button" className="exd-missing" onClick={onEdit}>
          <span>{missing.length > 1 || missing[0] === NAMES.istruzioni ? "Mancano" : "Manca"} {inWords(missing)}</span><span className="exd-add">Aggiungi</span>
        </button>
      )}

      {usage && (
        <>
          <h3 className="ios-header">Chi lo fa adesso</h3>
          {athletes.length > 0 ? (
            <ul className="ios-group">
              {(allPeople ? athletes : athletes.slice(0, FEW)).map(a => (
                <li key={a.id}>
                  <Link className="ios-row" to={`/atleti/${a.id}?sezione=allenamento`}>
                    <span className="ios-label">{a.name}<small>{a.where.join(", ")}</small></span>
                    <ChevronRight size={18} strokeWidth={1.75} className="ios-chevron" aria-hidden="true" />
                  </Link>
                </li>
              ))}
              {!allPeople && athletes.length > FEW && <li><button type="button" className="ios-row accent" onClick={() => setAllPeople(true)}>Mostra tutti e {athletes.length}</button></li>}
            </ul>
          ) : <p className="muted exd-none">{never ? "Nessuno: non è mai stato messo in una scheda." : "Nessun atleta, in questo momento."}</p>}
          {other > 0 && <p className="muted exd-none">{athletes.length ? "È anche in" : "È in"} {other === 1 ? "un'altra scheda" : `altre ${other} schede`}, tra vecchie e bozze.</p>}
        </>
      )}
    </div>
  );
}
