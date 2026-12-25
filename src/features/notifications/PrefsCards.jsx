import { isAlone } from "../../lib/soloState.js";
import { useId } from "react";
import { ATHLETE_CATEGORIES, CATEGORY_ICONS, COACH_CATEGORIES } from "../../lib/notificationKinds.js";

// Cosa fa suonare il telefono: un interruttore per categoria. Nell'app gli avvisi restano sempre tutti.
export function CategoryList({ professional, modules = null, prefs, change, readOnly = false }) {
  const list = (professional ? COACH_CATEGORIES : ATHLETE_CATEGORIES).filter(c => (!c.module || !modules || modules.has(c.module)) && !(isAlone() && c.coach));
  const toggle = (key, on) => change({ muted: on ? prefs.muted.filter(k => k !== key) : [...prefs.muted, key] });
  return (
    <ul className="ios-group nt-cats">
      {list.map(({ key, label, hint }) => {
        const Icon = CATEGORY_ICONS[key];
        return (
          <li key={key}>
            <label className="ios-row nt-row">
              <span className={`nt-icon c-${key}`} aria-hidden="true"><Icon size={18} strokeWidth={1.75} /></span>
              <span className="nt-label">{label}<small>{hint}</small></span>
              <input type="checkbox" role="switch" className="ios-switch" checked={!prefs.muted.includes(key)} disabled={readOnly}
                onChange={e => toggle(key, e.target.checked)} />
            </label>
          </li>
        );
      })}
    </ul>
  );
}

// Fascia oraria in cui il telefono non suona: gli avvisi arrivano alla fine, tutti insieme.
export function QuietHours({ prefs, change, readOnly = false, professional = false }) {
  const id = useId();
  return (
    <>
      <ul className="ios-group nt-quiet">
        <li>
          <label className="ios-row nt-row">
            <span className="nt-label">Non disturbare<small>Gli avvisi aspettano la fine e arrivano insieme</small></span>
            <input type="checkbox" role="switch" className="ios-switch" checked={prefs.quiet_on} disabled={readOnly} onChange={e => change({ quiet_on: e.target.checked })} />
          </label>
        </li>
        {prefs.quiet_on && [["quiet_from", "Dalle"], ["quiet_to", "Alle"]].map(([key, label]) => (
          <li key={key} className="ios-row nt-row">
            <label className="nt-label" htmlFor={`${id}-${key}`}>{label}</label>
            <input id={`${id}-${key}`} type="time" className="input nt-time" value={prefs[key]} disabled={readOnly}
              onChange={e => e.target.value && change({ [key]: e.target.value })} />
          </li>
        ))}
      </ul>
      {prefs.quiet_on && (
        <p className="ios-foot">{professional ? "Appuntamenti e riepilogo arrivano lo stesso all'ora scelta." : "Appuntamenti, promemoria del report, integratori e fine del recupero arrivano lo stesso: hanno un orario scelto da te."}</p>
      )}
    </>
  );
}

export function SaveState({ state }) {
  if (state === "saved") return <p className="muted hint" role="status">Salvato.</p>;
  if (state === "error") return <p className="error" role="alert">Non sono riuscito a salvare. Riprova.</p>;
  if (state === "failed") return <p className="error" role="alert">Non riesco a leggere le tue scelte. Riprova tra poco.</p>;
  return null;
}
