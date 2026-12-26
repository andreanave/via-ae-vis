import { Link } from "react-router-dom";
import { useState } from "react";
import { Check, FileJson, FileSpreadsheet } from "lucide-react";
import { buildXlsx, saveFile } from "../../lib/xlsx.js";
import {
  ALL_KEYS, EXPORT_SECTIONS, PERIODS, REPORT_KEYS, buildSheets, exportFilename, loadExportData, periodRange, readmeSheet,
} from "../../lib/dataExport.js";
import { isAlone } from "../../lib/soloState.js";

// Quali fogli hanno senso con i moduli attivi (Allenamento, Alimentazione, Check-in).
const NEEDS = { sedute: "training", serie: "training", schede: "training", giornalieri: "checkin", settimanali: "checkin", commenti: "checkin", pasti: "nutrition", piani: "nutrition" };
export const sectionsFor = (modules, full = false) => EXPORT_SECTIONS
  .filter(s => (full || !s.full) && (!modules || !NEEDS[s.key] || modules.includes(NEEDS[s.key])));

// Pannello di esportazione: scegli cosa e quale periodo, poi scarica il file Excel.
// mode: "self" (l'atleta, con la copia completa per il GDPR), "athlete" (il coach su un atleta),
// "all" (il coach su tutti i suoi atleti, un foglio per argomento con la colonna Atleta).
export default function ExportPanel({ inSheet = false, mode = "self", athleteIds, names = {}, label, modules = null, me = null }) {
  const full = mode === "self";
  const options = sectionsFor(modules, full);
  const [chosen, setChosen] = useState(() => new Set(options.map(s => s.key).filter(k => full || REPORT_KEYS.includes(k))));
  const [period, setPeriod] = useState(full ? "all" : "3m");
  // Periodo a date libere (Nave 13/12: «anche solo un periodo di un atleta»).
  const today = new Date().toISOString().slice(0, 10);
  const [custom, setCustom] = useState({ from: periodRange("1m").from, to: today });
  const rangeOf = () => (period === "custom" ? custom : periodRange(period));
  const [state, setState] = useState(""); // "" | xlsx | json | done | error
  const [msg, setMsg] = useState("");
  const toggle = key => setChosen(prev => { const n = new Set(prev); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const allOn = options.every(s => chosen.has(s.key));
  const busy = state === "xlsx" || state === "json";

  const periodText = () => {
    const r = rangeOf();
    if (period === "custom") return `Dal ${new Date(`${r.from}T12:00:00`).toLocaleDateString("it-IT")} al ${new Date(`${r.to}T12:00:00`).toLocaleDateString("it-IT")}`;
    const p = PERIODS.find(x => x.key === period);
    return r.from ? `${p.long || p.label} (dal ${new Date(`${r.from}T12:00:00`).toLocaleDateString("it-IT")} al ${new Date(`${r.to}T12:00:00`).toLocaleDateString("it-IT")})` : "Tutto lo storico";
  };

  const run = async kind => {
    setState(kind); setMsg("");
    try {
      const keys = kind === "json" ? options.map(s => s.key) : options.map(s => s.key).filter(k => chosen.has(k));
      const range = kind === "json" ? { from: null, to: null } : rangeOf();
      const raw = await loadExportData({ athleteIds, sections: keys, ...range, me });
      let result;
      if (kind === "json") {
        const body = JSON.stringify({ esportato_il: new Date().toISOString(), contenuto: "Copia completa dei dati personali (GDPR, art. 20)", dati: raw }, null, 2);
        result = await saveFile(new TextEncoder().encode(body), exportFilename(label, "json"), "application/json");
      } else {
        const sheets = buildSheets(raw, { sections: keys, multi: mode === "all", names });
        const title = mode === "self" ? "I tuoi dati" : mode === "all" ? "Report di tutti gli atleti" : `Report di ${label}`;
        const readme = readmeSheet({ title, who: mode === "self" ? null : label, period: periodText(), sheets, gdpr: full });
        result = await saveFile(buildXlsx([readme, ...sheets], { title }), exportFilename(label));
      }
      setState(result === "cancelled" ? "" : "done");
      if (result !== "cancelled") setMsg(kind === "json" ? "Copia completa pronta." : "File Excel pronto.");
    } catch {
      setState("error");
      setMsg("Non sono riuscito a preparare il file. Controlla la connessione e riprova.");
    }
  };

  return (
    <div className="export-panel stack" style={{ gap: "0.5rem" }}>
      {full && (
        <p className="muted hint" style={{ margin: "0 0 0.5rem" }}>
          Scarica in un file Excel quello che hai registrato nell'app: sedute, check-in, piani, chat e anamnesi.
          Il file si prepara qui sul telefono e resta tuo.
        </p>
      )}
      {mode === "all" && (
        <p className="muted hint" style={{ margin: "0 0 0.5rem" }}>
          Un foglio per argomento con tutti i tuoi atleti, la prima colonna dice di chi è la riga. In Excel puoi filtrare per atleta.
        </p>
      )}
      <h3 className="ios-header">Periodo</h3>
      <div className="seg export-period" role="radiogroup" aria-label="Periodo">
        {PERIODS.map(p => (
          <button key={p.key} type="button" role="radio" className="seg-btn" aria-checked={period === p.key} aria-selected={period === p.key}
            onClick={() => setPeriod(p.key)}>{p.label}</button>
        ))}
        <button type="button" role="radio" className="seg-btn" aria-checked={period === "custom"} aria-selected={period === "custom"} onClick={() => setPeriod("custom")}>Date</button>
      </div>
      {period === "custom" && (
        <div className="md-dates">
          <label>Dal <input type="date" className="input" value={custom.from} max={custom.to} onChange={e => e.target.value && setCustom({ ...custom, from: e.target.value })} /></label>
          <label>al <input type="date" className="input" value={custom.to} min={custom.from} max={today} onChange={e => e.target.value && setCustom({ ...custom, to: e.target.value })} /></label>
        </div>
      )}
      <div className="section-head export-head">
        <h3 className="ios-header">Cosa esportare</h3>
        <button type="button" className="ios-foot-link" onClick={() => setChosen(allOn ? new Set() : new Set(options.map(s => s.key)))}>
          {allOn ? "Togli tutto" : "Scegli tutto"}</button>
      </div>
      <ul className="ios-group" aria-label="Fogli del file">
        {options.map(s => (
          <li key={s.key}>
            <button type="button" className="ios-row export-row" role="checkbox" aria-checked={chosen.has(s.key)} onClick={() => toggle(s.key)}>
              <span className={`export-box${chosen.has(s.key) ? " on" : ""}`} aria-hidden="true">{chosen.has(s.key) && <Check size={15} strokeWidth={3} />}</span>
              <span className="ios-label">{s.label}{s.hint && <small>{s.hint}</small>}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className={inSheet ? "sheet-cta" : "export-actions"}>
        <button type="button" className="btn block" disabled={busy || chosen.size === 0} onClick={() => run("xlsx")}>
          <FileSpreadsheet strokeWidth={1.5} aria-hidden="true" />{state === "xlsx" ? "Preparo il file…" : "Scarica in Excel"}
        </button>
        {full && (
          <button type="button" className="btn secondary block" disabled={busy} onClick={() => run("json")}>
            <FileJson strokeWidth={1.5} aria-hidden="true" />{state === "json" ? "Preparo la copia…" : "Copia completa (.json)"}
          </button>
        )}
        {msg && <p className={state === "error" ? "error" : "muted"} role={state === "error" ? "alert" : "status"} style={{ margin: 0 }}>{msg}</p>}
      </div>
      {full && (
        <p className="muted hint" style={{ margin: "0.5rem 0 0" }}>
          Il .json contiene tutto, da sempre, in un formato che altri programmi sanno leggere (diritto alla portabilità).
          {isAlone() ? <><Link to="/autonomia">Elimina il mio account</Link></> : <><Link to="/privacy">Chiedi la cancellazione dell'account</Link></>}
        </p>
      )}
    </div>
  );
}
