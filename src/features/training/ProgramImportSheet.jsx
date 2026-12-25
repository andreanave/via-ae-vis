import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, FileText, ImageIcon, Sparkles } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { aiReadReason, readWithAi } from "../../lib/aiRead.js";
import { exerciseSummary } from "../../lib/programEdit.js";
import { AREAS } from "../../lib/exerciseCatalog.js";
import { linkExercises, newExercises, redactProgramText, startChoices, toSessions } from "../../lib/programImport.js";
import { addExercises, emptyExercise } from "./trainingApi.js";
import "../../styles/ia-chiedi-2112.css";

// Esercizi letti che in libreria non ci sono (Nave 24/12: «dovrebbe chiedermi se voglio aggiungerli e quali»).
// Con un nome simile già presente si chiede se è lo stesso, così non nascono doppioni.
function MissingExercises({ missing, choices, setChoices, groups, setGroups, disabled }) {
  const pick = (key, value) => setChoices(c => ({ ...c, [key]: c[key] === value ? "" : value }));
  const adding = missing.filter(m => choices[m.key] === "add").length;
  const plain = missing.filter(m => !m.similar.length);
  const all = plain.length > 0 && plain.every(m => choices[m.key] === "add");
  return (
    <section className="imp-new" aria-labelledby="imp-new-h">
      <div className="imp-new-head">
        <h3 id="imp-new-h">Aggiungo questi alla libreria?</h3>
        {plain.length > 1 && <button type="button" className="btn link" disabled={disabled} onClick={() => setChoices(c => ({ ...c, ...Object.fromEntries(plain.map(m => [m.key, all ? "" : "add"])) }))}>{all ? "Nessuno" : "Tutti"}</button>}
      </div>
      <p className="muted">{missing.length === 1 ? "Un esercizio della scheda non c'è ancora." : `${missing.length} esercizi della scheda non ci sono ancora.`} Quelli che non aggiungi restano nella scheda solo con il nome.</p>
      <ul>
        {missing.map(m => {
          const choice = choices[m.key], add = choice === "add";
          return (
            <li key={m.key}>
              <button type="button" role="checkbox" aria-checked={add} className="imp-check" disabled={disabled} onClick={() => pick(m.key, "add")}>
                <span className="imp-box" aria-hidden="true">{add && <Check size={16} strokeWidth={2.5} />}</span>
                <span><strong>{m.name}</strong><small>{add ? "Lo aggiungo come nuovo" : choice ? "Uso quello che hai già" : m.similar.length ? "Forse c'è già con un altro nome" : "Resta solo in questa scheda"}</small></span>
              </button>
              {m.similar.length > 0 && !add && (
                <div className="imp-same" role="group" aria-label={`${m.name} è uno di questi?`}>
                  {m.similar.map(ex => <button key={ex.id} type="button" className="chip" aria-pressed={choice === ex.id} disabled={disabled} onClick={() => pick(m.key, ex.id)}>È «{ex.name}»</button>)}
                </div>
              )}
              {add && (
                <label className="imp-group"><span>Gruppo</span>
                  <select className="input" aria-label={`Gruppo muscolare di ${m.name}`} value={groups[m.key] ?? m.muscle_group ?? ""} disabled={disabled} onChange={e => setGroups(g => ({ ...g, [m.key]: e.target.value }))}>
                    <option value="">Da scegliere</option>
                    {AREAS.map(a => <optgroup key={a.name} label={a.name}>{a.groups.map(g => <option key={g} value={g}>{g}</option>)}</optgroup>)}
                  </select></label>
              )}
            </li>
          );
        })}
      </ul>
      <p className="sr-only" role="status">{adding} da aggiungere</p>
    </section>
  );
}

// «Compila da foto o testo» (Nave 21/12): il coach porta nell'app una scheda che ha già, da foto, PDF o testo incollato.
// L'IA trascrive, il coach controlla l'anteprima e la usa come bozza nuova: la scheda aperta non si tocca.
export default function ProgramImportSheet({ open, onClose, catalog, ownerId, athleteName, bodyweightOf, onUse }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [choices, setChoices] = useState({});
  const [groups, setGroups] = useState({});
  const photos = useRef(null);
  const pdf = useRef(null);
  useEffect(() => { if (open) { setText(""); setError(""); setResult(null); } }, [open]);

  const run = async (files, raw = "") => {
    setBusy(true); setError("");
    try {
      const res = await readWithAi("program", files, { text: redactProgramText(raw, athleteName) });
      if (res?.error) { setError(res.message || aiReadReason(res.reason)); return; }
      if (!res.program?.readable) { setError("Non trovo una scheda con gli esercizi. Prova con una foto più nitida o incolla il testo."); return; }
      const read = toSessions(res.program, catalog, emptyExercise, bodyweightOf);
      setChoices(startChoices(read.missing)); setGroups({}); setResult(read);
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

  // Prima la libreria, poi la bozza: se gli esercizi non si salvano si resta qui e si può riprovare.
  const adding = result ? newExercises(result.missing, choices, groups, ownerId) : [];
  const use = async () => {
    setBusy(true); setError("");
    try {
      const added = await addExercises(adding);
      onUse({ name: result.name, sessions: linkExercises(result, choices, catalog, added, bodyweightOf), added });
    } catch { setError("Non riesco ad aggiungere gli esercizi alla libreria. Controlla la connessione e riprova."); } finally { setBusy(false); }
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
              <span className="ios-label">Da foto o screenshot<small>Fino a 4 immagini. Copri nome e dati personali.</small></span>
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
          <p className="imp-lead">{result.missing.length ? `${result.matched} esercizi su ${result.total} sono già nella tua libreria.` : "Tutti gli esercizi sono già nella tua libreria."}</p>
          {result.missing.length > 0 && <MissingExercises missing={result.missing} choices={choices} setChoices={setChoices} groups={groups} setGroups={setGroups} disabled={busy} />}
          {result.sessions.map(s => (
            <section key={s.id}>
              <h3 className="ios-header">{s.name}</h3>
              <ul className="ios-group">
                {s.exercises.map(e => (
                  <li key={e.id} className="ios-row">
                    <span className="ios-label">{e.group_label ? `${e.group_label} · ` : ""}{e.name}<small>{exerciseSummary(e)}{e.notes ? ` · ${e.notes}` : ""}</small>
                      {result.renamed[e.id] && <small>Nella scheda: «{result.renamed[e.id]}»</small>}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {error && <p className="error" role="alert">{error}</p>}
          <div className="sheet-cta">
            <button type="button" className="btn secondary" disabled={busy} onClick={() => { setResult(null); setError(""); }}>Indietro</button>
            <button type="button" className="btn" disabled={busy} onClick={use}>{busy ? "Salvo…" : adding.length ? `Aggiungi ${adding.length} e crea la bozza` : "Crea la bozza"}</button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
