import { useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { APPROACHES, METHODS, methodsIn } from "../../lib/trainingMethods.js";
import { PROGRESSION_RULES, isChanged } from "../../lib/practice.js";
import { LADDERS } from "../../lib/warmup.js";
import { REP_MODES } from "../training/ExerciseSheet.jsx";
import { Block, Choice, NumberRow, SwitchRow } from "./fields.jsx";

const REST_CHOICES = [30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300];
const restLabel = s => (s < 60 ? `${s}″` : `${Math.floor(s / 60)}′${s % 60 ? ` ${s % 60}″` : ""}`);
const baseLadder = n => LADDERS[n].map(([pct, reps]) => [Math.round(pct * 1000) / 10, reps]);
const baseMethod = name => METHODS.find(m => m.id === methodsIn(name)[0]);

export default function TrainingRules({ rules, parent, set, reset, readOnly }) {
  const t = rules.training;
  const [editing, setEditing] = useState(null); // metodica nel foglio
  const block = keys => ({ changed: !readOnly && isChanged(rules, parent, "training", keys), onReset: () => reset("training", keys) });
  const put = patch => set("training", patch);
  const toggle = name => put({ hiddenMethods: t.hiddenMethods.includes(name) ? t.hiddenMethods.filter(x => x !== name) : [...t.hiddenMethods, name] });
  const toggleRest = s => {
    const next = t.restPresets.includes(s) ? t.restPresets.filter(x => x !== s) : [...t.restPresets, s].sort((a, b) => a - b);
    if (next.length && next.length <= 7) put({ restPresets: next });
  };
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
      <Block title="Metodiche" foot="Quelle spente non compaiono quando scrivi una scheda né nella guida dell'atleta. Dove le hai già usate restano. Tocca il nome per riscrivere la spiegazione."
        {...block(["hiddenMethods", "methodTexts", "customMethods"])}>
        <ul className="ios-group">
          {APPROACHES.map(name => {
            const m = baseMethod(name);
            return (
              <li key={name} className="ios-row">
                <button type="button" className="pm-name" disabled={!m} onClick={() => setEditing({ id: m.id, name, text: t.methodTexts[m.id] || m.text })}>
                  {name}{m && t.methodTexts[m.id] && <small>Spiegazione tua</small>}
                </button>
                <input type="checkbox" role="switch" className="ios-switch" aria-label={`Usa ${name}`} checked={!t.hiddenMethods.includes(name)} disabled={readOnly} onChange={() => toggle(name)} />
              </li>
            );
          })}
        </ul>
        {t.customMethods.length > 0 && (
          <ul className="ios-group">
            {t.customMethods.map(m => (
              <li key={m.id}><button type="button" className="ios-row" onClick={() => setEditing({ ...m, custom: true })}>
                <span className="ios-label">{m.name}<small>Tua · {PROGRESSION_RULES[m.rule].toLowerCase()}</small></span>
                <ChevronRight className="ios-chevron" size={18} strokeWidth={1.75} aria-hidden="true" />
              </button></li>
            ))}
          </ul>
        )}
        {!readOnly && (
          <button type="button" className="btn secondary block" onClick={() => setEditing({ id: `x-${Date.now().toString(36)}`, name: "", text: "", rule: "all", custom: true, isNew: true })}>
            <Plus size={18} strokeWidth={1.75} aria-hidden="true" />Aggiungi una metodica tua
          </button>
        )}
      </Block>

      <div>
        <Block title="Esercizio nuovo" foot="Da dove parte un esercizio quando lo aggiungi a una scheda." {...block(["repMode", "newSets", "newRest", "restPresets"])}>
          <Choice label="Ripetizioni" value={t.repMode} disabled={readOnly} onChange={v => put({ repMode: v })} options={["range", "fixed", "rm"].map(k => [k, REP_MODES[k].label])} />
          <ul className="ios-group">
            <NumberRow label="Serie" value={t.newSets} disabled={readOnly} onChange={v => put({ newSets: v })} />
            <NumberRow label="Recupero" unit="secondi" value={t.newRest} disabled={readOnly} onChange={v => put({ newRest: v })} />
          </ul>
          <p className="ios-foot">Recuperi a scelta rapida, fino a sette:</p>
          <div className="ios-chips pm-wrap" role="group" aria-label="Recuperi a scelta rapida">
            {REST_CHOICES.map(s => (
              <button key={s} type="button" className="chip" aria-pressed={t.restPresets.includes(s)} disabled={readOnly || (!t.restPresets.includes(s) && t.restPresets.length >= 7)} onClick={() => toggleRest(s)}>{restLabel(s)}</button>
            ))}
          </div>
        </Block>

        <Block title="Aumento del carico" foot="Quando l'atleta raggiunge le ripetizioni richieste, l'app gli propone il carico della volta dopo."
          {...block(["progression", "rmBonus", "stepSmall", "stepBig", "stepFrom"])}>
          <ul className="ios-group">
            <SwitchRow label="Proponi l'aumento" checked={t.progression} disabled={readOnly} onChange={v => put({ progression: v })} />
            {t.progression && (
              <>
                <NumberRow label="Carichi leggeri fino a" unit="kg" value={t.stepFrom} disabled={readOnly} onChange={v => put({ stepFrom: v })} />
                <NumberRow label="Aumento sui leggeri" unit="kg" value={t.stepSmall} disabled={readOnly} onChange={v => put({ stepSmall: v })} />
                <NumberRow label="Aumento sugli altri" unit="kg" value={t.stepBig} disabled={readOnly} onChange={v => put({ stepBig: v })} />
                <NumberRow label="Serie target" hint="Ripetizioni oltre le RM per salire di carico" value={t.rmBonus} disabled={readOnly} onChange={v => put({ rmBonus: v })} />
              </>
            )}
          </ul>
        </Block>

        <Block title="Riscaldamento" foot="Percentuale del carico allenante e ripetizioni, in base a quante serie di riscaldamento metti." {...block(["warmup"])}>
          {[1, 2, 3, 4, 5].map(n => (
            <details key={n} className="pm-warm">
              <summary>{n === 1 ? "1 serie" : `${n} serie`}<span className="muted num">{ladder(n).map(([p, r]) => `${String(p).replace(".", ",")}%×${r}`).join("  ")}</span></summary>
              <ul className="ios-group">
                {ladder(n).map(([pct, reps], i) => (
                  <li key={i} className="ios-row">
                    <span className="ios-label">Serie {i + 1}</span>
                    <span className="pm-num"><input className="ios-input num" inputMode="decimal" aria-label={`${n} serie, serie ${i + 1}: percentuale`} disabled={readOnly} value={String(pct).replace(".", ",")}
                      onChange={e => setLadder(n, i, 0, e.target.value.replace(/[^\d.,]/g, "").replace(",", "."))} /><span className="muted">%</span></span>
                    <span className="pm-num"><input className="ios-input num" inputMode="numeric" aria-label={`${n} serie, serie ${i + 1}: ripetizioni`} disabled={readOnly} value={reps}
                      onChange={e => setLadder(n, i, 1, e.target.value.replace(/\D/g, ""))} /><span className="muted">rip.</span></span>
                  </li>
                ))}
              </ul>
            </details>
          ))}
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
