import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Eye, FileDown, FileUp, ListChecks, Plus, RotateCcw, Trash2 } from "lucide-react";
import "../../styles/questionario-2412.css";
import ConfirmSheet from "../../ui/ConfirmSheet.jsx";
import Menu from "../../ui/Menu.jsx";
import useReorder from "../../ui/useReorder.js";
import { BASE_FORM, FULL_FORM, questionsOf } from "../../lib/intake.js";
import { addQuestion, cleanForm, duplicateQuestion, moveItem, moveQuestion, moveToSection, removeQuestion, removeSection, updateQuestion } from "../../lib/intakeEdit.js";
import { formSheet } from "../../lib/intakeImport.js";
import { useUnsavedGuard } from "../../lib/unsavedGuard.jsx";
import { buildXlsx, saveFile } from "../../lib/xlsx.js";
import IntakeImportSheet from "./IntakeImportSheet.jsx";
import IntakePreview from "./IntakePreview.jsx";
import IntakeQuestion from "./IntakeQuestion.jsx";
import { loadDefaultForm, saveDefaultForm } from "./setupApi.js";

const count = n => `${n} ${n === 1 ? "domanda" : "domande"}`;

// Il coach cambia il suo questionario base: vale per tutti i nuovi atleti. Chi l'ha già ricevuto tiene la sua copia.
// Rifatto il 24/12 (Nave): sezioni a sinistra, domande in righe compatte che si aprono una alla volta, carica da file.
export default function IntakeFormEditor({ professionalId, readOnly, onSaved }) {
  const [form, setForm] = useState(null);
  const [state, setState] = useState("idle"); // idle | loadError | dirty | saving | saved | error
  const [section, setSection] = useState(0);
  const [openKey, setOpenKey] = useState(null);
  const [undo, setUndo] = useState(null);     // { form, text }: l'ultima cosa tolta o caricata si può rimettere
  const [sheet, setSheet] = useState(null);   // import | preview | base | full
  const [problem, setProblem] = useState(null);
  const tabs = useRef(null);

  const load = useCallback(() => { setState("idle"); loadDefaultForm(professionalId).then(setForm).catch(() => setState("loadError")); }, [professionalId]);
  useEffect(load, [load]);
  useUnsavedGuard(state === "dirty" || state === "error", "il questionario");
  const at = Math.min(section, Math.max(0, (form?.sections.length || 1) - 1));
  const current = form?.sections[at];
  const reorder = useReorder((from, to) => { if (to < (current?.questions.length || 0)) change(f => moveQuestion(f, at, from, to)); });
  // «Salvato» si legge e se ne va.
  useEffect(() => { if (state !== "saved") return undefined; const t = setTimeout(() => setState(v => (v === "saved" ? "idle" : v)), 4000); return () => clearTimeout(t); }, [state]);
  useEffect(() => {
    // La sezione aperta resta in vista nella striscia del telefono, senza spostare la pagina.
    const bar = tabs.current, tab = bar?.querySelector("[aria-current]");
    if (tab && bar.scrollWidth > bar.clientWidth) bar.scrollTo({ left: tab.offsetLeft - 16, behavior: "smooth" });
  }, [at]);

  if (!form) {
    return state === "loadError"
      ? <div className="notice error" role="alert">Non riesco a leggere il questionario. <button type="button" className="btn link" onClick={load}>Riprova</button></div>
      : <p className="muted">Caricamento…</p>;
  }

  function change(next, undoText = null) {
    setForm(next);
    setUndo(undoText ? { form, text: undoText } : null);
    setProblem(null); setState("dirty");
  }
  const go = i => { setSection(i); setOpenKey(null); };
  const setSectionPatch = patch => change(f => ({ ...f, sections: f.sections.map((s, k) => (k === at ? { ...s, ...patch } : s)) }));
  const add = () => { const { form: next, key } = addQuestion(form, at); change(next); setOpenKey(key); };
  const addSection = () => { change({ ...form, sections: [...form.sections, { title: "", questions: [] }] }); go(form.sections.length); };
  const moveSection = d => { change({ ...form, sections: moveItem(form.sections, at, at + d) }); setSection(at + d); };
  const showProblem = found => { setProblem(found); setSection(form.sections.findIndex(s => s.questions.some(x => x.key === found.key))); setOpenKey(found.key); };
  const save = async () => {
    const { form: clean, problem: found } = cleanForm(form);
    if (found) { showProblem(found); return; }
    setState("saving"); setProblem(null);
    try { const saved = await saveDefaultForm(professionalId, clean); setForm(saved); setUndo(null); setState("saved"); onSaved?.(saved); } catch { setState("error"); }
  };
  const download = () => { saveFile(buildXlsx([formSheet(form)], { title: form.name }), "questionario.xlsx").catch(() => {}); };
  const pending = ["dirty", "saving", "error"].includes(state);

  return (
    <div className="iq">
      <header className="iq-head">
        <label className="iq-name"><span>Nome del questionario</span>
          <input className="input" value={form.name} maxLength={80} readOnly={readOnly} onChange={e => change({ ...form, name: e.target.value })} /></label>
        <div className="iq-actions">
          {!readOnly && <button type="button" className="btn secondary" onClick={() => setSheet("import")}><FileUp size={18} strokeWidth={1.75} aria-hidden="true" />Carica da file</button>}
          <button type="button" className="btn ghost" onClick={() => setSheet("preview")}><Eye size={18} strokeWidth={1.75} aria-hidden="true" />Anteprima</button>
          <Menu label="Altre azioni sul questionario" items={[
            { label: "Scarica in Excel", icon: FileDown, onSelect: download },
            !readOnly && "-",
            !readOnly && { label: "Usa la scheda ridotta", hint: `${count(questionsOf(BASE_FORM).length)}, quella di partenza`, icon: RotateCcw, onSelect: () => setSheet("base") },
            !readOnly && { label: "Usa la scheda completa", hint: count(questionsOf(FULL_FORM).length), icon: ListChecks, onSelect: () => setSheet("full") },
          ]} />
        </div>
      </header>
      <p className="iq-lead">{count(questionsOf(form).length)}. Lo ricevono i nuovi atleti; chi l'ha già ricevuto tiene il suo, con le risposte date.</p>

      <div className="iq-layout">
        <nav className="iq-sections" aria-label="Sezioni del questionario" ref={tabs}>
          {form.sections.map((s, i) => (
            <button key={i} type="button" aria-current={i === at ? "true" : undefined} onClick={() => go(i)}>
              <span>{s.title || "Senza titolo"}</span><small>{s.questions.length}</small>
            </button>
          ))}
          {!readOnly && <button type="button" className="iq-new-section" onClick={addSection}><Plus size={16} aria-hidden="true" /><span>Sezione</span></button>}
        </nav>

        {current ? (
          <section className="iq-main" aria-label={current.title || "Sezione senza titolo"}>
            <div className="iq-title">
              <input className="input" aria-label="Titolo della sezione" placeholder="Titolo della sezione" value={current.title} maxLength={80} readOnly={readOnly} onChange={e => setSectionPatch({ title: e.target.value })} />
              {!readOnly && (
                <Menu label={`Altre azioni sulla sezione ${current.title}`} items={[
                  { label: "Sposta prima", icon: ArrowUp, disabled: at === 0, onSelect: () => moveSection(-1) },
                  { label: "Sposta dopo", icon: ArrowDown, disabled: at === form.sections.length - 1, onSelect: () => moveSection(1) },
                  "-",
                  { label: "Elimina la sezione", icon: Trash2, danger: true, onSelect: () => { change(removeSection(form, at), `Sezione «${current.title || "senza titolo"}» eliminata`); setOpenKey(null); } },
                ]} />
              )}
            </div>
            <textarea className="input iq-intro" rows={1} aria-label="Testo prima delle domande" placeholder="Testo da leggere prima delle domande (facoltativo)" readOnly={readOnly} maxLength={2000}
              value={current.intro || ""} onChange={e => setSectionPatch({ intro: e.target.value || undefined })} />
            {current.questions.length > 0 ? (
              <ol className={`iq-list${reorder.dragging ? " sorting" : ""}`}>
                {current.questions.map((q, i) => (
                  <IntakeQuestion key={q.key} form={form} sectionIndex={at} question={q} readOnly={readOnly} item={reorder.itemProps(i)} grip={reorder.handleProps(i)}
                    open={openKey === q.key} problem={problem?.key === q.key ? problem.message : null}
                    onToggle={() => setOpenKey(k => (k === q.key ? null : q.key))}
                    onPatch={patch => change(f => updateQuestion(f, q.key, patch))}
                    onMove={to => { change(f => moveToSection(f, q.key, to)); setSection(to); }}
                    onDuplicate={() => { const copy = duplicateQuestion(form, q.key); change(copy.form); setOpenKey(copy.key); }}
                    onRemove={() => { change(removeQuestion(form, q.key), `«${q.label || "Domanda nuova"}» eliminata`); setOpenKey(null); }} />
                ))}
              </ol>
            ) : <p className="iq-empty">Ancora nessuna domanda in questa sezione.</p>}
            {!readOnly && <button type="button" className="iq-add" onClick={add}><Plus size={18} strokeWidth={2} aria-hidden="true" />Aggiungi una domanda</button>}
          </section>
        ) : <p className="iq-empty">Il questionario è vuoto: aggiungi una sezione o carica le domande da un file.</p>}
      </div>

      {!readOnly && (pending || state === "saved") && (
        <div className="iq-save">
          <span role="status">{state === "error" ? "Non salvato: controlla la connessione e riprova." : state === "saved" ? "Salvato. Vale per i prossimi atleti." : undo ? undo.text : "Modifiche da salvare"}</span>
          {pending && undo && <button type="button" className="btn link" onClick={() => { setForm(undo.form); setUndo(null); setSection(at); }}>Annulla</button>}
          {pending && <button type="button" className="btn" disabled={state === "saving"} onClick={save}>{state === "saving" ? "Salvo…" : "Salva"}</button>}
        </div>
      )}

      <IntakePreview open={sheet === "preview"} onClose={() => setSheet(null)} form={form} />
      <IntakeImportSheet open={sheet === "import"} onClose={() => setSheet(null)} form={form}
        onUse={(next, added, mode) => { change(next, mode === "add" ? `${count(added)} in più` : `Questionario sostituito: ${count(added)}`); go(0); setSheet(null); }} />
      <ConfirmSheet open={sheet === "base" || sheet === "full"} onClose={() => setSheet(null)} title={sheet === "full" ? "Usa la scheda completa" : "Usa la scheda ridotta"} action="Sostituisci le domande"
        text="Le domande che vedi adesso vengono sostituite con quelle dell'app. Cambia davvero solo quando salvi, e chi ha già ricevuto il questionario tiene il suo."
        onConfirm={async () => { change({ ...form, sections: (sheet === "full" ? FULL_FORM : BASE_FORM).sections }, sheet === "full" ? "Scheda completa" : "Scheda ridotta"); go(0); }} />
    </div>
  );
}
