import Sheet from "../../ui/Sheet.jsx";
import { APPROACHES } from "../../lib/programEdit.js";
import { REP_MODES } from "./ExerciseSheet.jsx";

// Metodiche che il coach usa (Nave 19/12): quelle spente non compaiono nel menu «Approccio» delle sue schede.
// Insieme, il modo di partenza delle ripetizioni di un esercizio nuovo (per Rugge «Da – a»).
// Valgono per tutte le schede del coach e si salvano nelle sue preferenze.
export default function MethodsSheet({ open, onClose, prefs, update }) {
  const hidden = prefs.hiddenApproaches || [];
  const toggle = a => update({ hiddenApproaches: hidden.includes(a) ? hidden.filter(x => x !== a) : [...hidden, a] });
  return (
    <Sheet open={open} onClose={onClose} title="Metodiche che uso">
      <div className="ios-form">
        <p className="ios-foot">Spegni le metodiche che non usi: spariscono dal menu «Approccio» delle tue schede. Quelle già scelte negli esercizi restano.</p>
        <ul className="ios-group">
          {APPROACHES.map(a => (
            <li key={a} className="ios-row">
              <label className="ios-label" htmlFor={`m-${a}`}>{a}</label>
              <input id={`m-${a}`} type="checkbox" role="switch" className="ios-switch" checked={!hidden.includes(a)} onChange={() => toggle(a)} />
            </li>
          ))}
        </ul>
        <h3 className="ios-header">Ripetizioni di un esercizio nuovo</h3>
        <div className="seg" role="radiogroup" aria-label="Ripetizioni di un esercizio nuovo">
          {["range", "fixed", "rm"].map(k => (
            <button key={k} type="button" role="radio" className="seg-btn" aria-checked={(prefs.defaultRepMode || "range") === k} aria-selected={(prefs.defaultRepMode || "range") === k}
              onClick={() => update({ defaultRepMode: k })}>{REP_MODES[k].label}</button>
          ))}
        </div>
        <button type="button" className="btn block" onClick={onClose}>Fatto</button>
      </div>
    </Sheet>
  );
}
