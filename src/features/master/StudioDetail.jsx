import { Suspense, lazy, useState } from "react";
import { ChevronRight, Eye, Trash2, UserPlus, X } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useAuth } from "../auth/AuthProvider.jsx";
import { useBrand } from "../../lib/brand.jsx";
import { since, studioCommunity, studioPeople } from "../../lib/masterConsole.js";
import { Confirm, Facts, Notice, nameMap, useAction } from "./parts.jsx";
import { addMember, deleteStudio, removeMember } from "./masterApi.js";

const HEX = /^#[0-9a-fA-F]{6}$/;
const LOGOS = [["logo_light_url", "Logo per il tema chiaro"], ["logo_dark_url", "Logo per il tema scuro"], ["icon_url", "Icona quadrata"]];

// Regole e personalizzazioni dello studio: il pannello arriva con la personalizzazione per coach. Finché non c'è, la parte non si vede.
const editors = import.meta.glob("../practice/PracticeEditor.jsx");
const loadEditor = Object.values(editors)[0];
const PracticeEditor = loadEditor ? lazy(loadEditor) : null;

// Nome, marchio, colore e titolare.
export function StudioForm({ studio = null, data, onChanged, onSaved, onCancel }) {
  const { user } = useAuth();
  const { refresh } = useBrand();
  const { busy, notice, setNotice, run } = useAction(async () => { await onChanged(); refresh(); });
  const owner = studio ? data.members.find(m => m.studio_id === studio.id && m.role === "owner")?.profile_id || "" : "";
  const [form, setForm] = useState({ name: studio?.name || "", brand_name: studio?.brand_name || "", tagline: studio?.tagline || "", accent: studio?.accent || "", owner });
  const set = patch => setForm(f => ({ ...f, ...patch }));
  const coaches = data.people.filter(p => p.role === "professional" && (!p.is_master || p.id === owner));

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
        // Il titolare di prima resta nello studio come coach.
        if (owner) must(await supabase.from("studio_members").update({ role: "member" }).eq("studio_id", sid).eq("profile_id", owner));
        if (form.owner) must(await supabase.from("studio_members").upsert({ studio_id: sid, profile_id: form.owner, role: "owner" }));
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
  const [asking, setAsking] = useState(false);
  const names = nameMap(data.people);
  const { coaches, athletes } = studioPeople(studio.id, data);
  const owner = data.people.find(p => p.id === coaches.find(m => m.role === "owner")?.profile_id);
  const outside = data.people.filter(p => p.role === "professional" && !p.is_master && !coaches.some(m => m.profile_id === p.id));
  const c = studioCommunity(studio.id, data, data.x.posts);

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
            {m.role !== "owner" && <button type="button" className="icon-btn" aria-label={`Togli ${names[m.profile_id]} dallo studio`} disabled={busy} onClick={() => run(() => removeMember(studio.id, m.profile_id), "Coach tolto dallo studio.")}><X size={18} strokeWidth={1.5} /></button>}
          </li>
        ))}
      </ul>
      <div className="gx-inline-form">
        {outside.length > 0 && (
          <select className="input" value="" disabled={busy} aria-label="Aggiungi un coach allo studio" onChange={e => e.target.value && run(() => addMember(studio.id, e.target.value), "Coach aggiunto allo studio.")}>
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
      {PracticeEditor && (
        <details className="gx-more">
          <summary>Regole e personalizzazione</summary>
          <Suspense fallback={<p className="muted">Caricamento…</p>}><PracticeEditor studioId={studio.id} /></Suspense>
        </details>
      )}

      {asking
        ? <Confirm yes="Elimina lo studio" danger busy={busy} onNo={() => setAsking(false)} onYes={async () => { if (await run(() => deleteStudio(studio.id))) onClose(); }}>Eliminare {studio.brand_name || studio.name}? Coach e atleti restano e tornano a vedere il marchio della piattaforma. Loghi e colore si perdono.</Confirm>
        : <button type="button" className="btn ghost sm danger gx-start" onClick={() => setAsking(true)}><Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />Elimina lo studio</button>}
    </div>
  );
}
