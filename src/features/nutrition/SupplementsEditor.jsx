import { useState } from "react";
import { Pencil, Pill, Plus, Trash2 } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { formatQty } from "../../lib/fiber/planDay.js";
import { WEEKDAY_SHORT } from "./PlanView.jsx";

const UNITS = ["capsula", "compressa", "misurino", "g", "ml", "gocce", "bustina", "cucchiaino", "porzione"];
const SCHEDULES = [["daily", "Tutti i giorni"], ["alternate", "Alterni"], ["weekdays", "Giorni scelti"]];

const scheduleText = s => (s.schedule === "alternate" ? "a giorni alterni"
  : s.schedule === "weekdays" && s.weekdays?.length ? s.weekdays.map(n => WEEKDAY_SHORT[n - 1]).join(", ") : "tutti i giorni");

// Integrazione dell'atleta, separata dalla dieta (Nave 19/12): si cambia dose, momento e giorni senza rifare il piano.
// Salvando nasce una nuova versione del piano, attiva da oggi; quella di prima resta nell'archivio.
export default function SupplementsEditor({ supplements = [], readOnly, onSave }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState([]);
  const [busy, setBusy] = useState(false);
  const start = () => { setList(supplements.map(s => ({ ...s }))); setOpen(true); };
  const patch = (i, p) => setList(l => l.map((s, k) => (k === i ? { ...s, ...p, editedByCoach: true } : s)));
  const save = async () => { setBusy(true); try { if (await onSave(list)) setOpen(false); } finally { setBusy(false); } };

  return (
    <section className="hf-card supp-editor" aria-labelledby="supp-ed-title">
      <div className="hf-head">
        <span className="hf-head-icon" aria-hidden="true"><Pill size={16} strokeWidth={2} /></span>
        <h2 id="supp-ed-title">Integrazione</h2>
        {!readOnly && <button type="button" className="icon-btn" title="Modifica" aria-label="Modifica l'integrazione" onClick={start}><Pencil size={17} strokeWidth={1.75} aria-hidden="true" /></button>}
      </div>
      {supplements.length === 0 ? <p className="muted" style={{ margin: 0 }}>Nessun integratore nel piano attivo.</p> : (
        <ul className="supp-list">
          {supplements.map((s, i) => (
            <li key={`${s.name}-${i}`}>
              <strong>{s.name}</strong>
              <span className="muted">{[s.dose ? formatQty(s.dose) : "", s.moment, scheduleText(s)].filter(Boolean).join(" · ")}</span>
            </li>
          ))}
        </ul>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title="Integrazione" wide>
        <p className="muted hint" style={{ marginTop: 0 }}>Cambia solo gli integratori: la dieta resta la stessa. Le modifiche valgono da oggi e la versione di prima resta nell'archivio.</p>
        <div className="stack" style={{ gap: "1rem" }}>
          {list.map((s, i) => (
            <fieldset key={i} className="supp-edit">
              <legend className="sr-only">{s.name || `Integratore ${i + 1}`}</legend>
              <div className="supp-edit-row">
                <input className="input" aria-label="Nome" placeholder="Nome, es. Creatina" value={s.name || ""} maxLength={80} onChange={e => patch(i, { name: e.target.value })} />
                <button type="button" className="icon-btn" aria-label={`Togli ${s.name || "integratore"}`} onClick={() => setList(l => l.filter((_, k) => k !== i))}>
                  <Trash2 size={18} strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
              <div className="supp-edit-row">
                <input className="input num supp-qty" inputMode="decimal" aria-label="Dose" placeholder="Dose" value={s.dose?.qty ?? ""}
                  onChange={e => { const v = e.target.value.replace(",", "."); patch(i, { dose: v === "" ? null : { ...(s.dose || { unit: "capsula" }), qty: Number(v) || v } }); }} />
                <select className="input" aria-label="Unità" value={s.dose?.unit || "capsula"} onChange={e => patch(i, { dose: { qty: s.dose?.qty ?? 1, ...(s.dose || {}), unit: e.target.value } })}>
                  {[...new Set([...(s.dose?.unit ? [s.dose.unit] : []), ...UNITS])].map(u => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
              <input className="input" aria-label="Quando" placeholder="Quando, es. a colazione, dopo l'allenamento" value={s.moment || ""} maxLength={80} onChange={e => patch(i, { moment: e.target.value })} />
              <div className="seg" role="radiogroup" aria-label="Giorni">
                {SCHEDULES.map(([v, l]) => (
                  <button key={v} type="button" role="radio" aria-checked={(s.schedule || "daily") === v} className="seg-btn"
                    onClick={() => patch(i, { schedule: v, weekdays: v === "weekdays" ? s.weekdays || [1, 3, 5] : undefined })}>{l}</button>
                ))}
              </div>
              {s.schedule === "weekdays" && (
                <div className="supp-days" role="group" aria-label="Giorni della settimana">
                  {WEEKDAY_SHORT.map((d, k) => {
                    const on = (s.weekdays || []).includes(k + 1);
                    return <button key={d} type="button" aria-pressed={on} className={`chip${on ? " on" : ""}`}
                      onClick={() => patch(i, { weekdays: on ? s.weekdays.filter(n => n !== k + 1) : [...(s.weekdays || []), k + 1].sort() })}>{d}</button>;
                  })}
                </div>
              )}
              <input className="input" aria-label="Note" placeholder="Note, es. con acqua, lontano dal caffè" value={s.instructions || ""} maxLength={200} onChange={e => patch(i, { instructions: e.target.value })} />
            </fieldset>
          ))}
          <button type="button" className="btn secondary" onClick={() => setList(l => [...l, { name: "", dose: { qty: 1, unit: "capsula" }, moment: "", schedule: "daily", editedByCoach: true }])}>
            <Plus size={16} strokeWidth={1.75} aria-hidden="true" />Aggiungi un integratore
          </button>
        </div>
        <div className="sheet-cta">
          <button type="button" className="btn block" disabled={busy} onClick={save}>{busy ? "Salvo…" : "Salva, vale da oggi"}</button>
        </div>
      </Sheet>
    </section>
  );
}
