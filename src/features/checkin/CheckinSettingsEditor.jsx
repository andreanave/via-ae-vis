import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, BookmarkPlus, ChevronRight, History, Layers, Plus, RotateCcw, Share2, Trash2, X } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useAuth } from "../auth/AuthProvider.jsx";
import { CHECKIN_FIELDS, CUSTOM_KINDS, DAY_KINDS, DEFAULT_CONFIG, FIELD_BY_KEY, GROUP_LABELS, MOMENT_LABELS, MOMENT_TO, SHORT_DEFAULT, WEEKDAYS, normalizeConfig, shortConfig } from "../../lib/checkinFields.js";
import { addFromLibrary, applyConfig, archiveQuestion, isAutomatic, isRequired, keysOf, moveIn, placeIn, questionLibrary, resetOverride, restoreQuestion, saveOverride, saveQuestion, setRequired } from "../../lib/checkinEdit.js";
import { formatDay } from "../../lib/format.js";
import { useUnsavedGuard } from "../../lib/unsavedGuard.jsx";
import { loadMyStudio } from "../practice/practiceApi.js";
import Sheet from "../../ui/Sheet.jsx";
import { loadNutritionOnly } from "./checkinApi.js";
import { BaseFieldForm, QuestionForm } from "./QuestionForms.jsx";
import CheckinVersions from "./CheckinVersions.jsx";
import { isSolo } from "../../lib/soloState.js";

const MOMENTS = ["morning", "evening", "weekly"];

// Il coach sceglie cosa chiedere all'atleta al mattino, alla sera e a fine settimana (Nave 13/12, rifatto il 24/12):
// tocca una voce per cambiarne nome, risposta e giorni, crea domande del tipo che gli serve, riprende quelle scritte per
// altri atleti. Le risposte già date non si perdono: una domanda tolta si archivia (regole in lib/checkinEdit.js e nel database).
export default function CheckinSettingsEditor({ athleteId, readOnly, onSaved }) {
  const { user } = useAuth();
  const [config, setConfig] = useState(null);
  const [saved, setSaved] = useState(null); // ultima configurazione salvata nel database, null = mai attivata
  const [state, setState] = useState("idle");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [adding, setAdding] = useState(null); // momento in cui si aggiunge una voce
  const [editing, setEditing] = useState(null); // { key?, moment? }: voce aperta; senza key = domanda nuova
  const [nutritionOnly, setNutritionOnly] = useState(false);
  const [panel, setPanel] = useState(null); // "templates" | "history"
  const [others, setOthers] = useState([]); // configurazioni degli altri atleti seguiti
  const [templates, setTemplates] = useState([]);
  useUnsavedGuard(!readOnly && state === "dirty", "le domande del report");

  const loadTemplates = () =>
    supabase.from("checkin_templates").select("id, name, config, professional_id, studio_id").order("name")
      .then(({ data }) => setTemplates(data || []));

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("checkin_settings").select("config").eq("athlete_id", athleteId).maybeSingle(),
      loadNutritionOnly(athleteId),
    ]).then(([{ data, error: err }, only]) => {
      if (!active) return;
      if (err) { setError("Non riesco a leggere le domande. Chiudi e riprova."); return; }
      // Solo alimentazione: si parte dal check-in breve che l'atleta vede davvero; quello che il coach salva vale com'è.
      const base = normalizeConfig(data?.config || (only ? SHORT_DEFAULT : DEFAULT_CONFIG));
      const next = only ? normalizeConfig(shortConfig(base)) : base;
      setNutritionOnly(only);
      setSaved(data ? next : null);
      setConfig(next);
    });
    loadTemplates();
    supabase.from("checkin_settings").select("config").neq("athlete_id", athleteId).then(({ data }) => active && setOthers((data || []).map(r => r.config)));
    return () => { active = false; };
  }, [athleteId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Chiudendo senza salvare, i nomi delle voci in memoria tornano quelli salvati.
  const savedRef = useRef(null);
  savedRef.current = saved;
  useEffect(() => () => { if (savedRef.current) normalizeConfig(savedRef.current); }, []);

  const library = useMemo(() => (config ? questionLibrary([...others, ...templates.map(t => t.config)], config) : []), [others, templates, config]);

  if (!config) return error ? <div className="notice error" role="alert">{error}</div> : <p className="muted">Caricamento…</p>;

  const savedKeys = (saved?.custom || []).map(c => c.key);
  const change = (next, text = "") => { setConfig(next); setState("dirty"); setNote(text); setError(""); };
  const archive = key => {
    const was = FIELD_BY_KEY[key]?.label;
    change(archiveQuestion(config, key, { saved: savedKeys.includes(key) }), savedKeys.includes(key) ? `«${was}» non si chiede più. Le risposte già date restano nel report.` : "");
  };
  const remove = (m, key) => {
    const own = config.custom.some(c => c.key === key);
    if (own && MOMENTS.every(x => x === m || !keysOf(config, x).includes(key))) { archive(key); return; }
    change(placeIn(config, m, key, false));
  };
  const submitQuestion = (draft, required, m) => {
    const res = saveQuestion(config, draft, { savedKeys });
    let next = res.config;
    if (m && keysOf(next, m).includes(res.key)) next = setRequired(next, m, res.key, required);
    setEditing(null);
    change(next, res.forked ? `La risposta è di un altro tipo: «${draft.label.trim()}» riparte da qui, quella di prima resta con le sue risposte in «Non più chieste».` : "");
  };
  const submitBase = (key, patch, required, m) => {
    let next = saveOverride(config, key, patch);
    if (m) next = setRequired(next, m, key, required);
    setEditing(null); change(next);
  };
  const apply = (incoming, text) => { change(applyConfig(config, incoming, { savedKeys, keepWeekday: Boolean(saved) }), text); setPanel(null); };

  const save = async () => {
    setState("saving"); setError("");
    const row = { athlete_id: athleteId, config: nutritionOnly ? { ...config, chosen: true } : config, updated_by: user.id, updated_at: new Date().toISOString() };
    const { error: err } = saved
      ? await supabase.from("checkin_settings").update(row).eq("athlete_id", athleteId)
      : await supabase.from("checkin_settings").insert(row);
    if (err) { setState("dirty"); setError("Non riesco a salvare. Riprova."); return; }
    setSaved(config); setState("saved"); setNote(""); onSaved?.(config);
  };

  const custom = key => config.custom.find(c => c.key === key);
  const archived = config.custom.filter(c => c.archived);
  const describe = (m, key) => {
    const f = FIELD_BY_KEY[key], own = custom(key);
    return [own ? CUSTOM_KINDS[own.kind].label : GROUP_LABELS[f.group], own?.unit, m !== "weekly" && f.days && f.days !== "all" && DAY_KINDS[f.days].toLowerCase(), f.changed && (isSolo() ? "adattata" : "adattata a questo atleta")].filter(Boolean).join(" · ");
  };
  const total = MOMENTS.reduce((n, m) => n + keysOf(config, m).length, 0);
  const open = editing?.key ? FIELD_BY_KEY[editing.key] : null;

  return (
    <div className="settings checkin-builder">
      {error && <div className="notice error" role="alert">{error}</div>}
      {!saved && <div className="notice">{isSolo() ? "Non hai ancora scelto cosa segnare." : "Check-in non ancora attivo per questo atleta."} Ti propongo una configurazione di partenza: modificala e salva.</div>}
      {nutritionOnly && !isSolo() && <div className="notice">Segui solo l'alimentazione: il check-in parte breve. Le altre voci classiche l'atleta le aggiunge a mano quando vuole; se le vuoi chiedere tu, aggiungile qui.</div>}
      <p className="muted hint" style={{ margin: 0 }}>Tocca una voce per cambiarne nome, risposta o giorni. Le risposte già date{isSolo() ? "" : " dall'atleta"} restano sempre, anche delle voci che togli.</p>

      <div className="cb-bar">
        {!readOnly && <button type="button" className="btn secondary sm" onClick={() => setEditing({})}><Plus size={16} strokeWidth={1.75} aria-hidden="true" />Nuova domanda</button>}
        <button type="button" className="btn ghost sm" onClick={() => setPanel("templates")}><Layers size={16} strokeWidth={1.75} aria-hidden="true" />Modelli</button>
        {saved && <button type="button" className="btn ghost sm" onClick={() => setPanel("history")}><History size={16} strokeWidth={1.75} aria-hidden="true" />Storico modifiche</button>}
      </div>
      {note && <div className="notice" role="status">{note}</div>}

      {MOMENTS.map(m => {
        const keys = keysOf(config, m).filter(k => FIELD_BY_KEY[k]);
        return (
          <section key={m} className="cb-section">
            <div className="cb-head">
              <h3 className="cb-title">{MOMENT_LABELS[m]}<span className="muted"> · {keys.length} {keys.length === 1 ? "voce" : "voci"}</span></h3>
              {!readOnly && <button type="button" className="btn ghost sm" aria-label={`Aggiungi ${MOMENT_TO[m]}`} onClick={() => setAdding(m)}><Plus size={16} strokeWidth={1.75} aria-hidden="true" />Aggiungi</button>}
            </div>
            {m === "weekly" && (
              <>
                <label className="cb-weekday">Giorno del resoconto
                  <select className="input" disabled={readOnly} value={config.weekday} onChange={e => change({ ...config, weekday: Number(e.target.value) })}>
                    {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                  </select>
                </label>
                {saved && saved.weekday !== config.weekday && <p className="muted hint" style={{ margin: 0 }}>Le settimane del report si contano fino al nuovo giorno, anche quelle passate. I resoconti già inviati restano leggibili nella settimana in cui cadono.</p>}
              </>
            )}
            {keys.length === 0 && <p className="muted hint" style={{ margin: 0 }}>{isSolo() ? "Nessuna voce: questo momento non compare." : "Nessuna voce: l'atleta non vede questo momento."}</p>}
            <ol className="cb-list">
              {keys.map((key, i) => {
                const f = FIELD_BY_KEY[key], auto = isAutomatic(config, m, key), req = isRequired(config, m, key);
                return (
                  <li key={key} className="cb-row">
                    <button type="button" className="cb-open" disabled={readOnly} onClick={() => setEditing({ key, moment: m })} aria-label={`Modifica ${f.label}`}>
                      <span className="cb-label"><span>{f.label}{req && <span className="cb-star" title="Obbligatoria"> *</span>}</span><small>{describe(m, key)}</small></span>
                      {!readOnly && <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />}
                    </button>
                    {!readOnly && (
                      <span className="cb-tools">
                        <label className="cb-req" title="L'atleta non può confermare senza rispondere">
                          <input type="checkbox" role="switch" className="ios-switch sm" checked={req} aria-label={`${f.label}: obbligatoria`} onChange={e => change(setRequired(config, m, key, e.target.checked))} />
                          <span>Obbligatoria</span>
                        </label>
                        <button type="button" className="icon-btn" aria-label={`Sposta su ${f.label}`} disabled={i === 0} onClick={() => change(moveIn(config, m, key, -1))}><ArrowUp size={16} strokeWidth={1.75} /></button>
                        <button type="button" className="icon-btn" aria-label={`Sposta giù ${f.label}`} disabled={i === keys.length - 1} onClick={() => change(moveIn(config, m, key, 1))}><ArrowDown size={16} strokeWidth={1.75} /></button>
                        <button type="button" className="icon-btn cb-remove" aria-label={auto ? `${f.label} arriva da sola, non si toglie` : `Togli ${f.label}`} title={auto ? "Arriva da sola: riporta quello che l'atleta scrive nei giorni" : undefined} disabled={auto} onClick={() => remove(m, key)}><X size={16} strokeWidth={1.75} /></button>
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}

      {archived.length > 0 && (
        <section className="cb-section cb-old">
          <h3 className="cb-title">Non più chieste<span className="muted"> · le risposte restano</span></h3>
          <ul className="cb-list">
            {archived.map(c => (
              <li key={c.key} className="cb-row">
                <span className="cb-label">{c.label}<small>{CUSTOM_KINDS[c.kind].label}{c.unit ? ` · ${c.unit}` : ""} · fino al {formatDay(c.archived)}</small></span>
                {!readOnly && <button type="button" className="btn ghost sm" onClick={() => change(restoreQuestion(config, c.key))}><RotateCcw size={15} strokeWidth={1.75} aria-hidden="true" />Rimetti</button>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="muted hint" style={{ margin: 0 }}>
        Il settimanale riporta da solo medie, conteggi e note dei giorni; in fondo c'è sempre un campo {isSolo() ? "per le note" : "per scriverti"}. * = obbligatoria.
      </p>

      {!readOnly && (
        <div className="cb-save">
          <button className="btn" type="button" onClick={save} disabled={state === "saving" || (saved && state !== "dirty") || !total}>
            {state === "saving" ? "Salvataggio…" : !saved ? "Attiva il check-in" : state === "saved" ? "Salvato" : "Salva le modifiche"}
          </button>
          <span className="sr-only" role="status">{state === "saved" ? "Salvato" : ""}</span>
        </div>
      )}

      <Sheet open={Boolean(adding)} onClose={() => setAdding(null)} title={adding ? `Aggiungi ${MOMENT_TO[adding]}` : ""}>
        {adding && <AddField config={config} moment={adding} library={library}
          onAdd={key => change(placeIn(config, adding, key, true))}
          onRestore={key => change(placeIn(restoreQuestion(config, key), adding, key, true))}
          onLibrary={q => change(addFromLibrary(config, q, adding))}
          onNew={() => { setEditing({ moment: adding }); setAdding(null); }} />}
      </Sheet>

      <Sheet open={Boolean(editing)} onClose={() => setEditing(null)} title={!editing?.key ? "Nuova domanda" : open?.label || "Modifica la voce"}>
        {editing && (editing.key && !custom(editing.key)
          ? <BaseFieldForm key={editing.key} fieldKey={editing.key} moment={editing.moment} required={isRequired(config, editing.moment, editing.key)} changed={Boolean(config.fields?.[editing.key])}
            onSubmit={(patch, req) => submitBase(editing.key, patch, req, editing.moment)}
            onReset={() => { change(resetOverride(config, editing.key)); setEditing(null); }}
            onRemove={isAutomatic(config, editing.moment, editing.key) ? null : () => { remove(editing.moment, editing.key); setEditing(null); }} />
          : <QuestionForm key={editing.key || "new"} question={editing.key ? custom(editing.key) : null} moment={editing.moment} saved={savedKeys.includes(editing.key)}
            required={editing.key && editing.moment ? isRequired(config, editing.moment, editing.key) : false}
            onSubmit={(draft, req) => submitQuestion(draft, req, editing.moment)}
            onArchive={() => { archive(editing.key); setEditing(null); }} />)}
      </Sheet>

      <Sheet open={panel === "templates"} onClose={() => setPanel(null)} title="Modelli di domande">
        {panel === "templates" && <Templates templates={templates} userId={user.id} config={config} readOnly={readOnly} onReload={loadTemplates}
          onUse={t => apply(t.config, `Modello «${t.name}» applicato. Controlla e salva.`)} />}
      </Sheet>
      <Sheet open={panel === "history"} onClose={() => setPanel(null)} title="Storico modifiche" wide>
        {panel === "history" && <CheckinVersions athleteId={athleteId} readOnly={readOnly}
          onRestore={v => apply(v.config, `Domande del ${formatDay(v.saved_at.slice(0, 10))} rimesse. Controlla e salva.`)} />}
      </Sheet>
    </div>
  );
}

function AddRow({ label, hint, onClick }) {
  return (
    <li><button type="button" className="ios-row" onClick={onClick}>
      <span className="ios-label">{label}{hint && <small>{hint}</small>}</span><Plus size={18} strokeWidth={1.75} aria-hidden="true" />
    </button></li>
  );
}

function AddField({ config, moment, library, onAdd, onRestore, onLibrary, onNew }) {
  const here = keysOf(config, moment);
  const kind = c => [CUSTOM_KINDS[c.kind].label, c.unit].filter(Boolean).join(" · ");
  const mine = config.custom.filter(c => !c.archived && !here.includes(c.key));
  const old = config.custom.filter(c => c.archived);
  const free = CHECKIN_FIELDS.map(f => FIELD_BY_KEY[f.key]).filter(f => f.moments.includes(moment) && !here.includes(f.key) && f.key !== "bowel_frequency");
  const groups = [...new Set(free.map(f => f.group))];
  return (
    <div className="ios-form">
      <button type="button" className="btn block" onClick={onNew}><Plus size={16} strokeWidth={1.75} aria-hidden="true" />Crea una domanda nuova</button>
      {mine.length > 0 && <div><h4 className="ios-header">Già chieste in altri momenti</h4><ul className="ios-group">{mine.map(c => <AddRow key={c.key} label={c.label} hint={kind(c)} onClick={() => onAdd(c.key)} />)}</ul></div>}
      {old.length > 0 && <div><h4 className="ios-header">Non più chieste a questo atleta</h4><ul className="ios-group">{old.map(c => <AddRow key={c.key} label={c.label} hint={`${kind(c)} · riprende le risposte di prima`} onClick={() => onRestore(c.key)} />)}</ul></div>}
      {library.length > 0 && <div><h4 className="ios-header">Usate con altri atleti o nei modelli</h4><ul className="ios-group">{library.map(c => <AddRow key={c.key} label={c.label} hint={kind(c)} onClick={() => onLibrary(c)} />)}</ul></div>}
      {groups.map(g => (
        <div key={g}>
          <h4 className="ios-header">{GROUP_LABELS[g]}</h4>
          <ul className="ios-group">{free.filter(f => f.group === g).map(f => <AddRow key={f.key} label={f.label} hint={f.hint} onClick={() => onAdd(f.key)} />)}</ul>
        </div>
      ))}
    </div>
  );
}

// Modelli del coach e, se li condivide, dei colleghi dello stesso studio. Uno con lo stesso nome si sovrascrive (Nave 13/12).
function Templates({ templates, userId, config, readOnly, onReload, onUse }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(null);
  const [studio, setStudio] = useState(null);
  useEffect(() => { loadMyStudio(userId).then(setStudio, () => {}); }, [userId]);
  const own = templates.filter(t => t.professional_id === userId);
  const shared = templates.filter(t => t.professional_id !== userId);
  const same = own.find(t => t.name.toLowerCase() === name.trim().toLowerCase());
  const run = async (query, message) => {
    setError("");
    const { error: err } = await query;
    if (err) { setError(message); return false; }
    onReload(); return true;
  };
  // Nel modello vanno solo le domande in uso: quelle archiviate sono la storia di questo atleta.
  const clean = () => ({ ...config, custom: config.custom.filter(c => !c.archived) });
  const save = async e => {
    e.preventDefault();
    if (!name.trim()) return;
    const ok = await run(same
      ? supabase.from("checkin_templates").update({ config: clean() }).eq("id", same.id)
      : supabase.from("checkin_templates").insert({ professional_id: userId, name: name.trim(), config: clean() }), "Non riesco a salvare il modello.");
    if (ok) setName("");
  };
  return (
    <div className="cq-form">
      {error && <div className="notice error" role="alert">{error}</div>}
      <p className="muted hint" style={{ margin: 0 }}>Usare un modello cambia le domande di questo atleta. Il giorno del resoconto e le risposte già date restano.</p>
      {own.length > 0 && (
        <section className="cb-section">
          <h3 className="cb-title">I tuoi</h3>
          <ul className="cb-list">
            {own.map(t => (
              <li key={t.id} className="cb-row">
                <span className="cb-label">{t.name}{t.studio_id && <small>Condiviso con lo studio</small>}</span>
                {!readOnly && (asking === t.id ? (
                  <>
                    <button type="button" className="btn ghost sm danger-text" onClick={() => { setAsking(null); run(supabase.from("checkin_templates").delete().eq("id", t.id), "Non riesco a eliminare il modello."); }}>Elimina</button>
                    <button type="button" className="btn ghost sm" onClick={() => setAsking(null)}>Annulla</button>
                  </>
                ) : (
                  <span className="cb-tools">
                    <button type="button" className="btn ghost sm" onClick={() => onUse(t)}>Usa</button>
                    {studio && <button type="button" className="icon-btn" aria-pressed={Boolean(t.studio_id)} aria-label={t.studio_id ? `Non condividere più ${t.name}` : `Condividi ${t.name} con lo studio`} title={t.studio_id ? "Non condividere più" : "Condividi con lo studio"}
                      onClick={() => run(supabase.from("checkin_templates").update({ studio_id: t.studio_id ? null : studio.id }).eq("id", t.id), "Non riesco a condividere il modello.")}><Share2 size={16} strokeWidth={1.75} /></button>}
                    <button type="button" className="icon-btn" aria-label={`Elimina il modello ${t.name}`} onClick={() => setAsking(t.id)}><Trash2 size={16} strokeWidth={1.75} /></button>
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </section>
      )}
      {shared.length > 0 && (
        <section className="cb-section">
          <h3 className="cb-title">Dello studio</h3>
          <ul className="cb-list">
            {shared.map(t => (
              <li key={t.id} className="cb-row"><span className="cb-label">{t.name}<small>Condiviso da un collega</small></span>
                {!readOnly && <button type="button" className="btn ghost sm" onClick={() => onUse(t)}>Usa</button>}</li>
            ))}
          </ul>
        </section>
      )}
      {!own.length && !shared.length && <p className="muted" style={{ margin: 0 }}>Nessun modello ancora. Salva le domande di questo atleta per riusarle con gli altri.</p>}
      {!readOnly && (
        <form className="field" onSubmit={save}>
          <label htmlFor="cb-tpl">Salva queste domande come modello</label>
          <input id="cb-tpl" className="input" maxLength={60} placeholder="Es. Definizione, atleta nuovo" value={name} onChange={e => setName(e.target.value)} />
          <button className="btn secondary" type="submit" disabled={!name.trim()}><BookmarkPlus size={16} strokeWidth={1.75} aria-hidden="true" />{same ? "Sovrascrivi il modello" : "Salva come modello"}</button>
        </form>
      )}
    </div>
  );
}
