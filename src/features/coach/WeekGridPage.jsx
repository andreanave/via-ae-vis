import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, Check, ChevronLeft, ChevronRight, Dumbbell, Eye, Send, UsersRound, X, ListChecks } from "lucide-react";
import Filters from "../../ui/desk/Filters.jsx";
import Avatar from "../../ui/Avatar.jsx";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { addDays } from "../../lib/checkinMath.js";
import { callName, nameWithNickname, todayIso } from "../../lib/format.js";
import { newId } from "../../lib/trainingOutbox.js";
import { DEFAULT_NUDGE, buildWeekGrid, mondayOf, nudgeText } from "../../lib/weekGrid.js";
import Band from "../../ui/Band.jsx";
import Sheet from "../../ui/Sheet.jsx";
import { loadGroups, loadLinks } from "./announcementsApi.js";
import "../../styles/comunicati-1112.css";

const DAY_NAMES = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
const dm = iso => { const d = new Date(`${iso}T12:00:00`); return `${d.getDate()}/${d.getMonth() + 1}`; };

// La settimana di tutti gli atleti in una griglia (Nave 11/12: «una panoramica tanto da poter nel caso mandare
// anche dei solleciti»): sedute fatte o mancate, check-in del mattino e della sera, report settimanale.
export default function WeekGridPage() {
  const actor = useActor();
  const readOnly = actor.assisting;
  const today = todayIso();
  const [monday, setMonday] = useState(() => mondayOf(today));
  const [links, setLinks] = useState(null);
  const [groups, setGroups] = useState([]);
  const [group, setGroup] = useState("all");
  const [onlyMissing, setOnlyMissing] = useState(false);
  // Cosa vedere nelle caselle (Nave 13/12): sedute, check-in o entrambi.
  const [show, setShow] = useState("both");
  const [data, setData] = useState(null);
  const [picked, setPicked] = useState([]);
  const [nudging, setNudging] = useState(false);

  useEffect(() => {
    loadLinks(actor.id).then(setLinks).catch(() => setLinks([]));
    loadGroups(actor.id).then(setGroups).catch(() => {});
  }, [actor.id]);

  const load = useCallback(async () => {
    if (!links) return;
    setData(null);
    const ids = links.map(l => l.id);
    if (!ids.length) { setData({ workouts: [], entries: [], weeklies: [], programs: [] }); return; }
    const sunday = addDays(monday, 6);
    const [workouts, entries, weeklies, programs] = await Promise.all([
      supabase.from("workout_logs").select("athlete_id, performed_on, status").in("athlete_id", ids).gte("performed_on", monday).lte("performed_on", sunday).then(r => r.data || []),
      supabase.from("daily_entries").select("athlete_id, day, moment, status").in("athlete_id", ids).gte("day", monday).lte("day", sunday).then(r => r.data || []),
      supabase.from("weekly_checkins").select("athlete_id, week_end, status").in("athlete_id", ids).gte("week_end", monday).lte("week_end", sunday).then(r => r.data || []),
      supabase.from("programs").select("athlete_id, status, training_weekdays").in("athlete_id", ids).eq("status", "active").then(r => r.data || []),
    ]);
    setData({ workouts, entries, weeklies, programs });
  }, [links, monday]);
  useEffect(() => { load().catch(() => setData({ workouts: [], entries: [], weeklies: [], programs: [] })); }, [load]);

  const inGroup = groups.find(g => g.id === group);
  const rows = useMemo(() => {
    if (!links || !data) return null;
    // In pausa: niente solleciti (Nave 11/12), quindi fuori dalla griglia.
    const athletes = links.filter(l => !l.pauseState && (!inGroup || inGroup.links.includes(l.linkId)));
    return buildWeekGrid({ athletes, ...data, monday, today }).filter(r => !onlyMissing || r.missing.length);
  }, [links, data, monday, today, inGroup, onlyMissing]);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const behind = rows?.filter(r => r.missing.length) || [];
  const toggle = id => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));
  const chosen = (rows || []).filter(r => picked.includes(r.athlete.linkId));

  return (
    <section className="hf-page week-grid-page">
      <Band eyebrow={`${dm(monday)} – ${dm(addDays(monday, 6))}`} title="Settimana degli atleti"
        sub="Sedute, check-in e report di tutti: da qui puoi mandare un sollecito in chat a chi è indietro." />
      <div className="hf-cards">
        {/* Barra unica (Nave 13/12): settimana a pillola con le frecce, filtri a menu come nell'elenco atleti. */}
        <div className="week-grid-tools v2">
          <div className="week-pill" role="group" aria-label="Settimana">
            <button type="button" className="icon-btn" aria-label="Settimana prima" onClick={() => { setMonday(addDays(monday, -7)); setPicked([]); }}><ChevronLeft size={18} /></button>
            <button type="button" className="week-pill-label" disabled={monday === mondayOf(today)} onClick={() => { setMonday(mondayOf(today)); setPicked([]); }}
              title="Torna a questa settimana"><CalendarDays size={15} strokeWidth={1.75} aria-hidden="true" />{monday === mondayOf(today) ? "Questa settimana" : `${dm(monday)} – ${dm(addDays(monday, 6))}`}</button>
            <button type="button" className="icon-btn" aria-label="Settimana dopo" disabled={monday >= mondayOf(today)} onClick={() => { setMonday(addDays(monday, 7)); setPicked([]); }}><ChevronRight size={18} /></button>
          </div>
          <Filters items={[
            groups.length > 0 && { label: "Gruppo", icon: UsersRound, anyLabel: "Tutti i gruppi", value: group === "all" ? "" : group, onChange: v => setGroup(v || "all"),
              options: groups.map(g => ({ value: g.id, label: g.name, count: g.links.length })) },
            { label: "Mostra", icon: Eye, value: show, rest: "both", onChange: setShow,
              options: [{ value: "both", label: "Sedute e check-in" }, { value: "training", label: "Solo sedute" }, { value: "checkin", label: "Solo check-in" }] },
          ]} />
          <button type="button" className="fm-btn" aria-pressed={onlyMissing} onClick={() => setOnlyMissing(v => !v)}>
            Solo chi è indietro <span className="num">{behind.length}</span>
          </button>
          {!readOnly && behind.length > 0 && (
            <button type="button" className="fm-btn" onClick={() => setPicked(behind.map(r => r.athlete.linkId))}>
              <ListChecks size={16} strokeWidth={1.75} aria-hidden="true" />Scegli chi è indietro
            </button>
          )}
        </div>

        {!rows && <p className="muted">Caricamento…</p>}
        {rows?.length === 0 && <p className="muted">{onlyMissing ? "Nessuno è indietro questa settimana." : "Nessun atleta."}</p>}
        {rows?.length > 0 && (
          <div className="hf-card week-grid-card">
            <div className="table-scroll">
              <table className="wgrid">
                <thead>
                  <tr>
                    <th scope="col" className="wg-name">Atleta</th>
                    {days.map((d, i) => <th key={d} scope="col" className={d === today ? "today" : ""}>{DAY_NAMES[i]}<small>{dm(d)}</small></th>)}
                    <th scope="col">Sedute</th>
                    <th scope="col">Report</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.athlete.linkId} className={r.missing.length ? "behind" : ""}>
                      <th scope="row" className="wg-name">
                        <label className="wg-pick">
                          {!readOnly && <input type="checkbox" checked={picked.includes(r.athlete.linkId)} onChange={() => toggle(r.athlete.linkId)}
                            aria-label={`Scegli ${r.athlete.full_name} per il sollecito`} />}
                          <span>
                            <Link to={`/atleti/${r.athlete.id}`} className="wg-who"><Avatar id={r.athlete.id} path={r.athlete.avatar_path ?? undefined} name={r.athlete.full_name} className="avatar xs" />{nameWithNickname(r.athlete.full_name, r.athlete.nickname) || "Atleta"}</Link>
                            {r.missing.length > 0 && <small>Manca {r.missing.join(", ")}</small>}
                          </span>
                        </label>
                      </th>
                      {r.cells.map(c => (
                        <td key={c.day} className={`wg-cell${c.today ? " today" : ""}${c.future ? " future" : ""}`}>
                          <Cell c={c} training={r.training && show !== "checkin"} checkin={r.checkin && show !== "training"} />
                        </td>
                      ))}
                      <td className="num wg-count">{r.training ? `${r.done}/${r.planned}` : "—"}</td>
                      <td className={`wg-weekly ${r.weekly || ""}`}>{{ sent: "Inviato", draft: "Bozza", missing: "Manca", pending: "—" }[r.weekly] || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted hint wg-legend">
              <span><Dumbbell size={13} aria-hidden="true" /> seduta fatta</span>
              <span><i className="wg-ring missed" /> prevista e non fatta</span>
              <span><i className="wg-ring" /> prevista</span>
              <span><i className="wg-dot on" /><i className="wg-dot on" /> check-in mattino e sera</span>
            </p>
          </div>
        )}
      </div>

      {/* La barra compare solo quando hai scelto qualcuno, così non copre le ultime righe. */}
      {!readOnly && chosen.length > 0 && (
        <div className="sticky-actions wg-actions" role="region" aria-label="Atleti scelti">
          <button type="button" className="btn ghost" onClick={() => setPicked([])}>Annulla</button>
          <button type="button" className="btn" onClick={() => setNudging(true)}>
            <Send size={16} strokeWidth={2} aria-hidden="true" />{chosen.length === 1 ? "Sollecita 1 atleta" : `Sollecita ${chosen.length} atleti`}
          </button>
        </div>
      )}
      <NudgeSheet open={nudging} onClose={() => setNudging(false)} rows={chosen} professionalId={actor.id} onSent={() => setPicked([])} />
    </section>
  );
}

function Cell({ c, training, checkin }) {
  const label = [
    training && (c.workout === "done" ? "seduta fatta" : c.workout === "skipped" ? "seduta saltata" : c.planned ? (c.future ? "seduta prevista" : "seduta non fatta") : null),
    checkin && !c.future && `check-in ${c.morning ? "mattino ✓" : "mattino no"}, ${c.evening ? "sera ✓" : "sera no"}`,
  ].filter(Boolean).join(", ");
  return (
    <span className="wg-cell-in" title={label} aria-label={label || "niente"}>
      {training && (c.workout === "done" ? <span className="wg-done"><Check size={14} strokeWidth={2.5} /></span>
        : c.workout === "skipped" ? <span className="wg-skip"><X size={13} strokeWidth={2.5} /></span>
          : c.planned ? <i className={`wg-ring${!c.future && !c.today ? " missed" : ""}`} /> : <i className="wg-none" />)}
      {checkin && !c.future && <span className="wg-dots"><i className={`wg-dot${c.morning ? " on" : ""}`} /><i className={`wg-dot${c.evening ? " on" : ""}`} /></span>}
    </span>
  );
}

// Sollecito: lo stesso testo per tutti, con {nome} e {manca} riempiti per ognuno, nella chat privata.
function NudgeSheet({ open, onClose, rows, professionalId, onSent }) {
  const [template, setTemplate] = useState(DEFAULT_NUDGE);
  const [state, setState] = useState("");
  useEffect(() => { if (open) setState(""); }, [open]);
  const send = async () => {
    setState("sending");
    const msgs = rows.map(r => ({
      id: newId(), care_link_id: r.athlete.linkId, sender_id: professionalId,
      body: nudgeText(template, callName(r.athlete.full_name, r.athlete.nickname), r.missing),
    }));
    const { error } = await supabase.from("messages").insert(msgs);
    if (error) { setState("error"); return; }
    setState("sent"); onSent();
  };
  const first = rows[0];
  return (
    <Sheet open={open} onClose={onClose} title={rows.length === 1 ? "Sollecito" : `Sollecito a ${rows.length} atleti`}>
      <div className="ios-form">
        {state === "sent" ? (
          <div className="notice" role="status"><Check size={16} strokeWidth={2} aria-hidden="true" /> Mandato nella chat di {rows.length === 1 ? "1 atleta" : `${rows.length} atleti`}.</div>
        ) : (
          <>
            <p className="muted hint" style={{ margin: "0 0.5rem" }}>Arriva nella chat privata di ognuno. {"{nome}"} e {"{manca}"} si riempiono da soli per ogni atleta.</p>
            <textarea className="ios-area big" rows={5} maxLength={1500} value={template} onChange={e => setTemplate(e.target.value)} aria-label="Testo del sollecito" />
            {first && (
              <>
                <h3 className="ios-header">Anteprima per {callName(first.athlete.full_name, first.athlete.nickname)}</h3>
                <p className="ann-quote pre">{nudgeText(template, callName(first.athlete.full_name, first.athlete.nickname), first.missing)}</p>
              </>
            )}
            {state === "error" && <div className="notice error" role="alert">Non riesco a mandarlo. Riprova.</div>}
            <div className="sheet-cta">
              <button type="button" className="btn block" disabled={!template.trim() || !rows.length || state === "sending"} onClick={send}>
                <Send size={16} strokeWidth={2} aria-hidden="true" />{state === "sending" ? "Invio…" : `Manda a ${rows.length === 1 ? "1 atleta" : `${rows.length} atleti`}`}
              </button>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}
