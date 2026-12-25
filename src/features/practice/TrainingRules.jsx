import { useState } from "react";
import { ChevronRight, Pencil, Plus } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { APPROACHES, METHODS, methodsIn } from "../../lib/trainingMethods.js";
import { PROGRESSION_RULES, isChanged } from "../../lib/practice.js";
import { LADDERS } from "../../lib/warmup.js";
import { REP_MODES } from "../training/ExerciseSheet.jsx";
import { Block, ChoiceRow, NumberRow, SwitchRow } from "./fields.jsx";

const baseLadder = n => LADDERS[n].map(([pct, reps]) => [Math.round(pct * 1000) / 10, reps]);
const baseMethod = name => METHODS.find(m => m.id === methodsIn(name)[0]);

export default function TrainingRules({ rules, parent, set, reset, readOnly }) {
  const t = rules.training;
  const [editing, setEditing] = useState(null); // metodica nel foglio
  const block = keys => ({ changed: !readOnly && isChanged(rules, parent, "training", keys), onReset: () => reset("training", keys) });
  const put = patch => set("training", patch);
  const toggle = name => put({ hiddenMethods: t.hiddenMethods.includes(name) ? t.hiddenMethods.filter(x => x !== name) : [...t.hiddenMethods, name] });
  const ladder = n => t.warmup[n] || baseLadder(n);
  const setLadder = (n, i, k, raw) => put({ warmup: { ...t.warmup, [n]: ladder(n).map((row, j) => (j === i ? row.map((v, h) => (h === k ? raw : v)) : row)) } });

  const save = m => {
    if (m.custom) {
      const { custom, isNew, ...own } = m;
      put({ customMethods: isNew ? [...t.customMethods, own] : t.customMethods.map(x => (x.id === own.id ? own : x)) });
    } else {
      const texts = { ...t.methodTexts };
      if (m.text.trim() && m.text.trim() !== METHODS.find(x => x.id === m.id).text) texts[m.id] = m.text.trim(); else delete texts[m.id];
      put({ methodTexts: texts });
    }
    setEditing(null);
  };

  return (
    <div className="pm-cols">
      <Block title="Metodiche" foot="Spegni quelle che non usi: nelle schede già scritte restano. Tocca un nome per riscriverne la spiegazione."
        {...block(["hiddenMethods", "methodTexts", "customMethods"])}>
        <ul className="ios-group">
          {APPROACHES.map(name => {
            const m = baseMethod(name);
            return (
              <li key={name} className="ios-row">
                <button type="button" className="pm-name" disabled={!m} onClick={() => setEditing({ id: m.id, name, text: t.methodTexts[m.id] || m.text })}>
                  <span>{name}{m && t.methodTexts[m.id] && <small>Spiegazione tua</small>}</span>
                  {m && <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />}
                </button>
                <input type="checkbox" role="switch" className="ios-switch" aria-label={`Usa ${name}`} checked={!t.hiddenMethods.includes(name)} disabled={readOnly} onChange={() => toggle(name)} />
              </li>
            );
          })}
          {t.customMethods.map(m => (
            <li key={m.id}><button type="button" className="ios-row" onClick={() => setEditing({ ...m, custom: true })}>
              <span className="ios-label">{m.name}<small>Tua · {PROGRESSION_RULES[m.rule].toLowerCase()}</small></span>
              <ChevronRight className="ios-chevron" size={18} strokeWidth={1.75} aria-hidden="true" />
            </button></li>
          ))}
          {!readOnly && (
            <li><button type="button" className="ios-row accent" onClick={() => setEditing({ id: `x-${Date.now().toString(36)}`, name: "", text: "", rule: "all", custom: true, isNew: true })}>
            <Plus size={18} strokeWidth={1.75} aria-hidden="true" />Aggiungi una metodica tua
            </button></li>
          )}
        </ul>
      </Block>

      <div>
        <Block title="Esercizio nuovo" foot="Valori di partenza: li cambi quando vuoi nella scheda." {...block(["repMode", "newSets", "newRest"])}>
          <ul className="ios-group">
            <ChoiceRow label="Ripetizioni" value={t.repMode} disabled={readOnly} onChange={v => put({ repMode: v })} options={["range", "fixed", "rm"].map(k => [k, REP_MODES[k].label])} />
            <NumberRow label="Serie" value={t.newSets} disabled={readOnly} onChange={v => put({ newSets: v })} />
            <NumberRow label="Recupero" unit="s" value={t.newRest} disabled={readOnly} onChange={v => put({ newRest: v })} />
          </ul>
        </Block>

        <Block title="Aumento del carico" foot="Raggiunte le ripetizioni richieste, l'app propone all'atleta il carico successivo."
          {...block(["progression", "rmBonus", "stepSmall", "stepBig", "stepFrom"])}>
          <ul className="ios-group">
            <SwitchRow label="Proponi l'aumento" checked={t.progression} disabled={readOnly} onChange={v => put({ progression: v })} />
            {t.progression && (
              <>
                <NumberRow label="Un carico è leggero fino a" unit="kg" value={t.stepFrom} disabled={readOnly} onChange={v => put({ stepFrom: v })} />
                <NumberRow label="Aumento sui carichi leggeri" unit="kg" value={t.stepSmall} disabled={readOnly} onChange={v => put({ stepSmall: v })} />
                <NumberRow label="Aumento sugli altri carichi" unit="kg" value={t.stepBig} disabled={readOnly} onChange={v => put({ stepBig: v })} />
                <NumberRow label="Serie target" hint="Ripetizioni oltre le RM per salire" unit="rip." value={t.rmBonus} disabled={readOnly} onChange={v => put({ rmBonus: v })} />
              </>
            )}
          </ul>
        </Block>

        <Block title="Riscaldamento" foot="Percentuale del carico e ripetizioni. Tocca una riga per cambiarla." {...block(["warmup"])}>
          <ul className="ios-group">
            {[1, 2, 3].map(n => (
              <li key={n}>
                <details className="pm-warm">
                  <summary className="ios-row">
                    <span className="ios-label">{n === 1 ? "1 serie" : `${n} serie`}</span>
                    <span className="muted num">{ladder(n).map(([p, r]) => `${String(p).replace(".", ",")}%×${r}`).join("  ")}</span>
                    <ChevronRight className="ios-chevron" size={18} strokeWidth={1.75} aria-hidden="true" />
                  </summary>
                  {ladder(n).map(([pct, reps], i) => (
                    <div key={i} className="ios-row">
                      <span className="ios-label">Serie {i + 1}</span>
                      <span className="pm-num"><input className="ios-input num" inputMode="decimal" aria-label={`${n} serie, serie ${i + 1}: percentuale`} disabled={readOnly} value={String(pct).replace(".", ",")}
                        onChange={e => setLadder(n, i, 0, e.target.value.replace(/[^\d.,]/g, "").replace(",", "."))} /><span className="muted">%</span></span>
                      <span className="pm-num"><input className="ios-input num" inputMode="numeric" aria-label={`${n} serie, serie ${i + 1}: ripetizioni`} disabled={readOnly} value={reps}
                        onChange={e => setLadder(n, i, 1, e.target.value.replace(/\D/g, ""))} /><span className="muted">rip.</span></span>
                    </div>
                  ))}
                </details>
              </li>
            ))}
          </ul>
        </Block>
      </div>

      <Sheet open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?.isNew ? "Nuova metodica" : editing?.name || "Metodica"}>
        {editing && <MethodForm initial={editing} readOnly={readOnly} taken={[...APPROACHES, ...t.customMethods.filter(m => m.id !== editing.id).map(m => m.name)]}
          onSave={save} onRemove={id => { put({ customMethods: t.customMethods.filter(m => m.id !== id) }); setEditing(null); }} />}
      </Sheet>
    </div>
  );
}

function MethodForm({ initial, readOnly, taken, onSave, onRemove }) {
  const [m, setM] = useState(initial);
  const [error, setError] = useState("");
  const base = !m.custom && METHODS.find(x => x.id === m.id).text;
  const submit = event => {
    event.preventDefault();
    const name = m.name.trim();
    if (m.custom && name.length < 3) { setError("Scrivi un nome di almeno tre lettere."); return; }
    if (m.custom && taken.some(x => x.toLowerCase() === name.toLowerCase())) { setError("C'è già una metodica con questo nome."); return; }
    onSave({ ...m, name });
  };
  return (
    <form className="ios-form" onSubmit={submit} noValidate>
      {error && <div className="notice error" role="alert">{error}</div>}
      {m.custom && (
        <ul className="ios-group"><li className="ios-row stacked">
          <label className="ios-label" htmlFor="pm-name">Nome</label>
          <input id="pm-name" className="ios-input" maxLength={40} autoComplete="off" placeholder="es. Onda 5-3-1" value={m.name} readOnly={readOnly} onChange={e => setM({ ...m, name: e.target.value })} />
        </li></ul>
      )}
      {m.custom && !m.isNew && <p className="ios-foot">Se cambi il nome, le schede già scritte tengono quello di prima.</p>}
      <ul className="ios-group"><li className="ios-row stacked">
        <label className="ios-label" htmlFor="pm-text">Come si esegue</label>
        <textarea id="pm-text" className="ios-area" rows={7} maxLength={2000} placeholder="Lo legge l'atleta quando tocca il nome della metodica" value={m.text} readOnly={readOnly} onChange={e => setM({ ...m, text: e.target.value })} />
      </li></ul>
      {m.custom && (
        <ul className="ios-group"><li className="ios-row stacked">
          <label className="ios-label" htmlFor="pm-rule">Quando proporre l'aumento del carico</label>
          <select id="pm-rule" className="ios-input" value={m.rule} disabled={readOnly} onChange={e => setM({ ...m, rule: e.target.value })}>
            {Object.entries(PROGRESSION_RULES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </li></ul>
      )}
      {!readOnly && <button type="submit" className="btn block">{m.isNew ? "Aggiungi" : "Fatto"}</button>}
      {!readOnly && base && m.text !== base && <button type="button" className="btn link" onClick={() => setM({ ...m, text: base })}>Rimetti il testo di base</button>}
      {!readOnly && m.custom && !m.isNew && <button type="button" className="btn link danger" onClick={() => onRemove(m.id)}>Elimina questa metodica</button>}
    </form>
  );
}
