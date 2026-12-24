import { useEffect, useMemo, useRef, useState } from "react";
import { FileDown, FileUp } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { QUESTION_TYPES } from "../../lib/intake.js";
import { hasOptions } from "../../lib/intakeEdit.js";
import { buildForm, formSheet, lostLinks, markKnown, parseText, readIntakeFile } from "../../lib/intakeImport.js";
import { buildXlsx, saveFile } from "../../lib/xlsx.js";

const ACCEPT = ".xlsx,.xlsm,.docx,.pdf,.csv,.tsv,.txt,.md,.doc,.xls";
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// «Carica da file» (Nave 24/12): le domande arrivano da Excel, Word, PDF o appunti. Prima si controllano qui, poi finiscono
// nell'editor come modifica da salvare. Il file si legge nel browser e non va da nessuna parte.
export default function IntakeImportSheet({ open, onClose, form, onUse }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const [found, setFound] = useState(null); // { name, dropped, skipped, items, source }
  const [mode, setMode] = useState("add");
  const picker = useRef(null);
  useEffect(() => { if (open) { setText(""); setError(""); setFound(null); setMode("add"); setOver(false); } }, [open]);

  const show = (result, source) => {
    const items = markKnown(result.items, form);
    setFound({ ...result, items, source }); setMode("add");
  };
  const readFile = async file => {
    if (!file || busy) return;
    setBusy(true); setError("");
    try { show(await readIntakeFile(file), file.name); } catch (e) { setError(e.message); } finally { setBusy(false); if (picker.current) picker.current.value = ""; }
  };
  const readNotes = () => {
    const result = parseText(text);
    if (!result.items.some(x => x.kind === "question")) { setError("Non trovo domande in questo testo. Scrivine una per riga."); return; }
    setError(""); show(result, "");
  };
  const download = async () => {
    try { await saveFile(buildXlsx([formSheet(form)], { title: form.name }), "questionario.xlsx"); } catch { setError("Non riesco a preparare il file Excel. Riprova."); }
  };

  const items = found?.items || [];
  // Aggiungendo, le domande che ci sono già restano fuori: non si raddoppiano.
  const active = useMemo(() => items.map(x => (x.kind === "question" ? { ...x, keep: x.keep && !(mode === "add" && x.exists) } : x)), [items, mode]);
  const result = useMemo(() => (found ? buildForm(form, active, { mode, name: found.name }) : null), [found, active, form, mode]);
  const lost = mode === "replace" && result ? lostLinks(form, result.form) : [];
  const incomplete = active.filter(x => x.keep && hasOptions(x.type) && (x.options || []).filter(o => o.trim()).length < 2).length;
  const patch = (id, change) => setFound(f => ({ ...f, items: f.items.map(x => (x.id === id ? { ...x, ...change } : x)) }));
  const retype = (x, type) => {
    if (type === "section") patch(x.id, { kind: "section", title: x.label, intro: "" });
    else patch(x.id, { type, options: hasOptions(type) ? x.options || [] : undefined, unit: type === "number" ? x.unit : undefined });
  };
  const doubles = items.filter(x => x.exists).length;

  return (
    <Sheet open={open} onClose={onClose} title={found ? "Controlla le domande" : "Carica le domande"} wide>
      {!found ? (
        <div className="ios-form iq-import">
          <input ref={picker} type="file" accept={ACCEPT} hidden onChange={e => readFile(e.target.files?.[0])} />
          <button type="button" className={`iq-drop${over ? " over" : ""}`} disabled={busy} onClick={() => picker.current?.click()}
            onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={e => { e.preventDefault(); setOver(false); readFile(e.dataTransfer.files?.[0]); }}>
            <FileUp size={26} strokeWidth={1.5} aria-hidden="true" />
            <strong>{busy ? "Leggo il file…" : "Scegli un file"}</strong>
            <span>Excel, Word, PDF, CSV o testo<span className="iq-mouse">. Puoi anche trascinarlo qui</span></span>
          </button>
          {error && <p className="error" role="alert">{error}</p>}
          <label className="field"><span>Oppure incolla o scrivi i tuoi appunti</span>
            <textarea className="input ios-area" rows={8} maxLength={40000} value={text} disabled={busy} onChange={e => setText(e.target.value)}
              placeholder={"Abitudini\nFumi?\nSe sì, quante sigarette al giorno?\nPeso (kg)\nLavoro: Sedentario / In piedi / Pesante"} /></label>
          <button type="button" className="btn block" disabled={busy || !text.trim()} onClick={readNotes}>Leggi gli appunti</button>
          <button type="button" className="btn ghost block" onClick={download}><FileDown size={18} strokeWidth={1.75} aria-hidden="true" />Scarica le domande di adesso in Excel</button>
          <p className="ios-foot">Puoi cambiarle in Excel e ricaricarle qui. Il file si legge sul tuo dispositivo e non viene mandato a nessuno; prima di usare le domande le controlli.</p>
        </div>
      ) : (
        <div className="ios-form iq-import iq-review">
          <div className="seg pm-seg" role="radiogroup" aria-label="Cosa fare con queste domande">
            {[["add", "Aggiungi alle mie"], ["replace", "Sostituisci tutto"]].map(([k, l]) => (
              <button key={k} type="button" role="radio" className="seg-btn" aria-checked={mode === k} aria-selected={mode === k} onClick={() => setMode(k)}>{l}</button>
            ))}
          </div>
          <p className="ios-foot">
            {found.source ? `Da «${found.source}». ` : ""}Correggi testo e tipo di risposta, togli la spunta a quello che non serve.
            {mode === "add" && doubles > 0 ? ` ${plural(doubles, "domanda c'è già e resta com'è", "domande ci sono già e restano come sono")}.` : ""}
          </p>
          {found.dropped > 0 && <p className="notice">Il file sembra già compilato: ho lasciato fuori le risposte scritte accanto a {plural(found.dropped, "domanda", "domande")}. Controlla che non ne sia rimasta qualcuna tra le righe qui sotto.</p>}
          {lost.length > 0 && <p className="notice">Nel nuovo questionario mancano domande che portavano la risposta nell'app: {lost.slice(0, 5).join(", ")}{lost.length > 5 ? ` e altre ${lost.length - 5}` : ""}. Puoi ricollegarle dall'editor, con «La risposta va anche in».</p>}
          <ul className="iq-found">
            {active.map(x => (x.kind === "section" ? (
              <li key={x.id} className="iq-found-section">
                <input className="input" aria-label="Titolo della sezione" value={x.title} placeholder="Titolo della sezione" onChange={e => patch(x.id, { title: e.target.value })} />
                <button type="button" className="btn link" onClick={() => patch(x.id, { kind: "question", label: x.title, type: "text", keep: true, exists: false })}>È una domanda</button>
                {x.intro && <p className="iq-note">{x.intro}</p>}
              </li>
            ) : (
              <li key={x.id} className={x.keep ? "" : "off"}>
                <input type="checkbox" className="check" aria-label={`Usa «${x.label}»`} checked={x.keep} disabled={mode === "add" && x.exists} onChange={e => patch(x.id, { keep: e.target.checked })} />
                <input className="input" aria-label="Domanda" value={x.label} maxLength={300} disabled={!x.keep} onChange={e => patch(x.id, { label: e.target.value })} />
                {mode === "add" && x.exists ? <span className="status-chip">C'è già</span> : (
                  <select className="input" aria-label={`Tipo di risposta per «${x.label}»`} value={x.type} disabled={!x.keep} onChange={e => retype(x, e.target.value)}>
                    {Object.entries(QUESTION_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    <option value="section">È un titolo di sezione</option>
                  </select>
                )}
                {x.keep && hasOptions(x.type) && (
                  <textarea className="input iq-found-options" aria-label={`Scelte per «${x.label}», una per riga`} rows={Math.min(6, Math.max(2, (x.options || []).length))} placeholder="Una scelta per riga"
                    value={(x.options || []).join("\n")} onChange={e => patch(x.id, { options: e.target.value.split("\n") })} />
                )}
              </li>
            )))}
          </ul>
          {found.skipped.length > 0 && (
            <details className="iq-skipped"><summary>{plural(found.skipped.length, "riga lasciata fuori", "righe lasciate fuori")}: non sembrano domande</summary>
              <ul>{found.skipped.map((s, i) => <li key={i}><span>{s}</span><button type="button" className="btn link" onClick={() => setFound(f => ({ ...f, skipped: f.skipped.filter((_, k) => k !== i),
                items: [...f.items, { id: `s${f.items.length}-${i}`, kind: "question", label: s.slice(0, 300), type: "text", keep: true }] }))}>Usala</button></li>)}</ul></details>
          )}
          {incomplete > 0 && <p className="error" role="alert">{plural(incomplete, "domanda a scelta ha", "domande a scelta hanno")} meno di due scelte: scrivile una per riga o cambia tipo.</p>}
          <div className="sheet-cta">
            <button type="button" className="btn secondary" onClick={() => setFound(null)}>Indietro</button>
            <button type="button" className="btn" disabled={!result.added || incomplete > 0} onClick={() => onUse(result.form, result.added, mode)}>
              {mode === "add" ? `Aggiungi ${plural(result.added, "domanda", "domande")}` : `Usa ${plural(result.added, "domanda", "domande")}`}
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
