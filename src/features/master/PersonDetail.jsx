import { useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRightLeft, BadgeCheck, ChevronRight, Combine, Eye, FlaskConical, KeyRound, Link2Off, LogOut, Mail, PauseCircle, Pencil, PlayCircle, Plus, RotateCcw, ShieldOff, SlidersHorizontal, Trash2, UserCog } from "lucide-react";
import { cleanEmail, isEmail } from "../../lib/address.js";
import { MODULE_LABELS, appUrl, callName, formatDay } from "../../lib/format.js";
import { PAUSE_LABEL, ROLE_LABEL, addressOf, roleOf, athleteFacts, coachFacts, connectionRows, euro, feeState, feeWhen, linksOf, seenAt, setupProgress, since, studiosOf } from "../../lib/masterConsole.js";
import { supabase } from "../../lib/supabase.js";
import Menu from "../../ui/Menu.jsx";
import ClaimLink from "./ClaimLink.jsx";
import PracticeBlock from "./PracticeBlock.jsx";
import SetupSteps from "./SetupSteps.jsx";
import { AccessCheck, MergeAccounts, RecordsCheck } from "./PersonTools.jsx";
import { Confirm, CopyButton, Facts, Notice, Pill, nameMap, useAction } from "./parts.jsx";
import { createClaim, createDemo, deleteAccount, endLink, linkAthlete, mergeAccounts, moveLink, removeDemo, renamePerson, resetMfa, setEmail, setModules, setRole, signOutPerson, suspendPerson, tempPassword } from "./masterApi.js";

const MODULES = Object.keys(MODULE_LABELS);
const STATE_LABEL = { ok: "Attivo", idle: "Fermo", off: "No" };
// Quello che non c'è (nessuna palestra, community spenta, rapporto normale) non occupa una riga.
const EMPTY = new Set(["Attivo", "Nessuna", "Nessuno", "Spenta"]);
const day = iso => (iso ? formatDay(String(iso).slice(0, 10)) : "");
export const passwordHelp = address => `Per scegliere una nuova password apri ${appUrl({}, address)}, tocca «Ho dimenticato la password» e scrivi la tua e-mail: ti arriva un link per impostarla. Se non lo vedi, guarda nello spam.`;

// Scheda di una persona nella Gestione. In alto due cose soltanto, vedere la sua app e aiutarla a entrare;
// il resto sta in «…». Sotto: chi è, con chi lavora e, chiuse, le verifiche.
export default function PersonDetail({ person, data, selfId, onOpen, onAssist, onChanged, onGo, onClose }) {
  const { busy, notice, setNotice, run } = useAction(onChanged);
  const navigate = useNavigate();
  const told = useLocation().state?.done; // esito di un'unione fatta dalla scheda dell'altro account
  useEffect(() => { if (told) setNotice({ tone: "success", text: told }); }, [told, setNotice]);
  const [confirm, setConfirm] = useState(null); // { text, yes, danger, fn, ok }
  const [params] = useSearchParams(); // ?unisci=id e ?apri=records: dai Controlli si arriva già al punto giusto
  const twin = params.get("unisci");
  const [form, setForm] = useState(twin ? "merge" : null); // "claim" | "password" | "email" | "name" | "add" | "merge" | "suspend" | { move: linkId } | { areas: linkId }
  const names = nameMap(data.people);
  const l = linksOf(person.id, data.links);
  const isAthlete = person.role === "athlete";
  const self = person.id === selfId;
  // Atleta autonomo: senza coach i suoi dati si aprono solo se dà il permesso lui (Impostazioni › Chi mi segue).
  const [solo, setSolo] = useState(null);
  useEffect(() => {
    let active = true;
    setSolo(null);
    if (isAthlete) supabase.from("solo_athletes").select("support_until").eq("athlete_id", person.id).eq("active", true).maybeSingle()
      .then(({ data: row }) => active && setSolo(row || null), () => {});
    return () => { active = false; };
  }, [person.id, isAthlete]);
  const allowed = solo?.support_until && new Date(solo.support_until) > new Date();
  const closed = Boolean(solo && !l.asAthlete.length && !allowed);
  const call = person.nickname || person.full_name || "questa persona";

  const act = async (fn, ok) => { setConfirm(null); const out = await run(fn, ok); if (out !== undefined) setForm(null); return out; };
  const ask = c => { setNotice(null); setForm(null); setConfirm(c); };
  const openForm = f => { setNotice(null); setConfirm(null); setForm(f); };
  const other = isAthlete ? "professional" : "athlete";
  const connections = connectionRows(data.connections[person.id]);
  const demo = l.asCoach.map(x => data.people.find(p => p.id === x.athlete_id)).find(p => p?.is_demo);

  // Tutto quello che serve a chi non riesce a entrare.
  const access = [
    !person.is_demo && { label: "Password dimenticata", icon: KeyRound, onSelect: () => openForm("password") },
    !person.is_demo && !person.suspended_at && { label: "Link di attivazione", hint: "Passa alla sua e-mail vera", icon: BadgeCheck, onSelect: () => openForm("claim") },
    !person.is_demo && { label: "Cambia e-mail", icon: Mail, onSelect: () => openForm("email") },
    !isAthlete && { label: "Togli il codice dal telefono", icon: ShieldOff, onSelect: () => ask({ yes: "Togli il codice",
      text: `Solo se ${call} ha perso o cambiato telefono: rientra con la password e poi riattiva il codice da «E-mail e password».`,
      fn: async () => { if (!(await resetMfa(person.id))) throw new Error("mfa_not_active"); }, ok: `Codice tolto: ${call} deve rientrare con la password.` }) },
    { label: "Esci da tutti i dispositivi", icon: LogOut, onSelect: () => ask({ yes: "Fai uscire", text: `${call} dovrà rientrare con e-mail e password su ogni telefono e computer.`, fn: () => signOutPerson(person.id), ok: "Uscita fatta da tutti i dispositivi." }) },
  ].filter(Boolean);
  const menu = [
    ...(person.is_demo ? access : []),
    { label: "Cambia nome", icon: Pencil, onSelect: () => openForm("name") },
    isAthlete && !person.is_demo && l.asAthlete.length > 0 && { label: "Aggiungi un altro coach", icon: Plus, onSelect: () => openForm("add") },
    !isAthlete && (demo
      ? { label: "Elimina l'atleta di prova", icon: Trash2, onSelect: () => ask({ yes: "Elimina", danger: true, text: `Eliminare l'atleta di prova di ${call}? Spariscono i suoi dati finti; gli atleti veri non cambiano.`, fn: () => removeDemo(demo.id), ok: "Atleta di prova eliminato." }) }
      : { label: "Crea un atleta di prova", icon: FlaskConical, onSelect: () => act(() => createDemo(person.id), `Creato: ${call} ora ha un atleta finto con scheda, dieta e check-in per provare l'app.`) }),
    !person.is_demo && { label: `Rendi ${ROLE_LABEL[other].toLowerCase()}`, icon: UserCog, onSelect: () => ask({
      yes: `Rendi ${ROLE_LABEL[other].toLowerCase()}`,
      text: other === "professional" ? `${call} potrà invitare atleti e scrivere schede e diete.` : `${call} non potrà più gestire atleti. I rapporti aperti come coach restano finché non li chiudi.`,
      fn: () => setRole(person.id, other), ok: `Ora è ${ROLE_LABEL[other].toLowerCase()}.` }) },
    !person.is_demo && !person.suspended_at && { label: "Unisci due account", icon: Combine, onSelect: () => openForm("merge") },
    "-",
    person.suspended_at
      ? { label: "Riattiva l'account", icon: PlayCircle, onSelect: () => act(() => suspendPerson(person.id, false), "Account riattivato: può di nuovo entrare.") }
      : { label: "Sospendi l'account", icon: PauseCircle, danger: true, onSelect: () => openForm("suspend") },
  ];
  const deletion = data.deletions?.find(d => d.athlete_id === person.id);
  const consent = (data.consents || []).filter(c => c.athlete_id === person.id).map(c => c.health_at).sort().pop();
  const canAct = !self && !person.is_master;

  return (
    <div className="gx-detail">
      <div className="gx-top">
        <button type="button" className="btn" disabled={closed} onClick={() => onAssist(person)}><Eye size={18} strokeWidth={1.5} aria-hidden="true" />Vedi la sua app</button>
        {canAct && !person.is_demo && <Menu label={`Aiuta ${call} a entrare`} items={access} buttonClass="btn secondary"><KeyRound size={18} strokeWidth={1.5} aria-hidden="true" />Aiuta a entrare</Menu>}
        {canAct && <Menu label={`Altre azioni per ${call}`} items={menu} />}
      </div>
      <Notice notice={notice} />
      {deletion && canAct && <DeletionBox key={person.id} call={call} at={deletion.created_at} busy={busy} onDelete={async word => { if (await run(() => deleteAccount(person.id, word).then(() => true), "Account cancellato.")) onClose?.(); }} />}
      {closed && <p className="muted gx-tight">Usa l'app da solo: i suoi dati restano chiusi finché non dà il permesso da Impostazioni › Chi mi segue.</p>}
      {person.suspended_at && !confirm && (
        <div className="notice warning gx-confirm">
          <div>Account sospeso il {day(person.suspended_at)}. {call} non può entrare e non riceve notifiche; i dati restano.</div>
          <div className="actions"><button type="button" className="btn sm" disabled={busy} onClick={() => act(() => suspendPerson(person.id, false), "Account riattivato: può di nuovo entrare.")}>Riattiva</button></div>
        </div>
      )}
      {confirm && <Confirm yes={confirm.yes} busy={busy} danger={confirm.danger} onYes={() => act(confirm.fn, confirm.ok)} onNo={() => setConfirm(null)}>{confirm.text}</Confirm>}
      {form === "name" && <NameForm person={person} busy={busy} onCancel={() => setForm(null)} onSave={name => act(() => renamePerson(person.id, name), "Nome aggiornato.")} />}
      {form === "suspend" && <SuspendForm call={call} busy={busy} onCancel={() => setForm(null)} onSave={reason => act(() => suspendPerson(person.id, true, reason), "Account sospeso.")} />}
      {form === "email" && <EmailForm key={person.id} call={call} email={person.email} busy={busy} onCancel={() => setForm(null)}
        onSave={mail => act(() => setEmail(person.id, mail), `Ora ${call} entra con ${mail}.`)} />}
      {form === "claim" && <ClaimLink key={person.id} call={call} name={callName(person.full_name)} email={person.email} address={addressOf(person.id, data)} busy={busy}
        onClose={() => { setNotice(null); setForm(null); }} onCreate={mail => run(() => createClaim(person.id, mail))} />}
      {form === "merge" && !self && !person.is_master && <MergeAccounts key={person.id} person={person} data={data} twin={twin} busy={busy} onCancel={() => setForm(null)}
        onSave={async (keep, dup) => { const done = mail => `Account uniti: da adesso si entra con ${mail}.`;
          const mail = await act(() => mergeAccounts(keep, dup), done);
          if (mail !== undefined && keep !== person.id) navigate(`/gestione/persone/${keep}`, { state: { done: done(mail) } });
        }} />}
      {form === "password" && (
        <PasswordHelp key={person.id} call={call} email={person.email} address={addressOf(person.id, data)} busy={busy} onClose={() => { setNotice(null); setForm(null); }}
          onCreate={() => run(() => tempPassword(person.id))} />
      )}

      <Facts rows={[
        { label: "Ruolo", value: `${roleOf(person)}${person.is_demo ? ", di prova" : ""}` },
        solo && { label: "Autonomo", value: l.asAthlete.length ? "Per le aree che il coach non segue" : allowed ? `Ha permesso di aprire i dati fino al ${day(solo.support_until)}` : "Senza coach né studio" },
        !person.is_demo && { label: "E-mail", value: person.email || "Non disponibile" },
        !person.is_demo && { label: "Ultima volta nell'app", value: since(seenAt(person)), tone: seenAt(person) ? undefined : "idle" },
        isAthlete && person.active_days_14 !== undefined && { label: "Giorni attivi", value: `${person.active_days_14} negli ultimi 14` },
        isAthlete && !solo && !person.is_demo && l.asAthlete.length > 0 && { label: "Consenso ai dati", value: consent ? `Dato il ${day(consent)}` : "Da dare alla prossima apertura", tone: consent ? undefined : "idle" },
        !isAthlete && { label: "Studio", value: studiosOf(person.id, data.members).map(m => { const s = data.studios.find(x => x.id === m.studio_id); return s && `${s.brand_name || s.name}${m.role === "owner" ? " (titolare)" : ""}`; }).filter(Boolean).join(", ") || "Nessuno" },
      ]} />

      {isAthlete && l.asAthlete.map(link => (
        <AthleteLink key={link.id} link={link} person={person} data={data} names={names} busy={busy} moving={form?.move === link.id} editing={form?.areas === link.id}
          onOpen={onOpen} onGo={onGo} save={run} ask={ask} setNotice={setNotice} onMove={() => openForm({ move: link.id })} onAreas={() => openForm({ areas: link.id })} onCancel={() => setForm(null)} />
      ))}
      {isAthlete && !person.is_demo && (form === "add"
        ? <AddCoach person={person} data={data} taken={l.asAthlete.map(x => x.professional_id)} busy={busy} onCancel={() => setForm(null)}
            onSave={(coach, mods) => act(() => linkAthlete(person.id, coach, mods, studiosOf(coach, data.members)[0]?.studio_id || null), `Ora è seguito da ${names[coach]}.`)} />
        : l.asAthlete.length === 0 && <button type="button" className="btn secondary sm gx-start" onClick={() => openForm("add")}><Plus size={16} strokeWidth={1.75} aria-hidden="true" />Collega a un coach</button>)}

      {!isAthlete && (
        <>
          <h3>Atleti seguiti <span className="muted num">{l.asCoach.length}</span></h3>
          {l.asCoach.length === 0 ? <p className="muted">Ancora nessun atleta.</p> : (
            <ul className="gx-list">
              {l.asCoach.map(link => {
                const a = data.people.find(p => p.id === link.athlete_id);
                return (
                  <li key={link.id}>
                    <button type="button" className="gx-row" onClick={() => onOpen(link.athlete_id)}>
                      <span>{names[link.athlete_id] || "Senza nome"}<small>{[a?.is_demo && "Atleta di prova", link.pause_state && PAUSE_LABEL[link.pause_state], link.modules.map(m => MODULE_LABELS[m]).join(", ")].filter(Boolean).join(" · ")}</small></span>
                      <ChevronRight size={17} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <details className="gx-more">
            <summary>Strumenti</summary>
            <Facts rows={coachFacts(person.id, data.links, data.x)} />
          </details>
          <PracticeBlock studioId={studiosOf(person.id, data.members)[0]?.studio_id || null} coachId={person.id} />
        </>
      )}

      {l.ended.length > 0 && (
        <details className="gx-more">
          <summary>Rapporti chiusi ({l.ended.length})</summary>
          <ul className="gx-list">
            {l.ended.map(v => (
              <li key={v.id} className="gx-row still">
                <span>{isAthlete ? names[v.professional_id] : names[v.athlete_id]}<small>{v.ended_at ? `Chiuso ${day(v.ended_at)}` : "Chiuso"}</small></span>
                <button type="button" className="btn ghost sm" disabled={busy} onClick={() => act(() => linkAthlete(v.athlete_id, v.professional_id, v.modules, v.studio_id), "Rapporto riattivato.")}>
                  <RotateCcw size={16} strokeWidth={1.5} aria-hidden="true" />Riattiva
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {!person.is_demo && (
        <AccessCheck key={`v${person.id}`} person={person}>
          <h3>Notifiche e collegamenti</h3>
          <ul className="gx-list">
            {connections.length === 0 && <li className="muted">Stato non disponibile.</li>}
            {connections.map(r => <li key={r.key} className="gx-row still"><span>{r.label}<small>{r.detail}</small></span><Pill tone={r.state}>{STATE_LABEL[r.state]}</Pill></li>)}
          </ul>
        </AccessCheck>
      )}
      {isAthlete && <RecordsCheck key={`r${person.id}`} person={person} startOpen={params.get("apri") === "records"} onChanged={onChanged} />}
      {onClose && <button type="button" className="btn ghost gx-phone-close" onClick={onClose}>Chiudi la scheda</button>}
    </div>
  );
}

// Il rapporto con un coach: avvio, moduli, dieta e scheda, quota aperta.
function AthleteLink({ link, person, data, names, busy, moving, editing, onOpen, onGo, save, ask, setNotice, onMove, onAreas, onCancel }) {
  const coach = names[link.professional_id] || "Senza nome";
  const setup = setupProgress(link, person, data.x);
  const telegram = data.groups.find(g => g.care_link_id === link.id);
  const studio = data.studios.find(s => s.id === link.studio_id);
  const fee = data.fees.filter(f => f.care_link_id === link.id && !f.paid_on).sort((a, b) => a.due_on.localeCompare(b.due_on))[0];
  const coaches = data.people.filter(p => p.role === "professional" && !p.is_master && !p.suspended_at && p.id !== link.professional_id);
  const toggle = m => {
    const next = MODULES.filter(v => (v === m ? !link.modules.includes(v) : link.modules.includes(v)));
    if (!next.length) { setNotice({ tone: "warning", text: "Serve almeno un'area. Per smettere di seguire l'atleta chiudi il rapporto." }); return; }
    save(() => setModules(link.id, next), "Aree aggiornate.");
  };
  return (
    <section className="gx-link">
      <div className="gx-link-head">
        <button type="button" className="gx-link-name" onClick={() => onOpen(link.professional_id)}>
          <span>Seguito da <strong>{coach}</strong><small>Da {day(link.started_at)}{studio ? `, ${studio.brand_name || studio.name}` : ""}</small></span>
          <ChevronRight size={17} strokeWidth={1.75} aria-hidden="true" />
        </button>
        {!person.is_demo && (
          <Menu label={`Azioni sul rapporto con ${coach}`} items={[
            { label: "Cambia le aree seguite", icon: SlidersHorizontal, onSelect: onAreas },
            { label: "Passa a un altro coach", icon: ArrowRightLeft, onSelect: onMove },
            "-",
            { label: "Chiudi il rapporto", icon: Link2Off, danger: true, onSelect: () => ask({ yes: "Chiudi il rapporto", danger: true,
              text: `${coach} non vedrà più i dati di ${names[person.id]}. Lo storico resta e il rapporto si può riattivare.`, fn: () => endLink(link.id), ok: "Rapporto chiuso." }) },
          ]} />
        )}
      </div>
      {moving && (
        <div className="gx-box">
          <label className="field"><span>Nuovo coach</span>
            <select className="input" defaultValue="" onChange={e => {
              const to = e.target.value;
              if (to) ask({ yes: "Passa l'atleta", text: `${names[person.id]} passa da ${coach} a ${names[to]}, con le stesse aree. La chat di prima resta a ${coach}; con ${names[to]} ne inizia una nuova.`,
                fn: () => moveLink(link.id, to), ok: `Ora è seguito da ${names[to]}.` });
            }}>
              <option value="">Scegli…</option>
              {coaches.map(c => <option key={c.id} value={c.id}>{c.full_name || "Senza nome"}</option>)}
            </select>
          </label>
          <button type="button" className="btn ghost sm" onClick={onCancel}>Annulla</button>
        </div>
      )}
      {setup.next && <div className="gx-setup"><SetupSteps progress={setup} /><p>{setup.waiting}.</p></div>}
      {(editing || person.is_demo) && (
        <div className="gx-box">
          <div className="gx-chips" role="group" aria-label="Aree seguite">
            {MODULES.map(m => <button key={m} type="button" className="chip" aria-pressed={link.modules.includes(m)} disabled={busy} onClick={() => toggle(m)}>{MODULE_LABELS[m]}</button>)}
          </div>
          {!person.is_demo && <button type="button" className="btn ghost sm gx-start" onClick={onCancel}>Fatto</button>}
        </div>
      )}
      <Facts rows={[
        !editing && !person.is_demo && { label: "Aree", value: link.modules.map(m => MODULE_LABELS[m]).join(", ") },
        ...athleteFacts(link, data.x).filter(f => !(f.key === "setup" && setup.next) && !EMPTY.has(f.value)),
        telegram?.linked_at && { label: "Gruppo Telegram", value: telegram.title || "Collegato" },
        !person.is_demo && { label: "Quota", tone: fee && feeState(fee) === "late" ? "bad" : undefined,
          value: <button type="button" className="gx-inline" onClick={() => onGo("quote", { item: fee ? fee.id : `nuova-${link.id}` })}>{fee ? `${euro(fee.amount_cents)}, ${feeWhen(fee).toLowerCase()}` : "Segna una quota"}</button> },
      ]} />
    </section>
  );
}

// Due strade: il link per e-mail, oppure una password provvisoria quando l'e-mail non arriva.
// La password sta solo qui sullo schermo: chiuso il riquadro non si può più rileggere, se ne crea un'altra.
function PasswordHelp({ call, email, address, busy, onCreate, onClose }) {
  const [sure, setSure] = useState(false);
  const [password, setPassword] = useState("");
  const create = async () => {
    const out = await onCreate();
    if (typeof out === "string") setPassword(out);
    setSure(false);
  };
  if (password) {
    const text = `Entra su ${appUrl({}, address)} con ${email} e questa password provvisoria: ${password}\nSubito dopo l'app ti chiede di sceglierne una tua.`;
    return (
      <div className="gx-box">
        <p>Password provvisoria di {call}. La vedi solo adesso: copiala prima di chiudere.</p>
        <blockquote><strong className="num">{password}</strong></blockquote>
        <div className="actions">
          <CopyButton text={password} className="btn sm">Copia la password</CopyButton>
          <CopyButton text={text} className="btn secondary sm">Copia il messaggio</CopyButton>
          <button type="button" className="btn ghost sm" onClick={onClose}>Chiudi</button>
        </div>
      </div>
    );
  }
  if (sure) {
    return (
      <Confirm yes="Crea la password" busy={busy} onYes={create} onNo={() => setSure(false)}>
        La password di adesso smette di funzionare e {call} esce da tutti i dispositivi. Entra con quella provvisoria e ne sceglie una sua.
      </Confirm>
    );
  }
  return (
    <div className="gx-box">
      <p>Se {call} riceve le e-mail, manda questo messaggio:</p>
      <blockquote>{passwordHelp(address)}</blockquote>
      <div className="actions"><CopyButton text={passwordHelp(address)} className="btn sm">Copia il messaggio</CopyButton></div>
      <p>Se l'e-mail non arriva, crea una password provvisoria e dagliela tu.</p>
      <div className="actions"><button type="button" className="btn secondary sm" onClick={() => setSure(true)}>Crea una password provvisoria</button><button type="button" className="btn ghost sm" onClick={onClose}>Chiudi</button></div>
    </div>
  );
}

function EmailForm({ call, email, busy, onSave, onCancel }) {
  const [mail, setMail] = useState("");
  const next = cleanEmail(mail);
  const ok = isEmail(next) && next !== (email || "").toLowerCase();
  return (
    <form className="gx-box" noValidate onSubmit={e => { e.preventDefault(); if (ok) onSave(next); }}>
      <p>{call} entra con {email}. Dal cambio in poi entra con il nuovo indirizzo e lì riceve il link per la password. La password e i dati restano gli stessi.</p>
      <label className="field"><span>Nuova e-mail</span>
        <input className="input" type="email" inputMode="email" autoComplete="off" value={mail} onChange={e => setMail(e.target.value)} autoFocus />
      </label>
      <p className="muted">Controllala bene: chi legge quella casella può entrare nell'account.</p>
      <div className="actions"><button className="btn sm" disabled={busy || !ok}>{busy ? "Attendi…" : "Cambia e-mail"}</button><button type="button" className="btn ghost sm" onClick={onCancel}>Annulla</button></div>
    </form>
  );
}

function SuspendForm({ call, busy, onSave, onCancel }) {
  const [reason, setReason] = useState("");
  return (
    <form className="gx-box" onSubmit={e => { e.preventDefault(); onSave(reason.trim()); }}>
      <p>{call} esce subito da tutti i dispositivi, non può rientrare e non riceve notifiche. I dati restano e puoi riattivare quando vuoi.</p>
      <label className="field"><span>Motivo (lo vedi solo tu, nel registro)</span>
        <input className="input" value={reason} maxLength={200} onChange={e => setReason(e.target.value)} autoFocus />
      </label>
      <div className="actions"><button className="btn sm gx-danger" disabled={busy}>{busy ? "Attendi…" : "Sospendi"}</button><button type="button" className="btn ghost sm" onClick={onCancel}>Annulla</button></div>
    </form>
  );
}

function AddCoach({ data, taken, busy, onSave, onCancel }) {
  const [coach, setCoach] = useState("");
  const [mods, setMods] = useState(["training", "checkin"]);
  const list = data.people.filter(p => p.role === "professional" && !p.is_master && !p.suspended_at && !taken.includes(p.id));
  return (
    <form className="gx-box" onSubmit={e => { e.preventDefault(); onSave(coach, MODULES.filter(m => mods.includes(m))); }}>
      <label className="field"><span>Coach</span>
        <select className="input" value={coach} onChange={e => setCoach(e.target.value)}>
          <option value="">Scegli…</option>
          {list.map(c => <option key={c.id} value={c.id}>{c.full_name || "Senza nome"}</option>)}
        </select>
      </label>
      <div className="gx-chips" role="group" aria-label="Aree seguite">
        {MODULES.map(m => <button key={m} type="button" className="chip" aria-pressed={mods.includes(m)} onClick={() => setMods(c => (c.includes(m) ? c.filter(v => v !== m) : [...c, m]))}>{MODULE_LABELS[m]}</button>)}
      </div>
      <div className="actions"><button className="btn sm" disabled={busy || !coach || !mods.length}>Collega</button><button type="button" className="btn ghost sm" onClick={onCancel}>Annulla</button></div>
    </form>
  );
}

function NameForm({ person, busy, onSave, onCancel }) {
  const [name, setName] = useState(person.full_name || "");
  const changed = name.trim() && name.trim() !== person.full_name;
  return (
    <form className="gx-box" onSubmit={e => { e.preventDefault(); if (changed) onSave(name.trim()); }}>
      <label className="field"><span>Nome visibile nell'app</span><input className="input" value={name} onChange={e => setName(e.target.value)} autoFocus /></label>
      <div className="actions"><button className="btn sm" disabled={busy || !changed}>Salva</button><button type="button" className="btn ghost sm" onClick={onCancel}>Annulla</button></div>
    </form>
  );
}

// Cancellazione chiesta dalla persona: definitiva, quindi si scrive la parola per intero.
function DeletionBox({ call, at, busy, onDelete }) {
  const [word, setWord] = useState("");
  const ok = word.trim().toUpperCase() === "ELIMINA";
  return (
    <form className="notice warning stack" onSubmit={e => { e.preventDefault(); if (ok) onDelete(word); }}>
      <div><strong>{call} ha chiesto di cancellare l'account il {day(at)}.</strong> Prima sentite lo studio: spariscono per sempre sedute, dieta, check-in, chat e file. Dalle copie di sicurezza entro 90 giorni.</div>
      <label className="field"><span>Scrivi ELIMINA per confermare</span><input className="input" value={word} autoComplete="off" autoCapitalize="characters" onChange={e => setWord(e.target.value)} /></label>
      <button className="btn sm gx-danger" disabled={busy || !ok}>{busy ? "Cancello…" : "Cancella per sempre"}</button>
    </form>
  );
}
