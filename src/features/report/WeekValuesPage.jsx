import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useActor } from "../../lib/assist.jsx";
import { addDays, formatNumber, weekEndFor } from "../../lib/checkinMath.js";
import { bristolList, formatDuration, GROUP_LABELS } from "../../lib/checkinFields.js";
import { formatDay, todayIso } from "../../lib/format.js";
import { averageText, weekTable } from "../../lib/reportWeek.js";
import { loadEntries, loadSettings } from "../checkin/checkinApi.js";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Band from "../../ui/Band.jsx";
import { ownsModule } from "../../lib/soloState.js";
import "../../styles/ritocchi-2512.css";

const dayLetter = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { weekday: "narrow" });
// Valore breve di un giorno nella striscia della voce.
const short = (v, field) => {
  if (v === null || v === undefined) return null;
  if (field.type === "text") return "✓";
  if (field.type === "choice") return "●";
  if (field.format === "duration") return formatDuration(v).replace(" h ", "h").replace(" min", "").replace(" h", "h");
  if (field.type === "bristol") { const l = bristolList(v); return l.length ? String(l.length) : "0"; }
  return formatNumber(v, field);
};

// Valori della settimana (vocale/prove Nave 5/12): la media in grande e la striscia dei
// sette giorni. Dal 25/12 una scheda per argomento con le voci in fila, così la settimana si legge in un colpo d'occhio. Si torna al Report con la freccia.
export default function WeekValuesPage() {
  const actor = useActor();
  const [state, setState] = useState(undefined);
  const today = todayIso();
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    let active = true;
    (async () => {
      const config = await loadSettings(actor.id);
      if (!config) { if (active) setState(null); return; }
      const end = addDays(weekEndFor(today, config.weekday), -7 * offset);
      const entries = await loadEntries(actor.id, addDays(end, -6), end);
      if (active) setState({ week: weekTable(config, entries, end), end });
    })().catch(() => active && setState(null));
    return () => { active = false; };
  }, [actor.id, today, offset]);

  const week = state?.week;
  const visible = week ? week.rows.filter(r => r.key !== "bowel_frequency" || !week.rows.some(x => x.key === "bristol")) : [];
  // Ogni argomento una volta sola, nell'ordine in cui compare: il coach può alternare le voci (Corpo, Sonno, Corpo…).
  const groups = [...new Set(visible.map(r => r.field.group))];
  return (
    <section className="hf-page hf-flow week-values">
      <Band back={{ to: "/report", label: "Report" }} eyebrow={state ? `${formatDay(addDays(state.end, -6))} – ${formatDay(state.end)}` : "Settimana"} title="Valori della settimana"
        actions={<>
          <button type="button" className="icon-btn on-band" aria-label="Settimana prima" onClick={() => setOffset(o => o + 1)}><ChevronLeft size={20} strokeWidth={2} aria-hidden="true" /></button>
          <button type="button" className="icon-btn on-band" aria-label="Settimana dopo" disabled={offset === 0} onClick={() => setOffset(o => Math.max(0, o - 1))}><ChevronRight size={20} strokeWidth={2} aria-hidden="true" /></button>
        </>} />
      {state === undefined && <p className="muted">Caricamento…</p>}
      {state === null && <p>{ownsModule("checkin") ? <>Non hai ancora scelto le voci del Report. <Link to="/report/domande">Sceglile adesso</Link></> : "Il tuo coach non ha ancora scelto le voci del Report."}</p>}
      {groups.map(g => (
        <section key={g} className="wv-group" aria-labelledby={`wv-${g}`}>
          <h2 id={`wv-${g}`}>{GROUP_LABELS[g]}</h2>
          <ol className="wv-days" aria-hidden="true">
            {week.days.map(d => <li key={d} className={`wv-dow${d === today ? " today" : ""}`}>{dayLetter(d)}</li>)}
          </ol>
          {visible.filter(r => r.field.group === g).map(r => {
            const big = r.value === null || r.value === undefined || r.field.type === "text" || r.field.type === "choice" ? null
              : r.field.format === "duration" ? formatDuration(r.value) : formatNumber(r.value, r.field);
            const avg = averageText(r, formatNumber);
            // Il valore è già scritto in grande: sotto il nome resta solo da quanti giorni viene.
            const cut = big ? avg.indexOf(" · ") : -1;
            return (
              <article key={r.key} className="wv-row">
                <header className="wv-head">
                  <span className="wv-label">{r.field.label}<small>{cut < 0 ? avg : avg.slice(cut + 3)}</small></span>
                  {big && (
                    <span className="wv-big num">{big}{r.field.unit && r.field.format !== "duration" && r.field.type !== "scale" ? <small> {r.field.unit}</small> : r.field.type === "scale" ? <small> / {r.field.max}</small> : null}</span>
                  )}
                </header>
                <ol className="wv-strip" aria-label={`${r.field.label}, giorno per giorno`}>
                  {week.days.map((d, k) => {
                    const v = short(r.values[k], r.field);
                    return (
                      <li key={d} className={`${v === null ? "empty" : "on"}${d === today ? " today" : ""}`} aria-label={`${formatDay(d)}: ${v ?? "nessun dato"}`}>
                        <span className="wv-val num">{v ?? "·"}</span>
                      </li>
                    );
                  })}
                </ol>
              </article>
            );
          })}
        </section>
      ))}
      {visible.length > 0 && <p className="muted hint">Le medie si calcolano da sole con quello che inserisci ogni giorno.</p>}
    </section>
  );
}
