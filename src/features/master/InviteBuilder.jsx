import { useState } from "react";
import { Share2 } from "lucide-react";
import { cleanEmail, isEmail } from "../../lib/address.js";
import { MODULE_LABELS, appUrl, callName, inviteLink } from "../../lib/format.js";
import { parseInviteList } from "../../lib/masterConsole.js";
import { rpcErrorMessage } from "../../lib/rpcErrors.js";
import { CopyButton, Tabs } from "./parts.jsx";
import { useAuth } from "../auth/AuthProvider.jsx";
import { inviteAthlete } from "../coach/invitesApi.js";
import { createInvite, createSoloInvite, createSoloLink, createStudio } from "./masterApi.js";

const NEW = "nuovo";
const MODULES = Object.keys(MODULE_LABELS);

const messageFor = (r, from, address) => `Ciao${callName(r.name) ? ` ${callName(r.name)}` : ""}, ecco il tuo invito per entrare nell'app${from ? ` di ${from}` : ""}: ${inviteLink(r.token, address)}\n${r.email ? `Crea l'accesso con questa e-mail: ${r.email}. Il link vale` : "Il link è per una persona sola e vale"} 7 giorni.\nDopo la registrazione l'app è sempre qui: ${appUrl({}, address)}`;

// Invito fatto dal master: un atleta per conto di un coach (anche un elenco intero) o un coach
// in uno studio, con un atleta di prova già pronto. Alla fine dà il messaggio da mandare a ciascuno.
export default function InviteBuilder({ kind, data, onChanged, onClose }) {
  const { user } = useAuth();
  const coachKind = kind === "professional";
  const solo = kind === "solo"; // atleta che usa l'app da solo, senza coach né studio
  const coaches = data.people.filter(p => p.role === "professional" && !p.is_master && !p.suspended_at);
  const [mode, setMode] = useState("one");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [list, setList] = useState("");
  const [coach, setCoach] = useState(coaches.length === 1 ? coaches[0].id : "");
  const [mods, setMods] = useState(["training", "nutrition", "checkin"]);
  const [studio, setStudio] = useState("");
  const [newStudio, setNewStudio] = useState("");
  const [demo, setDemo] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(null); // [{ name, email, token, error }]

  const link = mode === "link"; // link aperto: l'e-mail la scrive chi si registra
  const rows = link ? [{ name: name.trim(), email: "", error: "" }] : mode === "list" ? parseInviteList(list) : [{ name: name.trim(), email: cleanEmail(email), error: "" }];
  const good = rows.filter(r => !r.error);
  const bad = rows.filter(r => r.error);
  const studioRow = data.studios.find(s => s.id === (coachKind ? studio : data.members.find(m => m.profile_id === coach)?.studio_id));
  const isNew = coachKind && studio === NEW;
  // Chi entra in uno studio nuovo, o ancora senza titolare, ne diventa il titolare.
  const owner = isNew || Boolean(coachKind && studioRow && !data.members.some(m => m.studio_id === studio && m.role === "owner"));
  const from = solo ? "" : isNew ? newStudio.trim() : studioRow ? studioRow.brand_name || studioRow.name : data.people.find(p => p.id === coach)?.full_name || "";

  const address = solo ? null : studioRow?.address;

  const submit = async e => {
    e.preventDefault();
    setError("");
    if (!coachKind && !solo && !coach) { setError("Scegli il coach che seguirà l'atleta."); return; }
    if (!coachKind && !solo && !mods.length) { setError("Scegli almeno un'area da seguire."); return; }
    if (mode === "one" && !isEmail(rows[0].email)) { setError("Controlla l'indirizzo e-mail."); return; }
    if (!good.length) { setError("Scrivi almeno una persona con la sua e-mail."); return; }
    if (isNew && !newStudio.trim()) { setError("Scrivi il nome dello studio."); return; }
    setBusy(true);
    let place = coachKind ? studio || null : null;
    if (isNew) {
      try {
        // Se l'invito non riesce lo studio c'è già: riprovando non se ne crea un altro.
        place = data.studios.find(s => s.name.trim().toLowerCase() === newStudio.trim().toLowerCase())?.id || await createStudio(newStudio.trim(), user.id);
        await onChanged();
      } catch (err) { setBusy(false); setError(rpcErrorMessage(err)); return; }
      setStudio(place);
    }
    const out = [];
    for (const r of good) {
      try {
        out.push({ ...r, token: link ? await (solo ? createSoloLink(r) : inviteAthlete({ coach, name: r.name, modules: MODULES.filter(m => mods.includes(m)) })) : solo ? await createSoloInvite(r) : await createInvite({ kind, email: r.email, name: r.name, coach: coachKind ? null : coach, modules: MODULES.filter(m => mods.includes(m)), studio: place, demo: coachKind && demo, owner }) });
      } catch (err) { out.push({ ...r, error: rpcErrorMessage(err) }); }
    }
    setBusy(false);
    if (mode !== "list" && out[0].error) { setError(out[0].error); return; }
    setDone(out);
    onChanged();
  };

  if (done) {
    const ok = done.filter(r => r.token);
    return (
      <div className="gx-detail">
        <p>{ok.length === 1 ? "Invito pronto. Mandalo su WhatsApp, Telegram o per e-mail." : `${ok.length} inviti pronti. Manda a ognuno il suo messaggio.`}</p>
        <ul className="gx-invites">
          {done.map(r => (
            <li key={r.email || "link"}>
              <span className="gx-cell"><strong>{r.name || r.email || "Link aperto"}</strong>{r.name && <small>{r.email || "Link aperto"}</small>}</span>
              {r.token ? (
                <>
                  {done.length === 1 && <blockquote>{messageFor(r, from, address)}</blockquote>}
                  <span className="gx-acts start">
                    <CopyButton text={messageFor(r, from, address)} className="btn sm">Copia il messaggio</CopyButton>
                    <CopyButton text={inviteLink(r.token, address)}>Solo il link</CopyButton>
                    {navigator.share && <button type="button" className="btn ghost sm" onClick={() => navigator.share({ text: messageFor(r, from, address) }).catch(() => {})}><Share2 size={16} strokeWidth={1.75} aria-hidden="true" />Condividi</button>}
                  </span>
                </>
              ) : <span className="error">{r.error}</span>}
            </li>
          ))}
        </ul>
        <div className="actions">
          <button type="button" className="btn secondary" onClick={() => { setDone(null); setStudio(""); setNewStudio(""); setName(""); setEmail(""); setList(""); }}>Invita ancora</button>
          <button type="button" className="btn ghost" onClick={onClose}>Fine</button>
        </div>
      </div>
    );
  }

  return (
    <form className="gx-detail" onSubmit={submit} noValidate>
      {!coachKind && <Tabs label="Quante persone" value={mode} onChange={setMode} options={[["one", "Una persona"], ["link", "Un link"], ["list", "Un elenco"]]} />}
      {error && <div className="notice error" role="alert">{error}</div>}
      {link ? (
        <>
          <p className="muted gx-tight">Se non conosci la sua e-mail: la scrive la persona quando si registra. Il link vale per una sola.</p>
          <label className="field"><span>Nome e cognome (facoltativo)</span><input className="input" value={name} onChange={e => setName(e.target.value)} autoComplete="off" /></label>
        </>
      ) : mode === "one" ? (
        <>
          <label className="field"><span>Nome e cognome</span><input className="input" value={name} onChange={e => setName(e.target.value)} autoComplete="off" /></label>
          <label className="field"><span>E-mail</span><input className="input" type="email" inputMode="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="off" /></label>
        </>
      ) : (
        <>
          <label className="field"><span>Una persona per riga, con nome ed e-mail</span>
            <textarea className="input" rows={7} value={list} onChange={e => setList(e.target.value)} placeholder={"Mario Rossi, mario@esempio.it\nGiulia Bianchi, giulia@esempio.it"} />
          </label>
          {list.trim() && <p className="muted gx-tight">{good.length} {good.length === 1 ? "persona pronta" : "persone pronte"}{bad.length ? `. Da correggere: ${bad.map(r => `${r.name || r.email} (${r.error.toLowerCase()})`).join(", ")}` : "."}</p>}
        </>
      )}
      {coachKind ? (
        <>
          <label className="field"><span>Studio</span>
            <select className="input" value={studio} onChange={e => setStudio(e.target.value)}>
              <option value="">Nessuno, per ora</option>
              <option value={NEW}>Crea uno studio nuovo…</option>
              {data.studios.filter(s => !s.suspended_at).map(s => <option key={s.id} value={s.id}>{s.brand_name || s.name}</option>)}
            </select>
          </label>
          {isNew && <label className="field"><span>Nome dello studio nuovo</span><input className="input" value={newStudio} maxLength={60} onChange={e => setNewStudio(e.target.value)} autoComplete="off" /></label>}
          {owner && <p className="muted gx-tight">Sarà il titolare: logo, colore e regole può sceglierli da solo quando entra.</p>}
          <label className="gx-check"><input type="checkbox" className="check" checked={demo} onChange={e => setDemo(e.target.checked)} />
            <span>Prepara un atleta di prova<small>Un atleta finto con scheda, dieta e check-in, per provare tutto prima di invitare gli atleti veri. Si elimina con un tocco.</small></span>
          </label>
        </>
      ) : solo ? (
        <p className="muted gx-tight">Usa l'app senza coach e senza studio: scrive o carica da sé scheda e dieta. Quando entra conferma di avere almeno 18 anni e acconsente all'uso dei dati sulla salute. I suoi dati non li vedi, se non te lo permette. L'IA parte spenta.</p>
      ) : (
        <>
          <label className="field"><span>Coach e studio</span>
            <select className="input" value={coach} onChange={e => setCoach(e.target.value)}>
              <option value="">Scegli…</option>
              {coaches.map(c => { const s = data.studios.find(x => x.id === data.members.find(m => m.profile_id === c.id)?.studio_id); return <option key={c.id} value={c.id}>{[c.full_name || "Senza nome", s && (s.brand_name || s.name)].filter(Boolean).join(", ")}</option>; })}
            </select>
          </label>
          <div className="field"><span id="inv-mods">Aree da seguire</span>
            <div className="gx-chips" role="group" aria-labelledby="inv-mods">
              {MODULES.map(m => <button key={m} type="button" className="chip" aria-pressed={mods.includes(m)} onClick={() => setMods(c => (c.includes(m) ? c.filter(v => v !== m) : [...c, m]))}>{MODULE_LABELS[m]}</button>)}
            </div>
          </div>
        </>
      )}
      <button className="btn block" disabled={busy}>{busy ? "Creo gli inviti…" : mode === "list" && good.length > 1 ? `Crea ${good.length} inviti` : "Crea l'invito"}</button>
    </form>
  );
}
