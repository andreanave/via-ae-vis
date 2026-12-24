import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase.js";
import { addDays, formatNumber, groupEntries, weekDays, weekEndFor } from "../../lib/checkinMath.js";
import { FIELD_BY_KEY } from "../../lib/checkinFields.js";
import { formatDay, todayIso } from "../../lib/format.js";
import { compareWeeks, diffLabel } from "../../lib/weekCompare.js";
import { loadEntries } from "./checkinApi.js";

const WEEKS = 26;
const dm = iso => { const d = new Date(`${iso}T12:00:00`); return `${d.getDate()}/${d.getMonth() + 1}`; };
const range = end => `${formatDay(weekDays(end)[0])} – ${formatDay(end)}`;
const shortRange = end => `${dm(weekDays(end)[0])}–${dm(end)}`;

// Due settimane di check-in una accanto all'altra, scelte dal coach (Nave 11/12). Per i numeri c'è la differenza.
export default function WeekCompare({ athleteId, config }) {
  const currentEnd = weekEndFor(todayIso(), config.weekday);
  const ends = useMemo(() => Array.from({ length: WEEKS }, (_, i) => addDays(currentEnd, -7 * i)), [currentEnd]);
  const [a, setA] = useState(ends[1]);
  const [b, setB] = useState(ends[0]);
  const [data, setData] = useState(null);

  useEffect(() => {
    let active = true;
    const first = addDays(ends.at(-1), -6);
    Promise.all([
      loadEntries(athleteId, first, currentEnd),
      supabase.from("weekly_checkins").select("*").eq("athlete_id", athleteId).gte("week_end", first).then(r => r.data || []),
    ]).then(([rows, weeklies]) => active && setData({ byDay: groupEntries(rows), weeklies }))
      .catch(() => active && setData({ byDay: {}, weeklies: [], error: true }));
    return () => { active = false; };
  }, [athleteId, ends, currentEnd]);

  const result = useMemo(() => (data ? compareWeeks({ keys: [...new Set([...config.weekly.map(w => w.key), ...[...config.morning, ...config.evening].filter(k => FIELD_BY_KEY[k]?.type === "choice")])], byDay: data.byDay, weeklies: data.weeklies, a, b }) : null), [data, config, a, b]);
  const confirmed = end => data?.weeklies.some(w => w.week_end === end && w.status === "confirmed");
  const label = end => `${end === currentEnd ? "Questa settimana" : range(end)}${confirmed(end) ? " ✓" : ""}`;
  const statusText = s => (s === "confirmed" ? "Inviato" : s ? "Bozza" : "—");

  return (
    <div className="week-compare">
      <div className="week-compare-pick">
        {[["A", a, setA], ["B", b, setB]].map(([name, value, set]) => (
          <label key={name} className="week-compare-field">
            <span className="eyebrow">Settimana {name}</span>
            <select value={value} onChange={e => set(e.target.value)} aria-label={`Settimana ${name}`}>
              {ends.map(end => <option key={end} value={end}>{label(end)}</option>)}
            </select>
          </label>
        ))}
      </div>
      {!result && <p className="muted">Caricamento…</p>}
      {data?.error && <div className="notice error">Non riesco a caricare i check-in. Riprova tra poco.</div>}
      {result && (
        <>
          <div className="table-scroll">
            <table className="data-table week-compare-table">
              <thead>
                <tr>
                  <th>Voce</th>
                  <th className="n">A<small>{shortRange(a)}</small></th>
                  <th className="n">B<small>{shortRange(b)}</small></th>
                  <th className="n">Diff.</th>
                </tr>
              </thead>
              <tbody>
                <tr className="muted">
                  <th scope="row">Report</th>
                  <td className="n">{statusText(result.status.a)}</td>
                  <td className="n">{statusText(result.status.b)}</td>
                  <td />
                </tr>
                {result.numeric.map(r => (
                  <tr key={r.key}>
                    <th scope="row">{r.field.label}{r.field.unit ? ` (${r.field.unit})` : ""}</th>
                    <td className="n num">{formatNumber(r.a.value, r.field)}{r.a.origin === "override" ? " *" : ""}</td>
                    <td className="n num">{formatNumber(r.b.value, r.field)}{r.b.origin === "override" ? " *" : ""}</td>
                    <td className={`n num diff${r.diff > 0 ? " up" : r.diff < 0 ? " down" : ""}`}>
                      {diffLabel(r.diff, r.field)}{r.diff && r.field.format === "duration" ? " h" : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted hint" style={{ margin: 0 }}>* = valore corretto dall'atleta · ✓ = report confermato. Le settimane confermate mostrano i valori del giorno dell'invio.</p>
          {(result.texts.length > 0 || result.notes.a || result.notes.b) && (
            <div className="week-compare-texts">
              {result.texts.map(t => (
                <section key={t.key}>
                  <h4>{t.field.label}</h4>
                  <dl>
                    <dt>A</dt><dd>{t.a ? formatNumber(t.a, t.field) : <span className="muted">—</span>}</dd>
                    <dt>B</dt><dd>{t.b ? formatNumber(t.b, t.field) : <span className="muted">—</span>}</dd>
                  </dl>
                </section>
              ))}
              {(result.notes.a || result.notes.b) && (
                <section>
                  <h4>Note dell'atleta</h4>
                  <dl>
                    <dt>A</dt><dd>{result.notes.a || <span className="muted">—</span>}</dd>
                    <dt>B</dt><dd>{result.notes.b || <span className="muted">—</span>}</dd>
                  </dl>
                </section>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
