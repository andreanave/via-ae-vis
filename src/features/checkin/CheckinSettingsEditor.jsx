import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, X } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useAuth } from "../auth/AuthProvider.jsx";
import { CHECKIN_FIELDS, CUSTOM_KINDS, DAY_KINDS, DEFAULT_CONFIG, FIELD_BY_KEY, GROUP_LABELS, MOMENT_LABELS, WEEKDAYS, customKey, normalizeConfig, registerCustom } from "../../lib/checkinFields.js";
import { useUnsavedGuard } from "../../lib/unsavedGuard.jsx";
import Sheet from "../../ui/Sheet.jsx";

const MOMENTS = ["morning", "evening", "weekly"];
const keysOf = (config, m) => (m === "weekly" ? config.weekly.map(w => w.key) : config[m]);
const fieldsFor = (config, m) => [...CHECKIN_FIELDS, ...config.custom.map(c => FIELD_BY_KEY[c.key]).filter(Boolean)].filter(f => f.moments.includes(m));

// Il coach sceglie cosa chiedere all'atleta al mattino, alla sera e a fine settimana (Nave 13/12, rifatto):
// per ogni momento l'elenco delle domande nell'ordine in cui l'atleta le vede, da spostare, rendere obbligatorie
// o togliere; domande nuove create da lui con il loro tipo; modelli da salvare, sovrascrivere ed eliminare.
export default function CheckinSettingsEditor({ athleteId, readOnly, onSaved }) {
  const { user } = useAuth();
  const [config, setConfig] = useState(null);
  const [exists, setExists] = useState(false);
  const [templates, setTemplates] = useState([]);
  const [templateName, setTemplateName] = useState("");
  const [state, setState] = useState("idle");
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(null); // momento in cui si aggiunge una domanda
  const [editingCustom, setEditingCustom] = useState(null); // { key?, label, kind, unit, moments }
  useUnsavedGuard(!readOnly && state === "dirty", "le domande del report");

  const loadTemplates = () =>
    supabase.from("checkin_templates").select("id, name, config").eq("professional_id", user.id).order("name")
      .then(({ data }) => setTemplates(data || []));

  useEffect(() => {
    supabase.from("checkin_settings").select("config").eq("athlete_id", athleteId).maybeSingle().then(({ data }) => {
      setExists(Boolean(data));
      setConfig(normalizeConfig(data?.config || DEFAULT_CONFIG));
    });
    loadTemplates();
  }, [athleteId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!config) return <p className="muted">Caricamento…</p>;

  const change = next => { setConfig(next); setState("dirty"); };
  const isRequired = (m, key) => (m === "weekly" ? Boolean(config.weekly.find(w => w.key === key)?.required) : config.requiredDaily[m].includes(key));
  const setRequired = (m, key, on) => change(m === "weekly"
    ? { ...config, weekly: config.weekly.map(w => (w.key === key ? { ...w, required: on } : w)) }
    : { ...config, requiredDaily: { ...config.requiredDaily, [m]: on ? [...config.requiredDaily[m], key] : config.requiredDaily[m].filter(k => k !== key) } });
  const remove = (m, key) => change(m === "weekly"
    ? { ...config, weekly: config.weekly.filter(w => w.key !== key) }
    : { ...config, [m]: config[m].filter(k => k !== key), requiredDaily: { ...config.requiredDaily, [m]: config.requiredDaily[m].filter(k => k !== key) } });
  const add = (m, key) => change(m === "weekly"
    ? { ...config, weekly: [...config.weekly, { key, required: false, locked: false }] }
    : { ...config, [m]: [...config[m], key] });
  const move = (m, key, d) => {
    const list = m === "weekly" ? [...config.weekly] : [...config[m]];
    const i = list.findIndex(x => (m === "weekly" ? x.key : x) === key), j = i + d;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    change({ ...config, [m]: list });
  };

  const saveCustom = c => {
    const key = c.key || customKey();
    const row = { key, label: c.label.trim(), kind: c.kind, unit: c.unit, moments: c.moments, days: c.days && c.days !== "all" ? c.days : undefined };
    const custom = c.key ? config.custom.map(x => (x.key === key ? row : x)) : [...config.custom, row];
    registerCustom(custom);
    // Nei momenti tolti la domanda sparisce; in quelli nuovi si aggiunge in fondo.
    let next = { ...config, custom };
    for (const m of MOMENTS) {
      const has = keysOf(next, m).includes(key);
      if (row.moments.includes(m) && !has) next = m === "weekly" ? { ...next, weekly: [...next.weekly, { key, required: false, locked: false }] } : { ...next, [m]: [...next[m], key] };
      if (!row.moments.includes(m) && has) next = m === "weekly" ? { ...next, weekly: next.weekly.filter(w => w.key !== key) } : { ...next, [m]: next[m].filter(k => k !== key) };
    }
    change(normalizeConfig(next));
    setEditingCustom(null);
  };
  const deleteCustom = key => {
    change(normalizeConfig({ ...config, custom: config.custom.filter(c => c.key !== key), morning: config.morning.filter(k => k !== key), evening: config.evening.filter(k => k !== key), weekly: config.weekly.filter(w => w.key !== key) }));
    setEditingCustom(null);
  };

  const save = async () => {
    setState("saving"); setError("");
    const row = { athlete_id: athleteId, config, updated_by: user.id, updated_at: new Date().toISOString() };
    const { error: err } = exists
      ? await supabase.from("checkin_settings").update(row).eq("athlete_id", athleteId)
      : await supabase.from("checkin_settings").insert(row);
    if (err) { setState("dirty"); setError("Non riesco a salvare. Riprova."); return; }
    setExists(true); setState("saved"); onSaved?.(config);
  };

  // Un modello con lo stesso nome si sovrascrive (Nave 13/12).
  const same = templates.find(t => t.name.toLowerCase() === templateName.trim().toLowerCase());
  const saveTemplate = async () => {
    if (!templateName.trim()) return;
    const { error: err } = same
      ? await supabase.from("checkin_templates").update({ config }).eq("id", same.id)
      : await supabase.from("checkin_templates").insert({ professional_id: user.id, name: templateName.trim(), config });
    if (err) { setError("Non riesco a salvare il modello."); return; }
    setTemplateName(""); loadTemplates();
  };
  const deleteTemplate = async t => {
    const { error: err } = await supabase.from("checkin_templates").delete().eq("id", t.id);
    if (err) { setError("Non riesco a eliminare il modello."); return; }
    loadTemplates();
  };
  const applyTemplate = t => change(normalizeConfig(t.config));

  const requiredCount = MOMENTS.reduce((n, m) => n + keysOf(config, m).filter(k => isRequired(m, k)).length, 0);

  return (
    <div className="settings checkin-builder">
      {error && <div className="notice error" role="alert">{error}</div>}
      {!exists && <div className="notice">Check-in non ancora attivo per questo atleta. Ti propongo una configurazione di partenza: modificala e salva.</div>}

      {templates.length > 0 && (
        <section className="cb-section">
          <h3 className="cb-title">I tuoi modelli</h3>
          <ul className="cb-templates">
            {templates.map(t => (
              <li key={t.id}>
                <span className="cb-tpl-name">{t.name}</span>
                {!readOnly && <button type="button" className="btn ghost sm" onClick={() => applyTemplate(t)}>Usa</button>}
                {!readOnly && <button type="button" className="icon-btn" aria-label={`Elimina il modello ${t.name}`} onClick={() => deleteTemplate(t)}><Trash2 size={16} strokeWidth={1.75} /></button>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {MOMENTS.map(m => {
        const keys = keysOf(config, m);
        return (
          <section key={m} className="cb-section">
            <div className="cb-head">
              <h3 className="cb-title">{MOMENT_LABELS[m]}<span className="muted"> · {keys.length} {keys.length === 1 ? "domanda" : "domande"}</span></h3>
              {!readOnly && <button type="button" className="btn ghost sm" onClick={() => setAdding(m)}><Plus size={16} strokeWidth={1.75} aria-hidden="true" />Aggiungi</button>}
            </div>
            {m === "weekly" && (
              <label className="cb-weekday">Giorno del resoconto
                <select className="input" disabled={readOnly} value={config.weekday} onChange={e => change({ ...config, weekday: Number(e.target.value) })}>
                  {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                </select>
              </label>
            )}
            {keys.length === 0 && <p className="muted hint" style={{ margin: 0 }}>Nessuna domanda: l'atleta non vede questo momento.</p>}
            <ol className="cb-list">
              {keys.map((key, i) => {
                const f = FIELD_BY_KEY[key];
                if (!f) return null;
                return (
                  <li key={key} className="cb-row">
                    <span className="cb-label">{f.label}<small>{f.custom ? `Tua · ${CUSTOM_KINDS[f.kind]?.label}` : GROUP_LABELS[f.group]}{m !== "weekly" && f.days && f.days !== "all" ? ` · ${DAY_KINDS[f.days].toLowerCase()}` : ""}</small></span>
                    {!readOnly && (
                      <span className="cb-tools">
                        <label className="cb-req" title="L'atleta non può confermare senza rispondere">
                          <input type="checkbox" role="switch" className="ios-switch sm" checked={isRequired(m, key)} onChange={e => setRequired(m, key, e.target.checked)} />
                          <span>Obbligatoria</span>
                        </label>
                        <button type="button" className="icon-btn" aria-label={`Sposta su ${f.label}`} disabled={i === 0} onClick={() => move(m, key, -1)}><ArrowUp size={16} strokeWidth={1.75} /></button>
                        <button type="button" className="icon-btn" aria-label={`Sposta giù ${f.label}`} disabled={i === keys.length - 1} onClick={() => move(m, key, 1)}><ArrowDown size={16} strokeWidth={1.75} /></button>
                        <button type="button" className="icon-btn" aria-label={`Togli ${f.label}`} onClick={() => remove(m, key)}><X size={16} strokeWidth={1.75} /></button>
                      </span>
                    )}
                    {readOnly && isRequired(m, key) && <span className="badge">Obbligatoria</span>}
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}

      <section className="cb-section">
        <div className="cb-head">
          <h3 className="cb-title">Le tue domande<span className="muted"> · per questo atleta</span></h3>
          {!readOnly && <button type="button" className="btn ghost sm" onClick={() => setEditingCustom({ label: "", kind: "text", unit: "", moments: ["evening", "weekly"] })}><Plus size={16} strokeWidth={1.75} aria-hidden="true" />Nuova domanda</button>}
        </div>
        {config.custom.length === 0 && <p className="muted hint" style={{ margin: 0 }}>Crea una domanda con il tipo di risposta che ti serve: note libere, numero, ore e minuti, giorni, da 1 a 10, sì o no.</p>}
        <ul className="cb-list">
          {config.custom.map(c => (
            <li key={c.key} className="cb-row">
              <span className="cb-label">{c.label}<small>{CUSTOM_KINDS[c.kind].label}{c.unit ? ` (${c.unit})` : ""} · {c.moments.map(m => MOMENT_LABELS[m]).join(", ") || "nessun momento"}{c.days ? ` · ${DAY_KINDS[c.days].toLowerCase()}` : ""}</small></span>
              {!readOnly && <button type="button" className="icon-btn" aria-label={`Modifica ${c.label}`} onClick={() => setEditingCustom({ ...c, unit: c.unit || "" })}><Pencil size={16} strokeWidth={1.75} /></button>}
            </li>
          ))}
        </ul>
      </section>

      <p className="muted hint">
        L'atleta ha sempre un campo note libero alla fine del settimanale. Le domande del mattino e della sera vengono proposte come media nel settimanale; le note del giorno le ritrova giorno per giorno.
      </p>

      {!readOnly && (
        <div className="actions settings-bar">
          <button className="btn" type="button" onClick={save} disabled={state === "saving" || (exists && state !== "dirty")}>
            {state === "saving" ? "Salvataggio…" : exists ? "Salva le modifiche" : "Attiva il check-in"}
          </button>
          {state === "saved" && <span className="muted" role="status">Salvato</span>}
          <span style={{ flex: 1 }} />
          <input className="input" placeholder="Nome del modello (solo per te)" aria-label="Nome del modello" list="cb-tpl-names"
            value={templateName} onChange={e => setTemplateName(e.target.value)} />
          <datalist id="cb-tpl-names">{templates.map(t => <option key={t.id} value={t.name} />)}</datalist>
          <button className="btn secondary" type="button" disabled={!templateName.trim()} onClick={saveTemplate}>{same ? "Sovrascrivi il modello" : "Salva come modello"}</button>
        </div>
      )}
      <span className="muted hint">
        Domande: {config.morning.length} al mattino, {config.evening.length} alla sera, {config.weekly.length} nel settimanale{requiredCount ? `, ${requiredCount} obbligatorie` : ""}.
      </span>

      <Sheet open={Boolean(adding)} onClose={() => setAdding(null)} title={adding ? `Aggiungi al ${MOMENT_LABELS[adding].toLowerCase()}` : ""}>
        {adding && (() => {
          const free = fieldsFor(config, adding).filter(f => !keysOf(config, adding).includes(f.key));
          const groups = [...new Set(free.map(f => f.group))];
          return (
            <div className="ios-form">
              {free.length === 0 && <p className="muted">Ci sono già tutte. Puoi creare una domanda nuova.</p>}
              {groups.map(g => (
                <div key={g}>
                  <h4 className="ios-header">{GROUP_LABELS[g]}</h4>
                  <ul className="ios-group">
                    {free.filter(f => f.group === g).map(f => (
                      <li key={f.key}><button type="button" className="ios-row" onClick={() => add(adding, f.key)}>
                        <span className="ios-label">{f.label}{f.hint && <small>{f.hint}</small>}</span><Plus size={18} strokeWidth={1.75} aria-hidden="true" />
                      </button></li>
                    ))}
                  </ul>
                </div>
              ))}
              <button type="button" className="btn ghost" onClick={() => { const m = adding; setAdding(null); setEditingCustom({ label: "", kind: "text", unit: "", moments: [m] }); }}>
                <Plus size={16} strokeWidth={1.75} aria-hidden="true" />Crea una domanda nuova
              </button>
            </div>
          );
        })()}
      </Sheet>

      <Sheet open={Boolean(editingCustom)} onClose={() => setEditingCustom(null)} title={editingCustom?.key ? "Modifica la domanda" : "Nuova domanda"}>
        {editingCustom && (
          <form className="ios-form" onSubmit={e => { e.preventDefault(); if (editingCustom.label.trim()) saveCustom(editingCustom); }}>
            <div className="field">
              <label htmlFor="cq-label">Domanda</label>
              <input id="cq-label" className="input" maxLength={80} placeholder="Es. Minuti di cardio" value={editingCustom.label}
                onChange={e => setEditingCustom({ ...editingCustom, label: e.target.value })} />
            </div>
            <div className="field">
              <span className="label">Tipo di risposta</span>
              <div className="chips" role="radiogroup" aria-label="Tipo di risposta">
                {Object.entries(CUSTOM_KINDS).map(([k, x]) => (
                  <button key={k} type="button" role="radio" className="chip" aria-checked={editingCustom.kind === k} aria-pressed={editingCustom.kind === k}
                    onClick={() => setEditingCustom({ ...editingCustom, kind: k })}>{x.label}</button>
                ))}
              </div>
            </div>
            {editingCustom.kind === "number" && (
              <div className="field">
                <label htmlFor="cq-unit">Unità (facoltativa)</label>
                <input id="cq-unit" className="input" maxLength={16} placeholder="Es. min, km, litri" value={editingCustom.unit}
                  onChange={e => setEditingCustom({ ...editingCustom, unit: e.target.value })} />
              </div>
            )}
            <div className="field">
              <span className="label">Quando chiederla</span>
              <div className="chips" role="group" aria-label="Quando chiederla">
                {MOMENTS.map(m => (
                  <button key={m} type="button" className="chip" aria-pressed={editingCustom.moments.includes(m)}
                    onClick={() => setEditingCustom({ ...editingCustom, moments: editingCustom.moments.includes(m) ? editingCustom.moments.filter(x => x !== m) : [...editingCustom.moments, m] })}>
                    {MOMENT_LABELS[m]}
                  </button>
                ))}
              </div>
            </div>
            {/* Nave 20/12: una domanda sull'allenamento non va chiesta nei giorni di riposo (vale per mattino e sera;
                nel settimanale arriva comunque). */}
            <div className="field">
              <span className="label">In quali giorni</span>
              <div className="chips" role="radiogroup" aria-label="In quali giorni">
                {Object.entries(DAY_KINDS).map(([k, label]) => (
                  <button key={k} type="button" role="radio" className="chip" aria-checked={(editingCustom.days || "all") === k} aria-pressed={(editingCustom.days || "all") === k}
                    onClick={() => setEditingCustom({ ...editingCustom, days: k })}>{label}</button>
                ))}
              </div>
              <span className="muted hint">Giorni di allenamento: quelli con la seduta prevista o fatta. Riposo e sedute saltate contano come riposo.</span>
            </div>
            <button type="submit" className="btn block" disabled={!editingCustom.label.trim() || editingCustom.moments.length === 0}>
              {editingCustom.key ? "Aggiorna la domanda" : "Aggiungi la domanda"}
            </button>
            {editingCustom.key && <button type="button" className="btn ghost block danger-text" onClick={() => deleteCustom(editingCustom.key)}>Elimina la domanda</button>}
            <p className="muted hint" style={{ margin: 0 }}>Ricordati di salvare le modifiche del check-in dopo.</p>
          </form>
        )}
      </Sheet>
    </div>
  );
}
