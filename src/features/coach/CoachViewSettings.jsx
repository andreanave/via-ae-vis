import { useCoachPrefs } from "../../lib/coachPrefs.js";

// Voci dell'anteprima «Dall'ultima visita» (Nave 13/12: personalizzabile, con la rotella).
export const PREVIEW_ITEMS = [
  { key: "sedute", label: "Sedute fatte e saltate" },
  { key: "record", label: "Record sui carichi" },
  { key: "peso", label: "Peso" },
  { key: "saltate", label: "Dettaglio delle sedute saltate" },
  { key: "note", label: "Note dell'atleta" },
  { key: "checkin", label: "Check-in arrivati" },
];
export const DEFAULT_PREVIEW = PREVIEW_ITEMS.map(i => i.key);
// Storico report (Nave 19/12): non più 3 o 6 settimane ma 1, 2 o 3 mesi; le settimane si possono poi nascondere una per una.
export const REPORT_SPANS = [{ weeks: 4, label: "1 mese" }, { weeks: 9, label: "2 mesi" }, { weeks: 13, label: "3 mesi" }];
export const REPORT_WEEKS = REPORT_SPANS.map(x => x.weeks);
export const reportSpan = n => REPORT_SPANS.reduce((best, x) => (Math.abs(x.weeks - (Number(n) || 4)) < Math.abs(best.weeks - (Number(n) || 4)) ? x : best), REPORT_SPANS[0]);

// Che cosa cambia nel riquadro in cima alla scheda dell'atleta (lo si vede chiudendo questo foglio).
const STYLE_HINTS = {
  list: "Elenco: una riga per ogni novità, una sotto l'altra.",
  tiles: "Riquadri: ogni novità in un riquadro, affiancati due per riga (di più su computer).",
  off: "Nascosta: il riquadro sparisce dalla scheda dell'atleta. Lo riaccendi dal menu ⋯ > «Cosa mostrare».",
};

const Switch = ({ label, hint, checked, onChange, disabled }) => (
  <li>
    <label className="ios-row"><span className="ios-label">{label}{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" className="ios-switch" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
    </label>
  </li>
);

// Che cosa vede il coach nella scheda di ogni atleta (Nave 13/12). Vale per tutti i suoi atleti e su ogni dispositivo.
// part: "all" | "preview" (solo l'anteprima, dalla rotella del riquadro).
export default function CoachViewSettings({ professionalId, readOnly, part = "all" }) {
  const [prefs, update] = useCoachPrefs(professionalId);
  const keys = prefs.previewKeys || DEFAULT_PREVIEW;
  const toggleKey = (k, on) => update({ previewKeys: DEFAULT_PREVIEW.filter(x => (x === k ? on : keys.includes(x))) });
  const style = prefs.previewStyle || "list";
  return (
    <div className="ios-form coach-view-settings">
      <p className="muted hint" style={{ margin: "0 0.5rem" }}>Vale per tutti i tuoi atleti, su telefono e computer.</p>
      <h3 className="ios-header">Anteprima «Dall'ultima visita»</h3>
      <ul className="ios-group">
        {PREVIEW_ITEMS.map(i => <Switch key={i.key} label={i.label} checked={keys.includes(i.key)} disabled={readOnly} onChange={on => toggleKey(i.key, on)} />)}
      </ul>
      <h3 className="ios-header">Come mostrarla</h3>
      <div className="seg" role="group" aria-label="Stile dell'anteprima" style={{ alignSelf: "flex-start" }}>
        {[["list", "Elenco"], ["tiles", "Riquadri"], ["off", "Nascosta"]].map(([k, l]) => (
          <button key={k} type="button" className="seg-btn" aria-pressed={style === k} disabled={readOnly} onClick={() => update({ previewStyle: k })}>{l}</button>
        ))}
      </div>
      <p className="muted hint preview-style-hint">{STYLE_HINTS[style]}</p>
      {part === "all" && (
        <>
          <h3 className="ios-header">Età di dieta e scheda</h3>
          <ul className="ios-group">
            <Switch label="Da quanto dura la dieta" hint="«Stessa dieta da…» sotto il nome e nell'elenco" checked={prefs.planAgeDiet} disabled={readOnly} onChange={v => update({ planAgeDiet: v })} />
            <Switch label="Da quanto non cambiano gli esercizi" hint="Spegnilo se cambi solo serie o metodi, non la scheda" checked={prefs.planAgeProgram} disabled={readOnly} onChange={v => update({ planAgeProgram: v })} />
          </ul>
          <h3 className="ios-header">Cambi di piano nel report</h3>
          <ul className="ios-group">
            <Switch label="Cambi di dieta" hint="Segni sui grafici e pulsante «Cambio di dieta»" checked={prefs.planChangesDiet} disabled={readOnly} onChange={v => update({ planChangesDiet: v })} />
            <Switch label="Cambi di scheda" hint="Segni sui grafici e pulsante «Cambio di scheda»" checked={prefs.planChangesProgram} disabled={readOnly} onChange={v => update({ planChangesProgram: v })} />
          </ul>
          <h3 className="ios-header">Storico report</h3>
          <div className="seg" role="group" aria-label="Settimane nello storico" style={{ alignSelf: "flex-start" }}>
            {REPORT_SPANS.map(x => (
              <button key={x.weeks} type="button" className="seg-btn" aria-pressed={reportSpan(prefs.reportWeeks).weeks === x.weeks} disabled={readOnly} onClick={() => update({ reportWeeks: x.weeks })}>{x.label}</button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
