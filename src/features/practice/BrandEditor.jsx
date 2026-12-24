import { useState } from "react";
import ColorChoice from "../../ui/studio/ColorChoice.jsx";
import LogoFields from "../../ui/studio/LogoFields.jsx";
import StudioPreview from "../../ui/studio/StudioPreview.jsx";
import { useBrand } from "../../lib/brand.jsx";
import { useUnsavedGuard } from "../../lib/unsavedGuard.jsx";
import { saveStudioBrand } from "./practiceApi.js";
import { Block } from "./fields.jsx";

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
  const saved = async () => { await onSaved(); refresh(); };

  const save = async () => {
    setBusy(true); setMessage(null);
    try {
      await saveStudioBrand(studio.id, { brand_name: form.brand_name.trim() || null, tagline: form.tagline.trim() || null, accent: form.accent || null });
      await saved();
      setMessage({ ok: true, text: "Aspetto salvato: i tuoi atleti lo vedono alla prossima apertura." });
    } catch { setMessage({ text: "Non riesco a salvare. Riprova." }); }
    setBusy(false);
  };

  return (
    <div className="ios-form pm-editor">
      <div className="pm-cols">
        <div>
          <Block title="Colore dello studio" foot="È il colore di partenza per tutti i tuoi atleti: ognuno può sceglierne un altro per sé dalle impostazioni, e lo vede solo lui. Ogni tinta ha già la sua versione per il tema scuro e si legge bene in tutti e due.">
            <ColorChoice value={form.accent} onChange={accent => change({ accent })} disabled={readOnly} />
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
            <StudioPreview studio={studio} name={form.brand_name || studio.name} accent={form.accent} />
          </Block>
          <Block title="Loghi" foot="Va bene qualunque immagine: l'app la alleggerisce e toglie i margini vuoti. Si salvano appena li scegli.">
            <LogoFields studio={studio} readOnly={readOnly} onSaved={saved} />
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
