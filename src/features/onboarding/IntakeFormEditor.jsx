import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { BASE_FORM, MAPS, QUESTION_TYPES, newQuestionKey, questionsOf } from "../../lib/intake.js";
import { loadDefaultForm, saveDefaultForm } from "./setupApi.js";
import { useUnsavedGuard } from "../../lib/unsavedGuard.jsx";

const move = (list, i, d) => {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
};

// Il coach cambia il suo questionario base: vale per tutti i nuovi atleti. Chi l'ha già ricevuto tiene la sua copia.
export default function IntakeFormEditor({ professionalId, readOnly, onSaved }) {
  const [form, setForm] = useState(null);
  const [state, setState] = useState("idle"); // idle | dirty | saving | saved | error

  useEffect(() => { loadDefaultForm(professionalId).then(setForm).catch(() => setState("error")); }, [professionalId]);
  useUnsavedGuard(state === "dirty", "il questionario");
  if (!form) return <p className="muted">{state === "error" ? "Non riesco a leggere il questionario." : "Caricamento…"}</p>;

  const change = next => { setForm(next); setState("dirty"); };
  const setSection = (i, patch) => change({ ...form, sections: form.sections.map((s, k) => (k === i ? { ...s, ...patch } : s)) });
  const setQuestion = (i, j, patch) => setSection(i, { questions: form.sections[i].questions.map((x, k) => (k === j ? { ...x, ...patch } : x)) });
  const addQuestion = i => setSection(i, { questions: [...form.sections[i].questions, { key: newQuestionKey(form, "domanda"), label: "", type: "text" }] });
  const save = async () => {
    const clean = { ...form, sections: form.sections.map(s => ({ ...s, questions: s.questions.filter(x => x.label.trim()) })) };
    setState("saving");
    try { const saved = await saveDefaultForm(professionalId, clean); setForm(saved); setState("saved"); onSaved?.(saved); } catch { setState("error"); }
  };

  return (
    <div className="stack intake-editor" style={{ gap: "1rem" }}>
      <p className="muted hint" style={{ margin: 0 }}>
        È il questionario che mandi a ogni nuovo atleta. {questionsOf(form).length} domande. Le domande con una freccia ↦ portano la risposta dentro l'app.
      </p>
      <div className="field" style={{ marginBottom: 0 }}>
        <label htmlFor="ife-name">Nome</label>
        <input id="ife-name" className="input" value={form.name} readOnly={readOnly} onChange={e => change({ ...form, name: e.target.value })} />
      </div>

      {form.sections.map((s, i) => (
        <section key={i} className="panel intake-edit-section">
          <div className="inline-save">
            <input className="input strong" aria-label="Titolo della sezione" value={s.title} readOnly={readOnly} onChange={e => setSection(i, { title: e.target.value })} />
            {!readOnly && (
              <>
                <button type="button" className="btn ghost icon" aria-label="Sposta su" onClick={() => change({ ...form, sections: move(form.sections, i, -1) })}><ArrowUp size={18} /></button>
                <button type="button" className="btn ghost icon" aria-label="Sposta giù" onClick={() => change({ ...form, sections: move(form.sections, i, 1) })}><ArrowDown size={18} /></button>
                <button type="button" className="btn ghost icon" aria-label="Togli la sezione" onClick={() => change({ ...form, sections: form.sections.filter((_, k) => k !== i) })}><Trash2 size={18} /></button>
              </>
            )}
          </div>
          <textarea className="input" rows={2} aria-label="Testo prima delle domande" placeholder="Testo prima delle domande (facoltativo)" readOnly={readOnly}
            value={s.intro || ""} onChange={e => setSection(i, { intro: e.target.value || undefined })} />
          <ol className="intake-edit-list">
            {s.questions.map((x, j) => (
              <li key={x.key}>
                <input className="input" aria-label="Domanda" placeholder="Scrivi la domanda" value={x.label} readOnly={readOnly}
                  onChange={e => setQuestion(i, j, { label: e.target.value })} />
                <div className="intake-edit-row">
                  <select className="input" aria-label="Tipo di risposta" value={x.type} disabled={readOnly}
                    onChange={e => setQuestion(i, j, { type: e.target.value, options: ["choice", "multi"].includes(e.target.value) ? x.options || [] : undefined })}>
                    {Object.entries(QUESTION_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                  {x.type === "number" && (
                    <input className="input unit" aria-label="Unità" placeholder="unità" value={x.unit || ""} readOnly={readOnly}
                      onChange={e => setQuestion(i, j, { unit: e.target.value || undefined })} />
                  )}
                  <label className="check-label"><input type="checkbox" className="check" checked={Boolean(x.required)} disabled={readOnly}
                    onChange={e => setQuestion(i, j, { required: e.target.checked || undefined })} />Obbligatoria</label>
                  {x.maps_to && <span className="intake-map" title="La risposta entra nell'app">↦ {MAPS[x.maps_to]}</span>}
                  {x.show_if && <span className="intake-map" title="Compare solo con questa risposta">Se «{questionsOf(form).find(y => y.key === x.show_if.key)?.label || x.show_if.key}» {x.show_if.any ? "ha una risposta" : `= ${x.show_if.is === "yes" ? "Sì" : x.show_if.is === "no" ? "No" : x.show_if.is}`}</span>}
                  {!readOnly && (
                    <span className="intake-edit-tools">
                      <button type="button" className="btn ghost icon" aria-label="Sposta su" onClick={() => setSection(i, { questions: move(s.questions, j, -1) })}><ArrowUp size={16} /></button>
                      <button type="button" className="btn ghost icon" aria-label="Sposta giù" onClick={() => setSection(i, { questions: move(s.questions, j, 1) })}><ArrowDown size={16} /></button>
                      <button type="button" className="btn ghost icon" aria-label="Togli la domanda" onClick={() => setSection(i, { questions: s.questions.filter((_, k) => k !== j) })}><Trash2 size={16} /></button>
                    </span>
                  )}
                </div>
                {["choice", "multi"].includes(x.type) && (
                  <textarea className="input" rows={3} aria-label="Scelte, una per riga" placeholder="Una scelta per riga" readOnly={readOnly}
                    value={(x.options || []).join("\n")} onChange={e => setQuestion(i, j, { options: e.target.value.split("\n") })}
                    onBlur={e => setQuestion(i, j, { options: e.target.value.split("\n").map(o => o.trim()).filter(Boolean) })} />
                )}
              </li>
            ))}
          </ol>
          {!readOnly && <button type="button" className="btn ghost sm" onClick={() => addQuestion(i)}><Plus size={16} aria-hidden="true" />Aggiungi una domanda</button>}
        </section>
      ))}

      {!readOnly && (
        <div className="actions">
          <button type="button" className="btn ghost" onClick={() => change({ ...form, sections: [...form.sections, { title: "Nuova sezione", questions: [] }] })}>
            <Plus size={16} aria-hidden="true" />Aggiungi una sezione
          </button>
          <button type="button" className="btn ghost" onClick={() => change({ ...form, sections: BASE_FORM.sections })}>Torna al questionario di partenza</button>
          <button type="button" className="btn save-btn" disabled={state !== "dirty" && state !== "error"} onClick={save}>
            {state === "saving" ? "Salvataggio…" : state === "saved" ? "Salvato" : "Salva il questionario"}
          </button>
        </div>
      )}
      {state === "error" && <p className="error" role="alert">Non riesco a salvare. Riprova.</p>}
    </div>
  );
}
