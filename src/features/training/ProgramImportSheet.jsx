import { useEffect, useRef, useState } from "react";
import { ChevronRight, FileText, ImageIcon, Sparkles } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { aiReadReason, readWithAi } from "../../lib/aiRead.js";
import { exerciseSummary } from "../../lib/programEdit.js";
import { redactProgramText, toSessions } from "../../lib/programImport.js";
import { emptyExercise } from "./trainingApi.js";
import { isSolo } from "../../lib/soloState.js";

// «Compila da foto o testo» (Nave 21/12): il coach porta nell'app una scheda che ha già, da foto, PDF o testo incollato.
// L'IA trascrive, il coach controlla l'anteprima e la usa come bozza nuova: la scheda aperta non si tocca.
export default function ProgramImportSheet({ open, onClose, catalog, athleteName, bodyweightOf, onUse }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const photos = useRef(null);
  const pdf = useRef(null);
  useEffect(() => { if (open) { setText(""); setError(""); setResult(null); } }, [open]);

  const run = async (files, raw = "") => {
    setBusy(true); setError("");
    try {
      const res = await readWithAi("program", files, { text: redactProgramText(raw, athleteName) });
      if (res?.error) { setError(res.message || aiReadReason(res.reason)); return; }
      if (!res.program?.readable) { setError("Non trovo una scheda con gli esercizi. Prova con una foto più nitida o incolla il testo."); return; }
      setResult(toSessions(res.program, catalog, emptyExercise, bodyweightOf));
    } finally {
      setBusy(false);
      if (photos.current) photos.current.value = "";
      if (pdf.current) pdf.current.value = "";
    }
  };
  // Il PDF si legge nel computer o nel telefono: parte solo il testo, senza il nome dell'atleta.
  const readPdf = async file => {
    if (!file) return;
    setBusy(true); setError("");
    try {
      const { extractPdfPages } = await import("../../lib/fiber/pdfLines.js");
      const { pages } = await extractPdfPages(file, { maxPages: 12, notPdf: "Scegli un file PDF." });
      const all = pages.flatMap(p => p.lines).join("\n");
      if (all.length < 40) { setError("Questo PDF è una scansione: fai uno screenshot delle pagine e usa «Da foto»."); return; }
      if (all.length > 12000) { setError("Il PDF è lungo: copia qui sopra solo la parte con la scheda."); return; }
      await run([], all);
    } catch (e) { setError(e.message || "Non riesco a leggere il PDF."); } finally { setBusy(false); }
  };

  return (
    <Sheet open={open} onClose={onClose} title={result ? "Controlla la scheda" : "Compila da foto o testo"} wide>
      {!result ? (
        <div className="ios-form ai-import">
          <label className="field"><span>Testo della scheda</span>
            <textarea className="input ios-area" rows={7} maxLength={12000} value={text} disabled={busy} onChange={e => setText(e.target.value)}
              placeholder={"Upper 1\nPanca piana manubri 3x8-10 RIR 2 rec 2'\nLat machine 3x10-12…"} /></label>
          {error && <p className="error" role="alert">{error}</p>}
          <button type="button" className="btn block" disabled={busy || text.trim().length < 20} onClick={() => run([], text)}>
            <Sparkles size={18} strokeWidth={1.75} aria-hidden="true" />{busy ? "Leggo la scheda…" : "Leggi il testo"}
          </button>
          <input ref={photos} type="file" accept="image/*" multiple hidden onChange={e => { const f = [...(e.target.files || [])]; if (f.length) run(f); }} />
          <input ref={pdf} type="file" accept="application/pdf,.pdf" hidden onChange={e => readPdf(e.target.files?.[0])} />
          <div className="ios-group">
            <button type="button" className="ios-row" disabled={busy} onClick={() => photos.current?.click()}>
              <ImageIcon size={18} strokeWidth={2} aria-hidden="true" />
              <span className="ios-label">Da foto o screenshot<small>Fino a 4 immagini. Copri nome e dati personali{isSolo() ? "" : " dell'atleta"}.</small></span>
              <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />
            </button>
            <button type="button" className="ios-row" disabled={busy} onClick={() => pdf.current?.click()}>
              <FileText size={18} strokeWidth={2} aria-hidden="true" />
              <span className="ios-label">Da un PDF<small>Con il testo selezionabile</small></span>
              <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />
            </button>
          </div>
          <p className="ios-foot" role="status">{busy ? "Per una scheda di 4 o 5 sedute può volerci un minuto o due." : "Diventa una bozza nuova: la scheda in uso adesso non cambia."}</p>
        </div>
      ) : (
        <div className="ios-form ai-import">
          <p className="ios-foot">{result.matched} esercizi su {result.total} trovati nella tua libreria. Gli altri restano con il nome letto: li abbini dall'editor con «Cambia esercizio».</p>
          {result.sessions.map(s => (
            <section key={s.id}>
              <h3 className="ios-header">{s.name}</h3>
              <ul className="ios-group">
                {s.exercises.map(e => (
                  <li key={e.id} className="ios-row">
                    <span className="ios-label">{e.group_label ? `${e.group_label} · ` : ""}{e.name}<small>{exerciseSummary(e)}{e.notes ? ` · ${e.notes}` : ""}</small></span>
                    {!e.exercise_id && <span className="status-chip draft">Non in libreria</span>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <div className="sheet-cta">
            <button type="button" className="btn secondary" onClick={() => setResult(null)}>Indietro</button>
            <button type="button" className="btn" onClick={() => onUse(result)}>Usa come bozza</button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
