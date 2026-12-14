import { useEffect, useRef, useState } from "react";
import { Camera, Sparkles } from "lucide-react";
import { NUTRIENTS } from "../../lib/foodMath.js";
import { uploadLabelPhoto } from "../../lib/labelPhoto.js";
import { aiReadReason, aiToolsStatus, readWithAi } from "../../lib/aiRead.js";
import { SoonAiButton } from "../../ui/SoonAi.jsx";

// Foto della tabella nutrizionale. Con la foto e tutte le cifre leggibili il prodotto è approvato subito;
// se qualche cifra non si legge resta da verificare per il master.
// Con l'IA accesa (ai_access.label) «Compila i valori dalla foto» trascrive i valori per 100 g: la persona li controlla.
export default function LabelPhotoField({ path, onPath, unreadable, onUnreadable, onValues }) {
  const [preview, setPreview] = useState("");
  const [state, setState] = useState("");
  const [ai, setAi] = useState(null);
  const [reading, setReading] = useState(false);
  const [aiNote, setAiNote] = useState(null);
  const photoFile = useRef(null);

  useEffect(() => { if (onValues) aiToolsStatus().then(setAi); }, [onValues]);

  const fill = async () => {
    if (!photoFile.current || reading) return;
    setReading(true); setAiNote(null);
    const res = await readWithAi("label", [photoFile.current]);
    setReading(false);
    if (res?.error) { setAiNote({ error: true, text: res.message || aiReadReason(res.reason) }); return; }
    const l = res.label;
    if (!l?.readable) { setAiNote({ error: true, text: "Nella foto non leggo una tabella nutrizionale: rifalla più da vicino e dritta." }); return; }
    onValues(l);
    onUnreadable(l.unreadable.filter(k => NUTRIENTS.some(n => n.key === k)));
    const left = res.limit ? ` Letture di oggi: ${res.used} su ${res.limit}.` : "";
    setAiNote({ text: `Valori copiati dalla foto${l.warnings.includes("energy_mismatch") ? ", ma l'energia non torna con i macro" : ""}: confrontali con l'etichetta prima di salvare.${left}` });
  };

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const pick = async e => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    fileRef(file);
    setPreview(URL.createObjectURL(file));
    setState("uploading");
    onPath("");
    try {
      onPath(await uploadLabelPhoto(file));
      setState("");
    } catch {
      setState("error");
    }
  };

  function fileRef(f) { photoFile.current = f; setAiNote(null); }
  const toggle = key => onUnreadable(unreadable.includes(key) ? unreadable.filter(k => k !== key) : [...unreadable, key]);

  return (
    <div className="label-photo">
      <span className="label">Foto dell'etichetta (facoltativa)</span>
      {preview && <img src={preview} alt="Etichetta fotografata" />}
      <label className="btn secondary file-btn">
        <Camera aria-hidden="true" />
        {preview ? "Rifai la foto" : "Fotografa la tabella nutrizionale"}
        <input type="file" accept="image/*" capture="environment" onChange={pick} aria-label="Fotografa la tabella nutrizionale" />
      </label>
      {state === "uploading" && <p className="muted hint">Carico la foto…</p>}
      {state === "error" && <div className="notice error" role="alert">La foto non è stata caricata. Riprova.</div>}
      {path && (
        <>
          {ai?.label_ok ? (
            <button type="button" className="btn secondary" onClick={fill} disabled={reading || !photoFile.current}>
              <Sparkles size={16} strokeWidth={1.75} aria-hidden="true" />{reading ? "Leggo l'etichetta…" : "Compila i valori dalla foto"}
            </button>
          ) : <SoonAiButton>Compila i valori dalla foto</SoonAiButton>}
          {aiNote && <div className={`notice${aiNote.error ? " error" : ""}`} role={aiNote.error ? "alert" : "status"}>{aiNote.text}</div>}
          <span className="muted hint">C'è qualche valore che non si legge nella foto?</span>
          <div className="chips" role="group" aria-label="Valori illeggibili">
            {NUTRIENTS.map(({ key, label }) => (
              <button key={key} type="button" className="chip" aria-pressed={unreadable.includes(key)} onClick={() => toggle(key)}>
                {label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
