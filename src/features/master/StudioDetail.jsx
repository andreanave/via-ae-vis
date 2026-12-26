import { useState } from "react";
import { ChevronRight, Eye, LayoutDashboard, Palette, PauseCircle, Trash2, X } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useAuth } from "../auth/AuthProvider.jsx";
import { useBrand } from "../../lib/brand.jsx";
import { formatDay } from "../../lib/format.js";
import { since, studioCommunity, studioPeople, studiosOf } from "../../lib/masterConsole.js";
import { STUDIO_DOMAIN, toAddress } from "../../lib/address.js";
import Menu from "../../ui/Menu.jsx";
import { Confirm, Facts, Notice, nameMap, useAction } from "./parts.jsx";
import ColorChoice from "../../ui/studio/ColorChoice.jsx";
import LogoFields from "../../ui/studio/LogoFields.jsx";
import ControllerForm from "../privacy/ControllerForm.jsx";
import PracticeBlock from "./PracticeBlock.jsx";
import { deleteStudio, setCoachStudio, suspendStudio } from "./masterApi.js";

const day = iso => formatDay(String(iso).slice(0, 10));
const moved = n => (n === true || !n ? "" : n === 1 ? " È passato anche il suo atleta." : ` Sono passati anche i suoi ${n} atleti.`);

// Nome, marchio, colore e titolare.
export function StudioForm({ studio = null, data, onChanged, onSaved, onCancel }) {
  const { user } = useAuth();
  const { refresh } = useBrand();
  const { busy, notice, setNotice, run } = useAction(async () => { await onChanged(); refresh(); });
  const owner = studio ? data.members.find(m => m.studio_id === studio.id && m.role === "owner")?.profile_id || "" : "";
  const [form, setForm] = useState({ name: studio?.name || "", brand_name: studio?.brand_name || "", tagline: studio?.tagline || "", accent: studio?.accent || "", address: studio?.address || "", owner });
  const set = patch => setForm(f => ({ ...f, ...patch }));
  const coaches = data.people.filter(p => p.role === "professional" && (!p.is_master || p.id === owner));
  const from = form.owner && form.owner !== owner && data.studios.find(s => s.id !== studio?.id && studiosOf(form.owner, data.members).some(m => m.studio_id === s.id));

  const submit = async e => {
    e.preventDefault();
    if (!form.name.trim()) { setNotice({ tone: "error", text: "Scrivi il nome dello studio." }); return; }
    const row = { name: form.name.trim(), brand_name: form.brand_name.trim() || null, tagline: form.tagline.trim() || null, accent: form.accent || null, address: form.address.replace(/-+$/, "") || null, updated_at: new Date().toISOString() };
    const must = ({ data: d, error }) => { if (error) throw error; return d; };
    const id = await run(async () => {
      const sid = studio?.id || must(await supabase.from("studios").insert({ ...row, created_by: user.id }).select("id").single()).id;
      if (studio) must(await supabase.from("studios").update(row).eq("id", sid));
      if (form.owner !== owner) {
        // Il titolare di prima resta nello studio come coach; quello nuovo lascia lo studio dov'era e porta i suoi atleti.
        if (form.owner) await setCoachStudio(form.owner, sid, true);
        else must(await supabase.from("studio_members").update({ role: "member" }).eq("studio_id", sid).eq("profile_id", owner));
      }
      return sid;
    }, "Studio salvato.");
    if (id && !studio) onSaved(id);
  };

  return (
    <form className="gx-form" onSubmit={submit} noValidate>
      <Notice notice={notice} />
      <label className="field"><span>Nome dello studio</span><input className="input" value={form.name} onChange={e => set({ name: e.target.value })} /></label>
      <label className="field"><span>Nome mostrato nell'app (se diverso)</span><input className="input" value={form.brand_name} onChange={e => set({ brand_name: e.target.value })} /></label>
      <label className="field"><span>Frase sotto il nome (facoltativa)</span><input className="input" value={form.tagline} onChange={e => set({ tagline: e.target.value })} /></label>
      <label className="field"><span>Indirizzo dello studio (facoltativo)</span>
        <input className="input" value={form.address} autoCapitalize="none" autoComplete="off" spellCheck={false} onChange={e => set({ address: toAddress(e.target.value) })} />
        <small className="muted">{`${form.address || "nomestudio"}.${STUDIO_DOMAIN || "navelab.it"}. Prima va acceso su Cloudflare. Cambiarlo obbliga chi ha già l'app a reinstallarla.`}</small></label>
      <div className="field"><span>Colore dello studio</span><ColorChoice value={form.accent} onChange={accent => set({ accent })} /></div>
      <div className="gx-pair">
        <label className="field"><span>Titolare</span>
          <select className="input" value={form.owner} onChange={e => set({ owner: e.target.value })}>
            <option value="">Nessuno, per ora</option>
            {coaches.map(p => <option key={p.id} value={p.id}>{p.full_name || "Senza nome"}</option>)}
          </select>
        </label>
      </div>
      {from && <p className="muted gx-tight">{coaches.find(p => p.id === form.owner)?.full_name} ora è in {from.brand_name || from.name}: salvando passa qui con i suoi atleti.</p>}
      <div className="actions">
        <button className="btn" disabled={busy}>{busy ? "Attendi…" : studio ? "Salva" : "Crea lo studio"}</button>
        {onCancel && <button type="button" className="btn ghost" onClick={onCancel}>Annulla</button>}
      </div>
    </form>
  );
}

export default function StudioDetail({ studio, data, console: own, onConsole, onChanged, onOpen, onAssist, onGo, onClose }) {
  const { refresh } = useBrand();
  const { busy, notice, setNotice, run } = useAction(async () => { await onChanged(); refresh(); });
  const [asking, setAsking] = useState(null); // "edit" | "delete" | "suspend" | { coach, from }
  const open = what => { setNotice(null); setAsking(what); };
  const names = nameMap(data.people);
  const { coaches, athletes } = studioPeople(studio.id, data);
  const owner = data.people.find(p => p.id === coaches.find(m => m.role === "owner")?.profile_id);
  const outside = data.people.filter(p => p.role === "professional" && !p.is_master && !coaches.some(m => m.profile_id === p.id));
  const c = studioCommunity(studio.id, data, data.x.posts);

  const add = coach => {
    const old = data.studios.find(s => studiosOf(coach, data.members).some(m => m.studio_id === s.id));
    if (old) { setNotice(null); setAsking({ coach, from: old.brand_name || old.name }); return; }
    run(() => setCoachStudio(coach, studio.id), n => `Coach aggiunto allo studio.${moved(n)}`);
  };

  return (
    <div className="gx-detail">
      <Notice notice={notice} />
      {studio.suspended_at && (
        <div className="notice warning gx-confirm">
          <div>Studio sospeso il {day(studio.suspended_at)}. Chi è stato fermato con lui non può entrare; i dati restano.</div>
          <div className="actions"><button type="button" className="btn sm" disabled={busy} onClick={() => run(() => suspendStudio(studio.id, false), n => `Studio riattivato${n === true ? "" : `: ${n === 1 ? "una persona può" : `${n} persone possono`} di nuovo entrare`}.`)}>Riattiva lo studio</button></div>
        </div>
      )}
      <div className="gx-top">
        {own?.person && <button type="button" className="btn" onClick={() => onConsole(own)}><LayoutDashboard size={18} strokeWidth={1.5} aria-hidden="true" />Apri la console</button>}
        <button type="button" className="btn secondary" aria-expanded={asking === "edit"} onClick={() => open(asking === "edit" ? null : "edit")}><Palette size={18} strokeWidth={1.5} aria-hidden="true" />{asking === "edit" ? "Chiudi le modifiche" : "Modifica lo studio"}</button>
        {!studio.suspended_at && <Menu label={`Altre azioni per ${studio.brand_name || studio.name}`} items={[
          { label: "Sospendi lo studio", icon: PauseCircle, danger: true, onSelect: () => open("suspend") },
          { label: "Elimina lo studio", icon: Trash2, danger: true, onSelect: () => open("delete") },
        ]} />}
      </div>
      {asking === "suspend" && <SuspendStudio busy={busy} athletes={athletes.length} onCancel={() => setAsking(null)}
        onSave={async (withAthletes, reason) => { setAsking(null); await run(() => suspendStudio(studio.id, true, withAthletes, reason), n => `Studio sospeso: ${n === 1 ? "una persona fermata" : `${n === true ? 0 : n} persone fermate`}.`); }} />}
      {asking === "delete" && <Confirm yes="Elimina lo studio" danger busy={busy} onNo={() => setAsking(null)} onYes={async () => { if (await run(() => deleteStudio(studio.id))) onClose(); }}>Eliminare {studio.brand_name || studio.name}? Coach e atleti restano e tornano a vedere il marchio della piattaforma. Loghi e colore si perdono.</Confirm>}
      {asking === "edit" && (
        <div className="gx-box">
          <StudioForm studio={studio} data={data} onChanged={onChanged} />
          <h3>Loghi</h3>
          <LogoFields studio={studio} onSaved={async () => { await onChanged(); refresh(); }} />
        </div>
      )}

      <h3>Coach <span className="muted num">{coaches.length}</span></h3>
      <ul className="gx-list">
        {coaches.map(m => (
          <li key={m.profile_id} className="gx-pairrow">
            <button type="button" className="gx-row" onClick={() => onOpen(m.profile_id)}><span>{names[m.profile_id] || "Senza nome"}<small>{m.role === "owner" ? "Titolare" : "Coach"}</small></span><ChevronRight size={17} strokeWidth={1.75} aria-hidden="true" /></button>
            {m.role !== "owner" && <button type="button" className="icon-btn" aria-label={`Togli ${names[m.profile_id]} dallo studio`} disabled={busy} onClick={() => setAsking({ coach: m.profile_id })}><X size={18} strokeWidth={1.5} /></button>}
          </li>
        ))}
      </ul>
      {asking?.coach && (
        <Confirm yes={asking.from ? "Sposta qui" : "Togli dallo studio"} busy={busy} onNo={() => setAsking(null)}
          onYes={async () => { const { coach, from } = asking; setAsking(null); await run(() => setCoachStudio(coach, from ? studio.id : null), n => (from ? `Coach spostato.${moved(n)}` : "Coach tolto dallo studio.")); }}>
          {asking.from ? `${names[asking.coach]} lascia ${asking.from} e passa qui con i suoi atleti, che vedranno questo marchio. Dati e chat non cambiano.`
            : `${names[asking.coach]} resta coach e tiene i suoi atleti, ma tutti vedranno il marchio della piattaforma.`}
        </Confirm>
      )}
      <select className="input" value="" disabled={busy} aria-label="Aggiungi un coach allo studio"
        onChange={e => { if (e.target.value === "nuovo") onGo("inviti", { item: "coach" }); else if (e.target.value) add(e.target.value); }}>
        <option value="">Aggiungi un coach…</option>
        {outside.map(p => <option key={p.id} value={p.id}>{p.full_name || "Senza nome"}</option>)}
        <option value="nuovo">Invitane uno nuovo…</option>
      </select>

      <details className="gx-more">
        <summary>Atleti ({athletes.length})</summary>
        <ul className="gx-list">
          {athletes.length === 0 && <li className="muted">Ancora nessuno.</li>}
          {athletes.map(id => <li key={id}><button type="button" className="gx-row" onClick={() => onOpen(id)}><span>{names[id] || "Senza nome"}</span><ChevronRight size={17} strokeWidth={1.75} aria-hidden="true" /></button></li>)}
        </ul>
      </details>
      <details className="gx-more">
        <summary>Community</summary>
        <Facts rows={[
          { label: "Atleti dentro", value: `${c.athletes}${c.posters ? `, ${c.posters} possono pubblicare` : ""}` },
          { label: "Post negli ultimi 7 giorni", value: c.week },
          { label: "Ultimo post", value: c.last ? since(c.last) : "Nessuno nell'ultimo mese" },
        ]} />
        <p className="muted gx-tight">Chi entra lo decide il coach, atleta per atleta.</p>
        {owner && <button type="button" className="btn ghost sm gx-start" onClick={() => onAssist(owner, "/community")}><Eye size={16} strokeWidth={1.5} aria-hidden="true" />Leggi la bacheca come {owner.full_name || "il titolare"}</button>}
      </details>
      <details className="gx-more">
        <summary>Titolare dei dati</summary>
        <ControllerForm studioId={studio.id} onSaved={() => onChanged()} />
      </details>
      <PracticeBlock studioId={studio.id} />

    </div>
  );
}

function SuspendStudio({ athletes, busy, onSave, onCancel }) {
  const [reason, setReason] = useState("");
  const [all, setAll] = useState(false);
  return (
    <form className="gx-box" onSubmit={e => { e.preventDefault(); onSave(all, reason.trim()); }}>
      <p>I coach di questo studio escono subito e non possono rientrare. Chi lavora anche in un altro studio attivo continua. I dati restano e puoi riattivare quando vuoi.</p>
      {athletes > 0 && (
        <label className="gx-check"><input type="checkbox" className="check" checked={all} onChange={e => setAll(e.target.checked)} />
          <span>Ferma anche gli atleti<small>Senza questa scelta gli atleti continuano a usare l'app, ma nessuno li segue.</small></span>
        </label>
      )}
      <label className="field"><span>Motivo (lo vedi solo tu, nel registro)</span>
        <input className="input" value={reason} maxLength={200} onChange={e => setReason(e.target.value)} />
      </label>
      <div className="actions"><button className="btn sm gx-danger" disabled={busy}>{busy ? "Attendi…" : "Sospendi lo studio"}</button><button type="button" className="btn ghost sm" onClick={onCancel}>Annulla</button></div>
    </form>
  );
}
