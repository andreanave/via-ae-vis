import { useState } from "react";
import { Check } from "lucide-react";
import BrandMark from "../../ui/BrandMark.jsx";
import { brandTints, onAccentFor, readableAccent } from "../../ui/theme.js";
import { BRAND } from "../../config/brand.js";
import { useBrand } from "../../lib/brand.jsx";
import { useUnsavedGuard } from "../../lib/unsavedGuard.jsx";
import { saveStudioBrand, uploadStudioLogo } from "./practiceApi.js";
import { Block } from "./fields.jsx";

const COLORS = [["#1c3d32", "Bosco"], ["#1f3a5f", "Notte"], ["#2f6690", "Mare"], ["#0f766e", "Petrolio"], ["#5b3a8c", "Viola"], ["#8c2f4b", "Vino"], ["#b3402a", "Mattone"], ["#c2410c", "Arancio"], ["#8a6a1f", "Ocra"], ["#33333a", "Grafite"]];
const LOGOS = [["logo_light_url", "Logo per tema chiaro"], ["logo_dark_url", "Logo per tema scuro"], ["icon_url", "Icona quadrata"]];
const HEX = /^#[0-9a-fA-F]{6}$/;

// Aspetto dello studio, cambiato dal titolare: lo vedono i coach e tutti gli atleti dello studio.
export default function BrandEditor({ studio, readOnly, onSaved }) {
  const { refresh } = useBrand();
  const pick = s => ({ brand_name: s.brand_name || "", tagline: s.tagline || "", accent: (s.accent || "").toLowerCase() });
  const [form, setForm] = useState(() => pick(studio));
  const [message, setMessage] = useState(null); // { ok, text }
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(form) !== JSON.stringify(pick(studio));
  useUnsavedGuard(dirty, "l'aspetto dello studio");
  const change = patch => { setForm(f => ({ ...f, ...patch })); setMessage(null); };
  const valid = !form.accent || HEX.test(form.accent);
  const accent = valid && form.accent ? form.accent : BRAND.accent.light;
  const shown = readableAccent(accent);

  const run = async (fn, ok, fail) => {
    setBusy(true); setMessage(null);
    try { await fn(); await onSaved(); refresh(); setMessage({ ok: true, text: ok }); }
    catch (err) { setMessage({ text: err?.message === "too_big" ? "Il file supera 2 MB." : fail }); }
    setBusy(false);
  };
  const save = () => {
    if (!valid) { setMessage({ text: "Il colore va scritto come #1C3D32." }); return; }
    run(() => saveStudioBrand(studio.id, { brand_name: form.brand_name.trim() || null, tagline: form.tagline.trim() || null, accent: form.accent || null }),
      "Aspetto salvato: i tuoi atleti lo vedono alla prossima apertura.", "Non riesco a salvare. Riprova.");
  };

  return (
    <div className="ios-form pm-editor">
      <div className="pm-cols">
        <div>
          <Block title="Colore dello studio" foot="Colora fasce, pulsanti e messaggi, nel tema chiaro e in quello scuro. Se un colore è troppo chiaro per leggere bene, l'app lo scurisce da sola.">
            <div className="pm-colors" role="radiogroup" aria-label="Colore dello studio">
              {COLORS.map(([hex, name]) => (
                <button key={hex} type="button" role="radio" aria-checked={accent === hex} aria-label={name} title={name} className="pm-color" style={{ background: hex }} disabled={readOnly} onClick={() => change({ accent: hex })}>
                  {accent === hex && <Check size={20} strokeWidth={2.25} aria-hidden="true" />}
                </button>
              ))}
            </div>
            <ul className="ios-group"><li className="ios-row">
              <label className="ios-label" htmlFor="pm-accent">Un altro colore</label>
              <input id="pm-accent" className="ios-input" placeholder="#1C3D32" maxLength={7} aria-invalid={!valid} value={form.accent} readOnly={readOnly} onChange={e => change({ accent: e.target.value.trim().toLowerCase() })} />
              <input type="color" className="swatch" aria-label="Scegli il colore" value={accent} disabled={readOnly} onChange={e => change({ accent: e.target.value })} />
            </li></ul>
          </Block>
          <Block title="Nome">
            <ul className="ios-group">
              <li className="ios-row"><label className="ios-label" htmlFor="pm-brand">Nome dello studio</label>
                <input id="pm-brand" className="ios-input" placeholder={studio.name} maxLength={60} value={form.brand_name} readOnly={readOnly} onChange={e => change({ brand_name: e.target.value })} /></li>
              <li className="ios-row"><label className="ios-label" htmlFor="pm-tag">Frase sotto il nome</label>
                <input id="pm-tag" className="ios-input" placeholder="Facoltativa" maxLength={120} value={form.tagline} readOnly={readOnly} onChange={e => change({ tagline: e.target.value })} /></li>
            </ul>
          </Block>
        </div>
        <div>
          <Block title="Anteprima">
            <div className="pm-previews">
              {["light", "dark"].map(theme => <Preview key={theme} theme={theme} accent={shown} raw={accent} name={form.brand_name || studio.name} />)}
            </div>
          </Block>
          <Block title="Loghi" foot="PNG, SVG, WebP o JPG, fino a 2 MB. Si salvano appena li scegli.">
            <ul className="ios-group">
              {LOGOS.map(([field, label]) => (
                <li key={field} className="ios-row">
                  <span className="ios-label">{label}</span>
                  {studio[field] && <img src={studio[field]} alt="" className={`pm-logo${field === "logo_dark_url" ? " on-dark" : ""}`} />}
                  {!readOnly && (
                    <label className="btn ghost sm pm-file">{studio[field] ? "Cambia" : "Carica"}
                      <input type="file" accept="image/png,image/svg+xml,image/webp,image/jpeg" disabled={busy} aria-label={label}
                        onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) run(() => uploadStudioLogo(studio.id, field, file), "Logo caricato.", "Caricamento non riuscito."); }} />
                    </label>
                  )}
                </li>
              ))}
            </ul>
            <div className="brand-preview"><BrandMark variant="logo" brand={{ ...studio, brand_name: form.brand_name || studio.name }} /></div>
          </Block>
        </div>
      </div>
      {message && <div className={`notice${message.ok ? "" : " error"}`} role="status">{message.text}</div>}
      {!readOnly && dirty && (
        <div className="sticky-actions pm-save">
          <button type="button" className="btn block" disabled={busy} onClick={save}>{busy ? "Salvo…" : "Salva l'aspetto"}</button>
          <button type="button" className="btn ghost" disabled={busy} onClick={() => { setForm(pick(studio)); setMessage(null); }}>Annulla</button>
        </div>
      )}
    </div>
  );
}

function Preview({ theme, accent, raw, name }) {
  const t = { "--brand-deep": "#1f4033", "--brand-mid": "#3d7560", "--brand-soft": "#a9c7b6", ...brandTints(raw) };
  const dark = theme === "dark";
  const button = dark ? t["--brand-soft"] : accent;
  return (
    <div className={`pm-preview ${theme}`} aria-hidden="true">
      <div className="pm-pv-band" style={{ background: dark ? t["--brand-deep"] : accent, color: dark ? "#f8f7f4" : onAccentFor(accent) }}><small>{dark ? "Tema scuro" : "Tema chiaro"}</small>{name}</div>
      <div className="pm-pv-body">
        <span className="pm-pv-btn" style={{ background: button, color: onAccentFor(button) }}>Inizia</span>
        <span style={{ color: button }}>Vedi tutto</span>
      </div>
    </div>
  );
}
