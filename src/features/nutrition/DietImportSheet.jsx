import { useEffect, useRef, useState } from "react";
import { FileUp, ImageIcon } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { aiToolsStatus } from "../../lib/aiRead.js";
import { DIET_ACCEPT, readDietSource } from "../../lib/diet/dietFile.js";
import { dietAi } from "./dietAi.js";

const isImage = f => f.type.startsWith("image/");

// «Importa la dieta» (Nave 24/12): Excel, Word, PDF, foto o testo. Testi neutri: può caricarla un coach o una persona da sola.
// onRead riceve { plan, file, images, text, by } da passare a DietReview, che chiede conferma dei punti dubbi.
export default function DietImportSheet({ open, onClose, onRead, athleteName = "" }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const [ai, setAi] = useState(false);
  const pick = useRef(null);
  const photos = useRef(null);
  const turn = useRef(0); // chiudere la finestra annulla la lettura in corso
  useEffect(() => {
    if (!open) return undefined;
    setText(""); setError(""); setBusy(false); setOver(false);
    let on = true;
    aiToolsStatus().then(s => { if (on) setAi(Boolean(s.diet_ok)); });
    return () => { on = false; turn.current += 1; };
  }, [open]);

  const read = async (files, raw = "") => {
    if (busy) return;
    const mine = ++turn.current;
    setBusy(true); setError("");
    try {
      const result = await readDietSource({ files, text: raw, ai: ai ? dietAi : null, fullName: athleteName });
      if (mine === turn.current) onRead(result);
    } catch (e) {
      if (mine === turn.current) setError(e.message || "Non riesco a leggere il file.");
    } finally { if (mine === turn.current) setBusy(false); }
  };
  const chosen = e => { const files = [...(e.target.files || [])]; e.target.value = ""; if (files.length) read(files); };
  const drop = e => { e.preventDefault(); setOver(false); const files = [...e.dataTransfer.files]; if (files.length) read(files); };

  return (
    <Sheet open={open} onClose={onClose} title="Importa la dieta" wide>
      <div className="ios-form diet-import">
        <input ref={pick} type="file" accept={ai ? DIET_ACCEPT : DIET_ACCEPT.replace(",image/*", "")} multiple={ai} hidden onChange={chosen} />
        <input ref={photos} type="file" accept="image/*" multiple hidden onChange={chosen} />
        <button type="button" className={`diet-drop${over ? " over" : ""}`} disabled={busy} onClick={() => pick.current?.click()}
          onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
          <FileUp size={24} strokeWidth={1.75} aria-hidden="true" />
          <strong>{busy ? "Leggo la dieta…" : "Scegli un file"}</strong>
          <span>Excel, Word, PDF (anche di Fiber) o testo<span className="diet-mouse">. Puoi anche trascinarlo qui</span></span>
        </button>
        {ai ? (
          <button type="button" className="btn secondary block" disabled={busy} onClick={() => photos.current?.click()}>
            <ImageIcon size={18} strokeWidth={1.75} aria-hidden="true" />Da foto, anche scritta a mano
          </button>
        ) : <p className="ios-foot">Foto e schede scritte a mano non si leggono ancora: per ora copia il testo qui sotto.</p>}
        <label className="field"><span>Oppure incolla il testo</span>
          <textarea className="input ios-area" rows={7} maxLength={20000} value={text} disabled={busy} onChange={e => setText(e.target.value)}
            placeholder={"Colazione\n200 g di yogurt greco\n40 g di avena oppure 4 fette biscottate\nPranzo\n80 g di riso, 150 g di pollo…"} /></label>
        {error && <p className="notice error" role="alert">{error}</p>}
        <button type="button" className="btn block" disabled={busy || text.trim().length < 10} onClick={() => read([], text)}>Leggi il testo</button>
        <p className="ios-foot" role="status">
          {busy && ai ? "Per una settimana intera può volerci un minuto o due."
            : `Se qualcosa non è chiaro ti chiedo conferma, e niente si attiva da solo. ${ai ? "Foto e file difficili li legge l'IA, senza il nome: copri i dati personali nelle foto." : "Il file si legge su questo dispositivo."}`}
        </p>
      </div>
    </Sheet>
  );
}
