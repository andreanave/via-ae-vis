import { useState } from "react";
import { ChevronRight, Eye, X } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useAuth } from "../auth/AuthProvider.jsx";
import { useBrand } from "../../lib/brand.jsx";
import { rpcErrorMessage } from "../../lib/rpcErrors.js";
import { since, studioCommunity } from "../../lib/masterConsole.js";
import BrandMark from "../../ui/BrandMark.jsx";
import Sheet from "../../ui/Sheet.jsx";
import { addMember, deleteStudio, removeMember } from "./masterApi.js";

const LOGOS = [
  ["logo_light_url", "Logo per tema chiaro"],
  ["logo_dark_url", "Logo per tema scuro"],
  ["icon_url", "Icona quadrata"],
];

// Studi e marchi: il master crea lo studio, sceglie titolare e coach, carica logo e colore.
// Gli atleti di uno studio sono quelli seguiti dai suoi coach.
export default function StudioManager({ data, onChanged, onOpen, onAssist }) {
  const { user } = useAuth();
  const { refresh } = useBrand();
  const { studios, members, people, links } = data;
  const professionals = people.filter(p => p.role === "professional");
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const load = onChanged;

  const open = studio => {
    setOpenId(studio?.id || "new"); setMessage(""); setConfirmDelete(false);
    setForm(studio
      ? { ...studio, owner: members.find(m => m.studio_id === studio.id && m.role === "owner")?.profile_id || "" }
      : { name: "", brand_name: "", tagline: "", accent: "", owner: "" });
  };

  const save = async event => {
    event.preventDefault();
    if (!form.name.trim()) { setMessage("Scrivi il nome dello studio."); return; }
    if (form.accent && !/^#[0-9a-fA-F]{6}$/.test(form.accent)) { setMessage("Il colore va scritto come #1C3D32."); return; }
    setBusy(true); setMessage("");
    const row = { name: form.name.trim(), brand_name: form.brand_name?.trim() || null, tagline: form.tagline?.trim() || null,
      accent: form.accent || null, updated_at: new Date().toISOString() };
    let id = form.id;
    const res = id
      ? await supabase.from("studios").update(row).eq("id", id)
      : await supabase.from("studios").insert({ ...row, created_by: user.id }).select("id").single();
    if (res.error) { setBusy(false); setMessage("Non riesco a salvare lo studio."); return; }
    id = id || res.data.id;
    const currentOwner = members.find(m => m.studio_id === id && m.role === "owner")?.profile_id;
    if (form.owner !== (currentOwner || "")) {
      if (currentOwner) await supabase.from("studio_members").delete().eq("studio_id", id).eq("profile_id", currentOwner);
      if (form.owner) await supabase.from("studio_members").upsert({ studio_id: id, profile_id: form.owner, role: "owner" });
    }
    setBusy(false);
    await load(); refresh();
    setForm(f => ({ ...f, id })); setOpenId(id);
    setMessage("Studio salvato.");
  };

  const upload = async (field, file) => {
    if (!file || !form.id) return;
    if (file.size > 2 * 1024 * 1024) { setMessage("Il file supera 2 MB."); return; }
    setBusy(true); setMessage("");
    const ext = (file.name.split(".").pop() || "png").toLowerCase();
    const path = `${form.id}/${field.replace("_url", "")}-${Date.now()}.${ext}`;
    const up = await supabase.storage.from("brand-assets").upload(path, file, { contentType: file.type, upsert: true });
    if (up.error) { setBusy(false); setMessage("Caricamento non riuscito."); return; }
    const url = supabase.storage.from("brand-assets").getPublicUrl(path).data.publicUrl;
    const { error } = await supabase.from("studios").update({ [field]: url, updated_at: new Date().toISOString() }).eq("id", form.id);
    setBusy(false);
    if (error) { setMessage("Caricamento non riuscito."); return; }
    setForm(f => ({ ...f, [field]: url }));
    await load(); refresh();
  };

  const nameOf = id => people.find(p => p.id === id)?.full_name || "—";
  const coachesOf = id => members.filter(m => m.studio_id === id);
  const athletesOf = id => {
    const coachIds = new Set(coachesOf(id).map(m => m.profile_id));
    return [...new Set(links.filter(l => l.status === "active" && (coachIds.has(l.professional_id) || l.studio_id === id)).map(l => l.athlete_id))];
  };
  const memberAction = async (fn, ok) => {
    setBusy(true); setMessage("");
    try { await fn(); await load(); refresh(); setMessage(ok); } catch (err) { setMessage(rpcErrorMessage(err)); }
    setBusy(false);
  };
  const close = () => { setOpenId(null); setForm(null); setConfirmDelete(false); };

  return (
    <div className="stack">
      <section className="stack">
      <div className="section-head">
        <h2 className="eyebrow">Studi e marchi</h2>
        <button className="btn ghost sm" type="button" onClick={() => open(null)}>Nuovo studio</button>
      </div>
      <p className="muted hint">I coach di uno studio e i loro atleti vedono nome, logo e colore dello studio. Chi non ha uno studio vede il marchio della piattaforma.</p>
      {studios.length === 0 && <p className="muted hint">Nessuno studio.</p>}
      {studios.length > 0 && (
        <ul className="lines">
          {studios.map(s => {
            const coaches = coachesOf(s.id).length;
            const athletes = athletesOf(s.id).length;
            const comm = studioCommunity(s.id, data, data.x?.posts || []);
            return (
              <li key={s.id}>
                <button type="button" className="person person-row" onClick={() => open(s)}>
                  <span className="person-name">
                    <span>{s.brand_name || s.name}</span>
                    <span className="muted hint">Titolare {nameOf(members.find(m => m.studio_id === s.id && m.role === "owner")?.profile_id)} · {coaches} coach · {athletes} {athletes === 1 ? "atleta" : "atleti"} · community {comm.athletes ? `con ${comm.athletes} ${comm.athletes === 1 ? "atleta" : "atleti"}` : "vuota"}</span>
                  </span>
                  <ChevronRight size={18} strokeWidth={1.5} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      </section>
      <Sheet open={Boolean(form && openId)} onClose={close} title={openId === "new" ? "Nuovo studio" : (form?.brand_name || form?.name || "Studio")} wide>
      {form && openId && (
        <form className="stack master-studio" onSubmit={save} noValidate>
          {message && <div className="notice" role="status">{message}</div>}
          <h3 className="ios-header">Studio</h3>
          <ul className="ios-group">
            <li className="ios-row"><label className="ios-label" htmlFor="st-name">Nome</label>
              <input id="st-name" className="ios-input" placeholder="Obbligatorio" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></li>
            <li className="ios-row"><label className="ios-label" htmlFor="st-brand">Marchio</label>
              <input id="st-brand" className="ios-input" placeholder="Se diverso dal nome" value={form.brand_name || ""} onChange={e => setForm({ ...form, brand_name: e.target.value })} /></li>
            <li className="ios-row"><label className="ios-label" htmlFor="st-tag">Frase sotto il marchio</label>
              <input id="st-tag" className="ios-input" placeholder="Facoltativa" value={form.tagline || ""} onChange={e => setForm({ ...form, tagline: e.target.value })} /></li>
            <li className="ios-row"><label className="ios-label" htmlFor="st-accent">Colore principale</label>
              <input id="st-accent" className="ios-input" placeholder="#1C3D32" value={form.accent || ""} onChange={e => setForm({ ...form, accent: e.target.value.trim() })} />
              <input type="color" aria-label="Scegli il colore" className="swatch" value={/^#[0-9a-fA-F]{6}$/.test(form.accent || "") ? form.accent : "#1c3d32"}
                onChange={e => setForm({ ...form, accent: e.target.value })} /></li>
            <li className="ios-row"><label className="ios-label" htmlFor="st-owner">Titolare</label>
              <select id="st-owner" className="ios-input master-select" value={form.owner} onChange={e => setForm({ ...form, owner: e.target.value })}>
                <option value="">Nessuno</option>
                {professionals.map(p => <option key={p.id} value={p.id}>{p.full_name || "Senza nome"}</option>)}
              </select></li>
          </ul>
          <h3 className="ios-header">Loghi</h3>
          {form.id ? (
            <ul className="ios-group">
              {LOGOS.map(([field, label]) => (
                <li key={field} className="ios-row">
                  <span className="ios-label">{label}</span>
                  {form[field] && <img src={form[field]} alt="" className={`logo-thumb${field === "logo_dark_url" ? " on-dark" : ""}`} />}
                  <label className="btn ghost sm master-file">
                    {form[field] ? "Cambia" : "Carica"}
                    <input type="file" accept="image/png,image/svg+xml,image/webp,image/jpeg" disabled={busy} aria-label={label}
                      onChange={e => upload(field, e.target.files?.[0])} />
                  </label>
                </li>
              ))}
            </ul>
          ) : <p className="muted hint master-under">Salva lo studio per caricare i loghi.</p>}
          {form.id && (
            <div className="brand-preview"><BrandMark variant="logo" brand={{ brand_name: form.brand_name || form.name, logo_light_url: form.logo_light_url, logo_dark_url: form.logo_dark_url }} /></div>
          )}
          <div className="actions">
            <button className="btn" type="submit" disabled={busy}>{busy ? "Attendi…" : "Salva"}</button>
            <button className="btn ghost" type="button" onClick={close}>Chiudi</button>
          </div>
          {form.id && (
            <>
              <h3 className="ios-header">Coach dello studio</h3>
              <ul className="ios-group">
                {coachesOf(form.id).map(m => (
                  <li key={m.profile_id} className="ios-row">
                    <button type="button" className="master-row-btn" onClick={() => onOpen(m.profile_id)}>
                      <span className="ios-label">{nameOf(m.profile_id)}</span>
                      <span className="ios-value">{m.role === "owner" ? "Titolare" : "Coach"}</span>
                    </button>
                    {m.role !== "owner" && (
                      <button type="button" className="icon-btn" aria-label={`Togli ${nameOf(m.profile_id)} dallo studio`} disabled={busy}
                        onClick={() => memberAction(() => removeMember(form.id, m.profile_id), "Coach tolto dallo studio.")}><X size={18} strokeWidth={1.5} /></button>
                    )}
                  </li>
                ))}
                <li className="ios-row"><label className="ios-label" htmlFor="st-add">Aggiungi un coach</label>
                  <select id="st-add" className="ios-input master-select" value="" disabled={busy}
                    onChange={e => e.target.value && memberAction(() => addMember(form.id, e.target.value), "Coach aggiunto allo studio.")}>
                    <option value="">Scegli…</option>
                    {professionals.filter(p => !coachesOf(form.id).some(m => m.profile_id === p.id)).map(p => <option key={p.id} value={p.id}>{p.full_name || "Senza nome"}</option>)}
                  </select></li>
              </ul>
              <CommunityBlock studioId={form.id} data={data} owner={members.find(m => m.studio_id === form.id && m.role === "owner")?.profile_id}
                people={people} onAssist={onAssist} />
              <h3 className="ios-header">Atleti ({athletesOf(form.id).length})</h3>
              <ul className="ios-group">
                {athletesOf(form.id).length === 0 && <li className="ios-row muted">Nessun atleta.</li>}
                {athletesOf(form.id).map(id => (
                  <li key={id}><button type="button" className="ios-row" onClick={() => onOpen(id)}>
                    <span className="ios-label">{nameOf(id)}</span><ChevronRight className="ios-chevron" size={18} strokeWidth={2} aria-hidden="true" />
                  </button></li>
                ))}
              </ul>
              <div className="master-danger">
                {!confirmDelete ? (
                  <button type="button" className="btn ghost sm danger" onClick={() => setConfirmDelete(true)}>Elimina lo studio</button>
                ) : (
                  <div className="notice warning" role="alertdialog" aria-label="Conferma eliminazione">
                    <p>Eliminare {form.brand_name || form.name}? Coach e atleti restano e tornano a vedere il marchio della piattaforma. Loghi e colore dello studio si perdono.</p>
                    <div className="actions">
                      <button type="button" className="btn sm" disabled={busy}
                        onClick={async () => { await memberAction(() => deleteStudio(form.id), "Studio eliminato."); close(); }}>Elimina</button>
                      <button type="button" className="btn ghost sm" onClick={() => setConfirmDelete(false)}>Annulla</button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </form>
      )}
      </Sheet>
      {message && !form && <div className="notice" role="status">{message}</div>}
    </div>
  );
}

// Community dello studio: chi è dentro e quanto si scrive. Il master la legge entrando come il titolare (sola lettura).
function CommunityBlock({ studioId, data, owner, people, onAssist }) {
  const c = studioCommunity(studioId, data, data.x?.posts || []);
  const ownerP = people.find(p => p.id === owner);
  return (
    <>
      <h3 className="ios-header">Community dello studio</h3>
      <ul className="ios-group">
        <li className="ios-row"><span className="ios-label">Atleti dentro</span><span className="ios-value">{c.athletes}{c.posters ? ` · ${c.posters} possono pubblicare` : ""}</span></li>
        <li className="ios-row"><span className="ios-label">Post negli ultimi 7 giorni</span><span className="ios-value">{c.week}</span></li>
        <li className="ios-row"><span className="ios-label">Ultimo post</span><span className="ios-value">{c.last ? since(c.last) : "Nessuno nell'ultimo mese"}</span></li>
        {ownerP && onAssist && (
          <li>
            <button type="button" className="ios-row accent" onClick={() => onAssist(ownerP, "/community")}>
              <Eye size={18} strokeWidth={1.5} aria-hidden="true" /><span className="ios-label">Leggi la bacheca come {ownerP.full_name || "il titolare"}</span>
            </button>
          </li>
        )}
      </ul>
      <p className="muted hint master-under">Chi entra nella community lo decide il coach, atleta per atleta.</p>
    </>
  );
}
