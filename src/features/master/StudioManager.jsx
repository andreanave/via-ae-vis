import { useState } from "react";
import { ChevronRight, X } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useAuth } from "../auth/AuthProvider.jsx";
import { useBrand } from "../../lib/brand.jsx";
import { rpcErrorMessage } from "../../lib/rpcErrors.js";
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
export default function StudioManager({ data, onChanged, onOpen }) {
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
            return (
              <li key={s.id}>
                <button type="button" className="person person-row" onClick={() => open(s)}>
                  <span className="person-name">
                    <span>{s.brand_name || s.name}</span>
                    <span className="muted hint">Titolare {nameOf(members.find(m => m.studio_id === s.id && m.role === "owner")?.profile_id)} · {coaches} {coaches === 1 ? "coach" : "coach"} · {athletes} {athletes === 1 ? "atleta" : "atleti"}</span>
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
        <form className="stack" onSubmit={save} noValidate>
          {message && <div className="notice" role="status">{message}</div>}
          <div className="field">
            <label htmlFor="st-name">Nome dello studio</label>
            <input id="st-name" className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="st-brand">Nome del marchio (se diverso)</label>
            <input id="st-brand" className="input" placeholder="Vis Æ Vis" value={form.brand_name || ""} onChange={e => setForm({ ...form, brand_name: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="st-tag">Frase sotto il marchio (facoltativa)</label>
            <input id="st-tag" className="input" value={form.tagline || ""} onChange={e => setForm({ ...form, tagline: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="st-accent">Colore principale</label>
            <div className="actions color-pick">
              <input type="color" aria-label="Scegli il colore" value={/^#[0-9a-fA-F]{6}$/.test(form.accent || "") ? form.accent : "#1c3d32"}
                onChange={e => setForm({ ...form, accent: e.target.value })} className="swatch" />
              <input id="st-accent" className="input" placeholder="#1C3D32" value={form.accent || ""} onChange={e => setForm({ ...form, accent: e.target.value.trim() })} data-grow />
            </div>
          </div>
          <div className="field">
            <label htmlFor="st-owner">Titolare</label>
            <select id="st-owner" className="input" value={form.owner} onChange={e => setForm({ ...form, owner: e.target.value })}>
              <option value="">Nessuno</option>
              {professionals.map(p => <option key={p.id} value={p.id}>{p.full_name || "Senza nome"}</option>)}
            </select>
          </div>
          {form.id ? LOGOS.map(([field, label]) => (
            <div key={field} className="field">
              <label htmlFor={`st-${field}`}>{label}</label>
              {form[field] && <img src={form[field]} alt="" className={`logo-preview${field === "logo_dark_url" ? " on-dark" : ""}`} />}
              <input id={`st-${field}`} type="file" accept="image/png,image/svg+xml,image/webp,image/jpeg" disabled={busy}
                onChange={e => upload(field, e.target.files?.[0])} />
            </div>
          )) : <p className="muted hint">Salva lo studio per caricare i loghi.</p>}
          {form.id && (
            <div>
              <span className="eyebrow">Anteprima</span>
              <div className="brand-preview"><BrandMark variant="logo" brand={{ brand_name: form.brand_name || form.name, logo_light_url: form.logo_light_url, logo_dark_url: form.logo_dark_url }} /></div>
            </div>
          )}
          <div className="actions">
            <button className="btn" type="submit" disabled={busy}>{busy ? "Attendi…" : "Salva"}</button>
            <button className="btn ghost" type="button" onClick={close}>Chiudi</button>
          </div>
          {form.id && (
            <section className="stack master-sub">
              <h3 className="eyebrow">Coach dello studio</h3>
              <ul className="lines">
                {coachesOf(form.id).map(m => (
                  <li key={m.profile_id} className="invite-row">
                    <button type="button" className="btn link" onClick={() => onOpen(m.profile_id)}>{nameOf(m.profile_id)}</button>
                    <span className="muted hint">{m.role === "owner" ? "Titolare" : "Coach"}</span>
                    {m.role !== "owner" && (
                      <button type="button" className="icon-btn" aria-label={`Togli ${nameOf(m.profile_id)} dallo studio`} disabled={busy}
                        onClick={() => memberAction(() => removeMember(form.id, m.profile_id), "Coach tolto dallo studio.")}><X size={18} strokeWidth={1.5} /></button>
                    )}
                  </li>
                ))}
              </ul>
              <label className="field">
                <span>Aggiungi un coach allo studio</span>
                <select className="input" value="" disabled={busy}
                  onChange={e => e.target.value && memberAction(() => addMember(form.id, e.target.value), "Coach aggiunto allo studio.")}>
                  <option value="">Scegli…</option>
                  {professionals.filter(p => !coachesOf(form.id).some(m => m.profile_id === p.id)).map(p => <option key={p.id} value={p.id}>{p.full_name || "Senza nome"}</option>)}
                </select>
              </label>
              <h3 className="eyebrow">Atleti ({athletesOf(form.id).length})</h3>
              <p className="muted hint">{athletesOf(form.id).map(nameOf).join(", ") || "Nessun atleta."}</p>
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
            </section>
          )}
        </form>
      )}
      </Sheet>
      {message && !form && <div className="notice" role="status">{message}</div>}
    </div>
  );
}
