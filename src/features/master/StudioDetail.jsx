import { useState } from "react";
import { ChevronRight, Eye, PauseCircle, Trash2, UserPlus, X } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useAuth } from "../auth/AuthProvider.jsx";
import { useBrand } from "../../lib/brand.jsx";
import { formatDay } from "../../lib/format.js";
import { since, studioCommunity, studioPeople, studiosOf } from "../../lib/masterConsole.js";
import { Confirm, Facts, Notice, nameMap, useAction } from "./parts.jsx";
import PracticeBlock from "./PracticeBlock.jsx";
import { deleteStudio, setCoachStudio, suspendStudio } from "./masterApi.js";

const day = iso => formatDay(String(iso).slice(0, 10));
const moved = n => (n === true || !n ? "" : n === 1 ? " È passato anche il suo atleta." : ` Sono passati anche i suoi ${n} atleti.`);

const HEX = /^#[0-9a-fA-F]{6}$/;
const LOGOS = [["logo_light_url", "Logo per il tema chiaro"], ["logo_dark_url", "Logo per il tema scuro"], ["icon_url", "Icona quadrata"]];

// Nome, marchio, colore e titolare.
export function StudioForm({ studio = null, data, onChanged, onSaved, onCancel }) {
  const { user } = useAuth();
  const { refresh } = useBrand();
  const { busy, notice, setNotice, run } = useAction(async () => { await onChanged(); refresh(); });
  const owner = studio ? data.members.find(m => m.studio_id === studio.id && m.role === "owner")?.profile_id || "" : "";
  const [form, setForm] = useState({ name: studio?.name || "", brand_name: studio?.brand_name || "", tagline: studio?.tagline || "", accent: studio?.accent || "", owner });
  const set = patch => setForm(f => ({ ...f, ...patch }));
  const coaches = data.people.filter(p => p.role === "professional" && (!p.is_master || p.id === owner));
  const from = form.owner && form.owner !== owner && data.studios.find(s => s.id !== studio?.id && studiosOf(form.owner, data.members).some(m => m.studio_id === s.id));

  const submit = async e => {
    e.preventDefault();
    if (!form.name.trim()) { setNotice({ tone: "error", text: "Scrivi il nome dello studio." }); return; }
    if (form.accent && !HEX.test(form.accent)) { setNotice({ tone: "error", text: "Il colore va scritto come #1C3D32." }); return; }
    const row = { name: form.name.trim(), brand_name: form.brand_name.trim() || null, tagline: form.tagline.trim() || null, accent: form.accent || null, updated_at: new Date().toISOString() };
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
      <div className="gx-pair">
        <div className="field"><label htmlFor="st-accent">Colore principale</label>
          <span className="gx-color">
            <input type="color" aria-label="Scegli il colore" value={HEX.test(form.accent) ? form.accent : "#1c3d32"} onChange={e => set({ accent: e.target.value })} />
            <input id="st-accent" className="input num" placeholder="#1C3D32" value={form.accent} onChange={e => set({ accent: e.target.value.trim() })} />
          </span>
        </div>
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

export default function StudioDetail({ studio, data, onChanged, onOpen, onAssist, onGo, onClose }) {
  const { refresh } = useBrand();
  const { busy, notice, setNotice, run } = useAction(async () => { await onChanged(); refresh(); });
  const [asking, setAsking] = useState(null); // "delete" | "suspend" | { coach, from }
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
  const upload = (field, file) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { setNotice({ tone: "error", text: "Il file supera 2 MB." }); return; }
    run(async () => {
      const ext = (file.name.split(".").pop() || "png").toLowerCase();
      const path = `${studio.id}/${field.replace("_url", "")}-${Date.now()}.${ext}`;
      const up = await supabase.storage.from("brand-assets").upload(path, file, { contentType: file.type, upsert: true });
      if (up.error) throw up.error;
      const url = supabase.storage.from("brand-assets").getPublicUrl(path).data.publicUrl;
      const { error } = await supabase.from("studios").update({ [field]: url, updated_at: new Date().toISOString() }).eq("id", studio.id);
      if (error) throw error;
    }, "Immagine aggiornata.");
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
      <StudioForm studio={studio} data={data} onChanged={onChanged} />

      <h3>Loghi</h3>
      <ul className="gx-list">
        {LOGOS.map(([field, label]) => (
          <li key={field} className="gx-row still">
            <span>{label}</span>
            {studio[field] && <img src={studio[field]} alt="" className={`logo-thumb${field === "logo_dark_url" ? " on-dark" : ""}`} />}
            <label className="btn ghost sm master-file">{studio[field] ? "Cambia" : "Carica"}
              <input type="file" accept="image/png,image/svg+xml,image/webp,image/jpeg" disabled={busy} aria-label={label} onChange={e => upload(field, e.target.files?.[0])} />
            </label>
          </li>
        ))}
      </ul>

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
      <div className="gx-inline-form">
        {outside.length > 0 && (
          <select className="input" value="" disabled={busy} aria-label="Aggiungi un coach allo studio" onChange={e => e.target.value && add(e.target.value)}>
            <option value="">Aggiungi un coach…</option>
            {outside.map(p => <option key={p.id} value={p.id}>{p.full_name || "Senza nome"}</option>)}
          </select>
        )}
        <button type="button" className="btn ghost sm" onClick={() => onGo("inviti", { item: "coach" })}><UserPlus size={16} strokeWidth={1.75} aria-hidden="true" />Invitane uno nuovo</button>
      </div>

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
      <PracticeBlock studioId={studio.id} />

      {asking === "suspend" && <SuspendStudio busy={busy} athletes={athletes.length} onCancel={() => setAsking(null)}
        onSave={async (withAthletes, reason) => { setAsking(null); await run(() => suspendStudio(studio.id, true, withAthletes, reason), n => `Studio sospeso: ${n === 1 ? "una persona fermata" : `${n === true ? 0 : n} persone fermate`}.`); }} />}
      {!studio.suspended_at && !asking && <button type="button" className="btn ghost sm danger gx-start" onClick={() => { setNotice(null); setAsking("suspend"); }}><PauseCircle size={16} strokeWidth={1.75} aria-hidden="true" />Sospendi lo studio</button>}
      {asking === "delete"
        ? <Confirm yes="Elimina lo studio" danger busy={busy} onNo={() => setAsking(null)} onYes={async () => { if (await run(() => deleteStudio(studio.id))) onClose(); }}>Eliminare {studio.brand_name || studio.name}? Coach e atleti restano e tornano a vedere il marchio della piattaforma. Loghi e colore si perdono.</Confirm>
        : !asking && !studio.suspended_at && <button type="button" className="btn ghost sm danger gx-start" onClick={() => setAsking("delete")}><Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />Elimina lo studio</button>}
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
