import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { FREE_NEURONS, KIND_LABEL, USD_PER_1000_NEURONS, freeLeft, usageByDay } from "../../lib/aiUsage.js";
import NumberField from "../../ui/NumberField.jsx";

const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
const dayText = d => new Date(`${d}T12:00:00`).toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short" });
const TOOLS = [["meal_text", "Pasti a parole"], ["meal_photo", "Pasti da foto"], ["label", "Etichette"], ["recipe", "Ricette"], ["program", "Schede"], ["diet", "Diete"], ["ask", "Domande"], ["summary", "Riassunti"]];
const LIMITS = [["per_athlete_daily", "Pasti al giorno per persona", 50], ["tools_daily", "Altre letture e domande al giorno per persona", 200], ["global_daily", "Letture al giorno in tutto", 5000]];

// IA (Nave 13/12): interruttore generale, limiti, consumi degli ultimi 14 giorni e chi può usarla.
// Solo conteggi ed esiti: nessun testo, foto o risposta del modello viene salvato.
export default function AiPanel({ data }) {
  const [config, setConfig] = useState(null);
  const [rows, setRows] = useState([]);
  const [access, setAccess] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState("");

  const load = useCallback(async () => {
    setBusy(true);
    const [c, u, a] = await Promise.all([
      supabase.from("ai_config").select("*").maybeSingle(),
      supabase.rpc("ai_usage_summary", { p_days: 14 }),
      supabase.rpc("ai_access_list"),
    ]);
    setBusy(false);
    if (c.error || u.error || a.error) { setError("Non riesco a leggere i dati dell'IA. Riprova tra poco."); return; }
    setError(""); setConfig(c.data); setRows(u.data || []); setAccess(a.data || []);
  }, []);
  useEffect(() => { load(); }, [load]);

  const days = useMemo(() => usageByDay(rows), [rows]);
  const now = today();
  const free = freeLeft(days, now);
  const todayRow = days.find(d => d.day === now);

  const saveConfig = async patch => {
    setConfig(c => ({ ...c, ...patch }));
    const { error: e } = await supabase.from("ai_config").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", true);
    if (e) { setError("Modifica non salvata."); load(); }
  };
  const toggle = async (row, key) => {
    setAccess(list => list.map(r => (r.user_id === row.user_id ? { ...r, [key]: !r[key] } : r)));
    const { error: e } = await supabase.from("ai_access").update({ [key]: !row[key], updated_at: new Date().toISOString() }).eq("athlete_id", row.user_id);
    if (e) { setError("Modifica non salvata."); load(); }
  };
  const add = async () => {
    if (!adding) return;
    const pro = (data?.people || []).find(p => p.id === adding)?.role === "professional";
    const { error: e } = await supabase.from("ai_access").insert({ athlete_id: adding, meal_text: true, meal_photo: true, label: true, recipe: true, voice: false, program: pro, ask: true, summary: pro });
    setAdding("");
    if (e) setError("Non sono riuscito ad aggiungere la persona."); else load();
  };
  const remove = async row => {
    setAccess(list => list.filter(r => r.user_id !== row.user_id));
    const { error: e } = await supabase.from("ai_access").delete().eq("athlete_id", row.user_id);
    if (e) { setError("Non sono riuscito a togliere la persona."); load(); }
  };

  const listed = new Set(access.map(r => r.user_id));
  const others = (data?.people || []).filter(p => !listed.has(p.id)).sort((a, b) => (a.full_name || "").localeCompare(b.full_name || ""));
  // Fornitore dell'ultima lettura. I neuroni sono l'unità di Cloudflare: con un altro fornitore contano i token.
  const used = days.find(d => d.provider)?.provider || "";
  const cloudflare = !used || /^(cloudflare|mock)/.test(used);
  const over = Math.max(0, (todayRow?.neurons || 0) - FREE_NEURONS);

  return (
    <div className="gx-ai ai-panel">
      {error && <div className="notice error" role="alert">{error}</div>}

      <section className="gx-panel stack" aria-labelledby="ai-today">
        <div className="section-head">
          <h2 id="ai-today" className="gx-h">Oggi</h2>
          <button type="button" className="btn ghost sm" onClick={load} disabled={busy}>
            <RefreshCw size={16} strokeWidth={1.5} aria-hidden="true" />{busy ? "Aggiorno…" : "Aggiorna"}
          </button>
        </div>
        <div className="ai-stats">
          <div className="ai-stat"><strong className="num">{todayRow?.total || 0}</strong><span className="muted">letture{config ? ` su ${config.global_daily}` : ""}</span></div>
          {!cloudflare && <div className="ai-stat"><strong className="num">{((todayRow?.tokensIn || 0) + (todayRow?.tokensOut || 0)).toLocaleString("it-IT")}</strong><span className="muted">token oggi</span></div>}
          {cloudflare && <><div className="ai-stat"><strong className="num">{(free.used || 0).toLocaleString("it-IT")}</strong><span className="muted">neuroni su {FREE_NEURONS.toLocaleString("it-IT")}</span></div>
          <div className="ai-stat"><strong className="num">≈ {free.left}</strong><span className="muted">ancora gratis (≈ {free.avg} neuroni l'una)</span></div></>}
        </div>
        {cloudflare && <div className="ai-meter" role="meter" aria-label="Quota gratuita usata oggi" aria-valuemin={0} aria-valuemax={FREE_NEURONS} aria-valuenow={free.used}>
          <span style={{ width: `${Math.min(100, (free.used / FREE_NEURONS) * 100)}%` }} />
        </div>}
        {used && <p className="muted hint" style={{ margin: 0 }}>Fornitore in uso: {used.replace(":", " · ")}</p>}
        {cloudflare && <p className="muted hint" style={{ margin: 0 }}>
          Stima dai token: Cloudflare azzera la quota gratuita all'1:00 di notte.
          {over > 0 ? ` Oggi oltre la quota: circa ${((over / 1000) * USD_PER_1000_NEURONS).toFixed(3)} $ se il piano fosse a pagamento.` : " Sul piano gratuito, oltre la quota le letture si fermano e l'app propone di scrivere a mano."}
        </p>}
      </section>

      {config && (
        <section className="gx-panel stack" aria-labelledby="ai-settings">
          <h2 id="ai-settings" className="gx-h">Impostazioni</h2>
          <div className="ios-group">
            <label className="ios-row">
              <span className="ios-label">IA accesa<small className="muted">Interruttore generale per tutti</small></span>
              <input type="checkbox" role="switch" className="ios-switch" checked={config.enabled} onChange={e => saveConfig({ enabled: e.target.checked })} />
            </label>
            <label className="ios-row">
              <span className="ios-label">Lettura delle foto<small className="muted">Pasti, etichette, screenshot, schede e diete</small></span>
              <input type="checkbox" role="switch" className="ios-switch" checked={config.photo_enabled} onChange={e => saveConfig({ photo_enabled: e.target.checked })} />
            </label>
            {LIMITS.map(([key, label, max]) => (
              <label key={key} className="ios-row">
                <span className="ios-label">{label}</span>
                <NumberField className="input num ai-limit" max={max} value={config[key]}
                  onChange={v => setConfig(c => ({ ...c, [key]: v ?? "" }))}
                  onBlur={e => { const v = Math.max(0, Math.min(max, Math.round(Number(e.target.value) || 0))); saveConfig({ [key]: v }); }} />
              </label>
            ))}
          </div>
        </section>
      )}

      <section className="gx-panel stack" aria-labelledby="ai-days">
        <h2 id="ai-days" className="gx-h">Ultimi 14 giorni</h2>
        {days.length === 0 ? <p className="muted">Nessuna lettura con l'IA negli ultimi 14 giorni.</p> : (
          <div className="table-scroll">
            <table className="conn-table ai-table">
              <thead>
                <tr><th scope="col">Giorno</th>{Object.values(KIND_LABEL).map(l => <th key={l} scope="col">{l}</th>)}<th scope="col">Non riuscite</th><th scope="col">Neuroni</th></tr>
              </thead>
              <tbody>
                {days.map(d => (
                  <tr key={d.day}>
                    <th scope="row">{dayText(d.day)}</th>
                    {Object.keys(KIND_LABEL).map(k => <td key={k} className="num">{d.kinds[k] || "—"}</td>)}
                    <td className="num">{d.failed || "—"}</td>
                    <td className="num">{d.neurons.toLocaleString("it-IT")}<small className="muted"> · {Math.round(d.freeShare * 100)}%</small></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="gx-panel stack" aria-labelledby="ai-people">
        <h2 id="ai-people" className="gx-h">Chi può usarla</h2>
        {access.length === 0 ? <p className="muted">Nessuno: aggiungi una persona qui sotto.</p> : (
          <div className="table-scroll">
            <table className="conn-table ai-table">
              <thead>
                <tr><th scope="col">Persona</th>{TOOLS.map(([k, l]) => <th key={k} scope="col">{l}</th>)}<th scope="col">Oggi</th><th scope="col"><span className="sr-only">Togli</span></th></tr>
              </thead>
              <tbody>
                {access.map(r => (
                  <tr key={r.user_id}>
                    <th scope="row">{r.name}</th>
                    {TOOLS.map(([k, l]) => (
                      <td key={k}><input type="checkbox" role="switch" className="ios-switch" checked={r[k]} aria-label={`${l} per ${r.name}`} onChange={() => toggle(r, k)} /></td>
                    ))}
                    <td className="num">{r.used_today}</td>
                    <td><button type="button" className="btn ghost sm" onClick={() => remove(r)}>Togli</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="search-row">
          <select className="input" value={adding} onChange={e => setAdding(e.target.value)} aria-label="Persona da aggiungere">
            <option value="">Aggiungi una persona…</option>
            {others.map(p => <option key={p.id} value={p.id}>{p.full_name || "Senza nome"}</option>)}
          </select>
          <button type="button" className="btn secondary" onClick={add} disabled={!adding}>Aggiungi</button>
        </div>
        <p className="muted hint" style={{ margin: 0 }}>Chi si registra entra già attivo. I riassunti della settimana partono solo se l'atleta ha dato il consenso nella sua app. Prima degli atleti veri serve anche l'informativa.</p>
      </section>
    </div>
  );
}
