import { ChevronRight, Plus, Trash2 } from "lucide-react";
import { CONFIDENCE_LABEL } from "../../lib/offPlan.js";

// Pasti extra di oggi (Nave 13/12): fuori dai pasti del piano, sommati ai valori del giorno.
// Si correggono toccandoli e si tolgono con il cestino (i totali si ricalcolano senza doppioni).
export default function ExtraMeals({ extras, disabled, onAdd, onOpen, onRemove }) {
  return (
    <section className="hf-card extra-meals" aria-label="Pasti extra di oggi">
      {extras.length > 0 && <h3 className="ios-header">Extra di oggi</h3>}
      {extras.length > 0 && (
        <ul className="hf-rows">
          {extras.map(x => {
            const off = x.log.choices["@composto"].offPlan || {};
            return (
              <li key={x.id} className="extra-row">
                <button type="button" className="hf-row" disabled={disabled} onClick={() => onOpen(x)}>
                  <span className="hf-row-text"><strong>{x.title}</strong>
                    <small className="muted">{x.detail}</small>
                    <small className="muted"><span className="num">≈ {x.macros.kcal} kcal</span>{off.confidence ? ` · attendibilità ${CONFIDENCE_LABEL[off.confidence]}` : ""}</small></span>
                  <ChevronRight size={18} strokeWidth={2} className="ios-chev" aria-hidden="true" />
                </button>
                {!disabled && <button type="button" className="icon-btn" aria-label={`Togli ${x.title}`} onClick={() => onRemove(x)}><Trash2 size={18} strokeWidth={1.75} /></button>}
              </li>
            );
          })}
        </ul>
      )}
      {!disabled && (
        <button type="button" className="hf-row extra-add" onClick={onAdd}>
          <span className="hf-head-icon" aria-hidden="true"><Plus size={16} strokeWidth={2} /></span>
          <span className="hf-row-text"><strong>Pasto extra</strong><small className="muted">In più o al posto di un pasto del piano: foto, descrizione o valori</small></span>
          <ChevronRight size={18} strokeWidth={2} className="ios-chev" aria-hidden="true" />
        </button>
      )}
    </section>
  );
}
