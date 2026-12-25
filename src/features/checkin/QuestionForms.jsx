import { useState } from "react";
import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { CUSTOM_KINDS, DAY_KINDS, FIELD_BY_KEY, MOMENT_FROM, MOMENT_LABELS, baseField, cleanCustom, customToField } from "../../lib/checkinFields.js";
import { changesData } from "../../lib/checkinEdit.js";
import FieldInput from "./FieldInput.jsx";
import { isSolo } from "../../lib/soloState.js";

const MOMENTS = ["morning", "evening", "weekly"];

function Chips({ label, items, value, onPick, multi = false }) {
  return (
    <div className="chips" role={multi ? "group" : "radiogroup"} aria-label={label}>
      {items.map(([k, text]) => {
        const on = multi ? value.includes(k) : value === k;
        return <button key={k} type="button" role={multi ? undefined : "radio"} className="chip" aria-checked={multi ? undefined : on} aria-pressed={on} onClick={() => onPick(k)}>{text}</button>;
      })}
    </div>
  );
}

function Days({ value, onPick }) {
  return (
    <div className="field">
      <span className="label">In quali giorni</span>
      <Chips label="In quali giorni" items={Object.entries(DAY_KINDS)} value={value || "all"} onPick={onPick} />
      <span className="muted hint">Vale per mattino e sera. Giorni di allenamento: quelli con la seduta prevista o fatta.</span>
    </div>
  );
}

function Ends({ low, high, max, onChange }) {
  return (
    <div className="cq-pair">
      <div className="field"><label htmlFor="cq-low">1 vuol dire</label><input id="cq-low" className="input" maxLength={24} value={low} placeholder="Poco" onChange={e => onChange({ low: e.target.value })} /></div>
      <div className="field"><label htmlFor="cq-high">{max} vuol dire</label><input id="cq-high" className="input" maxLength={24} value={high} placeholder="Molto" onChange={e => onChange({ high: e.target.value })} /></div>
    </div>
  );
}

const Required = ({ moment, value, onChange }) => (
  <label className="cq-switch"><span>Obbligatoria<small>{MOMENT_LABELS[moment]}: {isSolo() ? "non si conferma" : "l'atleta non conferma"} senza rispondere</small></span>
    <input type="checkbox" role="switch" className="ios-switch" checked={value} onChange={e => onChange(e.target.checked)} /></label>
);

// Come la vede l'atleta: si può provare, non salva niente.
function Preview({ field }) {
  const [value, setValue] = useState("");
  return (
    <div className="cq-preview day-field-sheet">
      <span className="eyebrow">{isSolo() ? "Come la vedrai" : "Come la vede l'atleta"}</span>
      <h4 id="cq-try-label">{field.label}</h4>
      {field.hint && <p className="field-hint muted">{field.hint}</p>}
      <FieldInput id="cq-try" field={field} value={value} onChange={setValue} />
    </div>
  );
}

// Voce dell'app adattata a questo atleta: cambiano le parole e i giorni, non il tipo di dato (così lo storico resta confrontabile).
export function BaseFieldForm({ fieldKey, moment, required, changed, onSubmit, onReset, onRemove }) {
  const base = baseField(fieldKey), now = FIELD_BY_KEY[fieldKey];
  const [d, setD] = useState({ label: now.label, hint: now.hint || "", low: now.lowLabel || "", high: now.highLabel || "", days: now.days || "all" });
  const [req, setReq] = useState(required);
  const set = patch => setD(x => ({ ...x, ...patch }));
  const field = { ...base, label: d.label.trim() || base.label, hint: d.hint.trim() || undefined, ...(base.type === "scale" && { lowLabel: d.low.trim() || base.lowLabel, highLabel: d.high.trim() || base.highLabel }) };
  return (
    <form className="cq-form" onSubmit={e => { e.preventDefault(); onSubmit(d, req); }}>
      <div className="field"><label htmlFor="cq-label">Nome</label><input id="cq-label" className="input" maxLength={80} placeholder={base.label} value={d.label} onChange={e => set({ label: e.target.value })} /></div>
      <div className="field"><label htmlFor="cq-hint">Spiegazione{isSolo() ? "" : " per l'atleta"} (facoltativa)</label><input id="cq-hint" className="input" maxLength={160} placeholder="Es. A digiuno, dopo il bagno" value={d.hint} onChange={e => set({ hint: e.target.value })} /></div>
      {base.type === "scale" && <Ends low={d.low} high={d.high} max={base.max} onChange={set} />}
      {moment !== "weekly" && <Days value={d.days} onPick={days => set({ days })} />}
      <Required moment={moment} value={req} onChange={setReq} />
      <Preview field={field} />
      <p className="muted hint" style={{ margin: 0 }}>Il tipo di risposta delle voci dell'app è fisso, così i dati già raccolti restano confrontabili. Per un tipo diverso crea una domanda tua.</p>
      <div className="cq-foot">
        <button type="submit" className="btn block">Fatto</button>
        {changed && <button type="button" className="btn ghost block" onClick={onReset}><RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />Torna alla voce originale</button>}
        {onRemove ? <button type="button" className="btn ghost block danger-text" onClick={onRemove}>Togli {MOMENT_FROM[moment]}</button>
          : <p className="muted hint" style={{ margin: 0, textAlign: "center" }}>Questa voce c'è sempre: riporta quello che {isSolo() ? "scrivi" : "l'atleta scrive"} nei giorni.</p>}
      </div>
    </form>
  );
}

const nextOption = list => `o${Math.max(0, ...list.map(o => Number(o.k.slice(1)))) + 1}`;

// Domanda del coach: tipo di risposta con le sue opzioni.
export function QuestionForm({ question, moment, saved, required, onSubmit, onArchive }) {
  const [d, setD] = useState(() => ({ label: "", hint: "", kind: "number", unit: "", low: "", high: "", days: "all", moments: moment ? [moment, ...(moment === "weekly" ? [] : ["weekly"])] : ["evening", "weekly"],
    ...question, options: question?.options?.length ? question.options : [{ k: "o1", label: "" }, { k: "o2", label: "" }] }));
  const [req, setReq] = useState(required);
  const set = patch => setD(x => ({ ...x, ...patch }));
  const offered = d.options.filter(o => !o.off), off = d.options.filter(o => o.off);
  const answers = offered.filter(o => o.label.trim());
  const [clean] = cleanCustom([{ ...d, key: d.key || "c_prova" }]);
  const field = customToField(clean);
  const fork = saved && question && changesData(question, clean);
  const ok = d.label.trim() && d.moments.length > 0 && (d.kind !== "choice" || answers.length >= 2);
  const editOption = (k, label) => set({ options: d.options.map(o => (o.k === k ? { ...o, label } : o)) });
  // Una risposta già usata non sparisce: non si propone più, ma nei giorni passati si legge ancora.
  const dropOption = k => set({ options: saved && question?.options?.some(o => o.k === k) ? d.options.map(o => (o.k === k ? { ...o, off: true } : o)) : d.options.filter(o => o.k !== k) });

  return (
    <form className="cq-form" onSubmit={e => { e.preventDefault(); if (ok) onSubmit({ ...clean, key: d.key }, req); }}>
      <div className="field"><label htmlFor="cq-label">Domanda</label>
        <input id="cq-label" className="input" maxLength={80} placeholder="Es. Minuti di cardio" value={d.label} onChange={e => set({ label: e.target.value })} /></div>
      <div className="field">
        <span className="label">Tipo di risposta</span>
        <div className="cq-kinds" role="radiogroup" aria-label="Tipo di risposta">
          {Object.entries(CUSTOM_KINDS).map(([k, x]) => (
            <button key={k} type="button" role="radio" aria-checked={d.kind === k} onClick={() => set({ kind: k })}><strong>{x.label}</strong><small>{x.hint}</small></button>
          ))}
        </div>
      </div>
      {fork && <div className="notice" role="status">Le risposte già date sono di un altro tipo. Resteranno com'erano nella domanda di adesso, che va in «Non più chieste», e questa parte da zero.</div>}

      {d.kind === "number" && (
        <>
          <div className="field"><label htmlFor="cq-unit">Unità (facoltativa)</label>
            <input id="cq-unit" className="input" maxLength={16} placeholder="Es. min, km, litri, cm" value={d.unit || ""} onChange={e => set({ unit: e.target.value })} /></div>
          <label className="cq-switch"><span>Con decimali<small>Per misure come 2,5 litri</small></span>
            <input type="checkbox" role="switch" className="ios-switch" checked={d.decimals !== false} onChange={e => set({ decimals: e.target.checked })} /></label>
        </>
      )}
      {["number", "duration"].includes(d.kind) && (
        <div className="field"><span className="label">Nella settimana conta</span>
          <Chips label="Nella settimana conta" items={[["avg", "La media dei giorni"], ["sum", "Il totale"]]} value={d.agg === "sum" ? "sum" : "avg"} onPick={agg => set({ agg })} /></div>
      )}
      {d.kind === "scale" && (
        <>
          <div className="field"><span className="label">Scala</span>
            <Chips label="Scala" items={[[10, "Da 1 a 10"], [5, "Da 1 a 5"]]} value={d.max === 5 ? 5 : 10} onPick={max => set({ max })} /></div>
          <Ends low={d.low || ""} high={d.high || ""} max={d.max === 5 ? 5 : 10} onChange={set} />
        </>
      )}
      {d.kind === "choice" && (
        <div className="field"><span className="label">Risposte tra cui scegliere</span>
          <ul className="cq-options">
            {offered.map((o, i) => (
              <li key={o.k}><input className="input" maxLength={40} aria-label={`Risposta ${i + 1}`} placeholder={`Risposta ${i + 1}`} value={o.label} onChange={e => editOption(o.k, e.target.value)} />
                <button type="button" className="icon-btn" aria-label={`Togli la risposta ${o.label || i + 1}`} disabled={offered.length <= 2} onClick={() => dropOption(o.k)}><Trash2 size={16} strokeWidth={1.75} /></button></li>
            ))}
          </ul>
          {offered.length < 12 && <button type="button" className="btn ghost sm" style={{ justifySelf: "start" }} onClick={() => set({ options: [...d.options, { k: nextOption(d.options), label: "" }] })}><Plus size={16} strokeWidth={1.75} aria-hidden="true" />Aggiungi una risposta</button>}
          {off.length > 0 && <div className="chips" role="group" aria-label="Risposte tolte">{off.map(o => <button key={o.k} type="button" className="chip" onClick={() => set({ options: d.options.map(x => (x.k === o.k ? { k: x.k, label: x.label } : x)) })}>Rimetti «{o.label}»</button>)}</div>}
        </div>
      )}

      <div className="field"><label htmlFor="cq-hint">Spiegazione{isSolo() ? "" : " per l'atleta"} (facoltativa)</label>
        <input id="cq-hint" className="input" maxLength={160} placeholder="Es. Conta solo la camminata veloce" value={d.hint || ""} onChange={e => set({ hint: e.target.value })} /></div>
      <div className="field"><span className="label">Quando chiederla</span>
        <Chips multi label="Quando chiederla" items={MOMENTS.map(m => [m, MOMENT_LABELS[m]])} value={d.moments} onPick={m => set({ moments: MOMENTS.filter(x => (x === m ? !d.moments.includes(m) : d.moments.includes(x))) })} /></div>
      {d.moments.some(m => m !== "weekly") && <Days value={d.days} onPick={days => set({ days })} />}
      {moment && d.moments.includes(moment) && <Required moment={moment} value={req} onChange={setReq} />}
      <Preview key={`${d.kind}-${d.max}`} field={field} />
      <div className="cq-foot">
        <button type="submit" className="btn block" disabled={!ok}>{question ? "Fatto" : "Aggiungi la domanda"}</button>
        {question && <button type="button" className="btn ghost block danger-text" onClick={onArchive}>{saved ? "Non chiederla più" : "Elimina la domanda"}</button>}
        {question && saved && <p className="muted hint" style={{ margin: 0, textAlign: "center" }}>Le risposte già date restano nel report e puoi rimetterla quando vuoi.</p>}
      </div>
    </form>
  );
}
