import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarClock, CheckCheck, RotateCcw } from "lucide-react";
import { formatDay, todayIso } from "../../lib/format.js";
import { deviceName } from "../../lib/push.js";
import { rpcErrorMessage } from "../../lib/rpcErrors.js";
import { since } from "../../lib/masterConsole.js";
import Menu from "../../ui/Menu.jsx";
import { Confirm, Facts, Notice, useAction } from "./parts.jsx";
import { closeAccess, fixRecord, loadPerson, loadRecords } from "./masterApi.js";

// Strumenti di verifica nella scheda di una persona: accessi, registrazioni e due account della stessa persona.
// Si vedono giorni, stati e quantità, mai quello che la persona ha scritto o misurato.
const COUNT_LABEL = { daily: "Check-in", weekly: "Settimanali", workout: "Sedute", meal: "Pasti segnati", plan: "Diete", program: "Schede", message: "Messaggi scritti" };
const RECORD_LABEL = { daily: "Check-in", weekly: "Settimanale", workout: "Seduta" };
const MOMENT = { morning: "mattino", evening: "sera" };
const STATUS = { draft: "Bozza", done: "Fatto", confirmed: "Inviato", in_progress: "In corso", skipped: "Saltata" };
const day = d => formatDay(String(d).slice(0, 10));

// Carica quando serve e rilegge a richiesta.
function useLoad(fn, on) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(() => fn().then(d => { setData(d); setError(""); }).catch(e => setError(rpcErrorMessage(e))), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (on) load(); }, [on, load]);
  return { data, error, load };
}

const countRows = (p, short = false) => (p.counts || []).filter(c => c.n > 0).map(c => ({ label: COUNT_LABEL[c.key], value: short ? c.n : `${c.n}, ultimo il ${day(c.last)}` }));

export function AccessCheck({ person, children }) {
  const [open, setOpen] = useState(false);
  const { data: p, error, load } = useLoad(() => loadPerson(person.id), open);
  const { busy, notice, run } = useAction(load);
  return (
    <details className="gx-more" onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>Verifica dell'account</summary>
      <Notice notice={notice || (error ? { tone: "error", text: error } : null)} />
      {!p && !error && <p className="muted">Caricamento…</p>}
      {p && (
        <>
          <Facts rows={[
            { label: "Iscrizione", value: day(p.created_at) },
            { label: "E-mail confermata", value: p.confirmed_at ? day(p.confirmed_at) : "No", tone: p.confirmed_at ? undefined : "bad" },
            { label: "Ultimo accesso con password", value: since(p.last_sign_in_at) },
            p.must_change_password && { label: "Password", value: "Provvisoria, da cambiare", tone: "idle" },
            p.banned && { label: "Accesso", value: "Bloccato", tone: "bad" },
            ...countRows(p),
          ]} />
          <h3>Dove è entrato <span className="muted num">{p.sessions.length}</span></h3>
          <ul className="gx-list">
            {p.sessions.length === 0 && <li className="muted">Nessun accesso aperto.</li>}
            {p.sessions.map(s => (
              <li key={s.id} className="gx-row still"><span>{deviceName(s.agent || "")}<small>Entrato il {day(s.created_at)}, usato {since(s.last_at)}</small></span>
                <button type="button" className="btn ghost sm" disabled={busy} onClick={() => run(() => closeAccess("session", s.id), "Accesso chiuso: su quel dispositivo dovrà rientrare.")}>Fai uscire</button></li>
            ))}
          </ul>
          <h3>Dove riceve le notifiche <span className="muted num">{p.devices.length}</span></h3>
          <ul className="gx-list">
            {p.devices.length === 0 && <li className="muted">Nessun dispositivo.</li>}
            {p.devices.map(d => (
              <li key={d.id} className="gx-row still"><span>{d.agent || "Dispositivo"}<small>{d.last_ok_at ? `Ultima consegna ${since(d.last_ok_at)}` : `Iscritto il ${day(d.created_at)}, mai raggiunto`}</small></span>
                <button type="button" className="btn ghost sm" disabled={busy} onClick={() => run(() => closeAccess("device", d.id), "Dispositivo tolto dalle notifiche.")}>Togli</button></li>
            ))}
          </ul>
        </>
      )}
      {children}
    </details>
  );
}

const recordName = r => `${RECORD_LABEL[r.kind]}${r.kind === "daily" ? ` ${MOMENT[r.label] || r.label}` : r.kind === "workout" && r.label ? ` ${r.label}` : ""}`;

export function RecordsCheck({ person, startOpen = false, onChanged }) {
  const [open, setOpen] = useState(startOpen);
  const box = useRef(null);
  const { data: rows, error, load } = useLoad(() => loadRecords(person.id), open);
  const { busy, notice, setNotice, run } = useAction(async () => { await load(); onChanged(); });
  const [moving, setMoving] = useState(null); // { r, to }
  const [all, setAll] = useState(false);
  const ready = Boolean(rows);
  // Prima quelle che non tornano: data futura o seduta rimasta aperta.
  const odd = r => r.day > todayIso() || (r.kind === "workout" && r.status === "in_progress" && r.day < todayIso());
  const sorted = rows ? [...rows.filter(odd), ...rows.filter(r => !odd(r))] : [];
  // Dai Controlli si arriva qui: la parte giusta deve essere già in vista.
  useEffect(() => { if (startOpen && ready) box.current?.scrollIntoView({ block: "start" }); }, [startOpen, ready]);
  const act = (r, action, to, ok) => { setMoving(null); run(() => fixRecord(r.kind, r.id, action, to), ok); };
  const items = r => [
    r.kind !== "weekly" && { label: "Sposta a un altro giorno", icon: CalendarClock, onSelect: () => { setNotice(null); setMoving({ r, to: r.day > todayIso() ? todayIso() : r.day }); } },
    r.kind === "weekly" && r.status === "confirmed" && { label: "Riapri per correggerlo", icon: RotateCcw, onSelect: () => act(r, "reopen", null, "Settimanale riaperto: può correggerlo e inviarlo di nuovo.") },
    r.kind === "workout" && r.status === "in_progress" && { label: "Segna come finita", icon: CheckCheck, onSelect: () => act(r, "close", null, "Seduta segnata come finita.") },
  ].filter(Boolean);
  return (
    <details ref={box} className="gx-more" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>Registrazioni</summary>
      <p className="muted gx-tight">Per correggere un giorno sbagliato o una seduta rimasta aperta. I valori li vede solo il coach.</p>
      <Notice notice={notice || (error ? { tone: "error", text: error } : null)} />
      {!rows && !error && <p className="muted">Caricamento…</p>}
      {rows?.length === 0 && <p className="muted">Ancora nessuna registrazione.</p>}
      <ul className="gx-list">
        {sorted.slice(0, all ? undefined : 12).map(r => (
          <li key={r.id}>
            <div className="gx-row still">
              <span>{recordName(r)}<small className={r.day > todayIso() ? "gx-bad" : undefined}>{day(r.day)}{r.day > todayIso() ? ", nel futuro" : ""} · {STATUS[r.status] || r.status}</small></span>
              {items(r).length > 0 && <Menu label={`Correggi ${recordName(r)} del ${day(r.day)}`} items={items(r)} />}
            </div>
            {moving?.r.id === r.id && (
              <form className="gx-box" onSubmit={e => { e.preventDefault(); act(r, "move", moving.to, `Spostato al ${day(moving.to)}.`); }}>
                <label className="field"><span>Giorno giusto</span><input className="input num" type="date" max={todayIso()} value={moving.to} onChange={e => setMoving({ r, to: e.target.value })} /></label>
                <div className="actions"><button className="btn sm" disabled={busy || !moving.to || moving.to === r.day}>Sposta</button><button type="button" className="btn ghost sm" onClick={() => setMoving(null)}>Annulla</button></div>
              </form>
            )}
          </li>
        ))}
      </ul>
      {!all && rows?.length > 12 && <button type="button" className="btn ghost sm gx-start" onClick={() => setAll(true)}>Mostra le altre {rows.length - 12}</button>}
    </details>
  );
}

const total = p => (p?.counts || []).reduce((a, c) => a + c.n, 0);

// Due account della stessa persona: si confrontano, si sceglie quale tenere e l'accesso dell'altro passa lì.
export function MergeAccounts({ person, data, twin, busy, onSave, onCancel }) {
  const others = data.people.filter(p => p.id !== person.id && p.role === person.role && !p.is_demo && !p.is_master && !p.suspended_at);
  const [other, setOther] = useState(others.some(p => p.id === twin) ? twin : "");
  const [info, setInfo] = useState(null); // { [id]: master_person }
  const [keep, setKeep] = useState("");
  const [error, setError] = useState("");
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!other) return undefined;
    let on = true;
    setInfo(null); setError(""); setSure(false);
    Promise.all([loadPerson(person.id), loadPerson(other)]).then(([a, b]) => {
      if (!on) return;
      setInfo({ [person.id]: a, [other]: b });
      // Si propone di tenere quello con più storico.
      setKeep(total(b) > total(a) ? other : person.id);
    }).catch(e => on && setError(rpcErrorMessage(e)));
    return () => { on = false; };
  }, [person.id, other]);
  const dup = keep === person.id ? other : person.id;
  const name = id => data.people.find(p => p.id === id)?.full_name || "Senza nome";
  return (
    <div className="gx-box">
      <p>Serve quando la stessa persona si è registrata due volte. Resta l'account con lo storico, e ci si entra con l'e-mail e la password dell'altro.</p>
      <label className="field"><span>L'altro account</span>
        <select className="input" value={other} onChange={e => setOther(e.target.value)}>
          <option value="">Scegli…</option>
          {others.map(p => <option key={p.id} value={p.id}>{p.full_name || "Senza nome"}, {p.email}</option>)}
        </select>
      </label>
      {error && <div className="notice error" role="alert">{error}</div>}
      {other && !info && !error && <p className="muted">Caricamento…</p>}
      {info && other && (
        <>
          <div className="gx-pair gx-merge" role="radiogroup" aria-label="Quale account tenere">
            {[person.id, other].map(id => (
              <label key={id} className={keep === id ? "on" : undefined}>
                <span><input type="radio" name="keep" checked={keep === id} onChange={() => { setKeep(id); setSure(false); }} /> <strong>Tieni questo</strong></span>
                <small>{info[id].email}</small>
                <small>Iscritto il {day(info[id].created_at)}, entrato {since(info[id].last_sign_in_at)}</small>
                {countRows(info[id]).length ? <Facts rows={countRows(info[id], true)} /> : <small>Nessuna registrazione</small>}
              </label>
            ))}
          </div>
          {sure
            ? <Confirm yes="Unisci" danger busy={busy} onYes={() => onSave(keep, dup)} onNo={() => setSure(false)}>
                {name(keep)} terrà lo storico dell'account scelto ed entrerà con {info[dup].email} e la password di quell'indirizzo. {total(info[dup]) ? "Quello che è registrato nell'altro account resta conservato, ma non si somma. " : ""}L'altro account viene sospeso. Non si torna indietro con un tocco.
              </Confirm>
            : <div className="actions"><button type="button" className="btn sm" onClick={() => setSure(true)}>Continua</button><button type="button" className="btn ghost sm" onClick={onCancel}>Annulla</button></div>}
        </>
      )}
      {!(info && other) && <div className="actions"><button type="button" className="btn ghost sm" onClick={onCancel}>Annulla</button></div>}
    </div>
  );
}
