import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Archive, Copy, FileText, FileUp, MessageSquareText, Plus, Sparkles, Trash2 } from "lucide-react";
import ChangeNoteSheet from "../coach/ChangeNoteSheet.jsx";
import { useCoachPrefs } from "../../lib/coachPrefs.js";
import { formatDay } from "../../lib/format.js";
import { useDesk } from "../../ui/desk/useDesk.js";
import DietNotes from "./DietNotes.jsx";
import FruitRequests from "./FruitRequests.jsx";
import MealDiary from "./MealDiary.jsx";
import PlanSuggestions from "./PlanSuggestions.jsx";
import PlanView from "./PlanView.jsx";
import { countCoachAlternatives } from "../../lib/planEdit.js";
import { SOON_AI } from "../../ui/SoonAi.jsx";
import Menu from "../../ui/Menu.jsx";
import { activatePlanKeepingAge, deleteDraft, duplicatePlan, listPlans, pdfUrl, quickVersion, readFiberPdf, savePlanContent, saveDraft } from "./nutritionApi.js";
import SupplementsEditor from "./SupplementsEditor.jsx";
import { setSupplements } from "../../lib/planEdit.js";
import { loadRecipes } from "../kitchen/recipeApi.js";
import { todayIso } from "../../lib/format.js";

const STATUS = { draft: "Bozza", active: "Attivo", archived: "Archiviato" };

// Piano alimentare nella scheda atleta: import del PDF Fiber, revisione, attivazione e storico delle versioni.
export default function NutritionPanel({ athleteId, actorId, readOnly }) {
  const [params, setParams] = useSearchParams(); // ?giorno=AAAA-MM-GG: un avviso apre i pasti di quel giorno
  const [plans, setPlans] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(null); // { plan, file, title, validFrom }
  const [openId, setOpenId] = useState(null);
  const [diet, setDiet] = useState(null);
  // Nota per l'atleta sul cambio di dieta (Nave 11/12): si apre dopo l'attivazione, o dal piano attivo.
  const [noteFor, setNoteFor] = useState(null);
  // Nota sul cambio di dieta solo se il coach usa i cambi di dieta (Nave 13/12).
  const [prefs] = useCoachPrefs(actorId);
  const fileRef = useRef(null);
  const [showArchive, setShowArchive] = useState(false);
  const [confirmDel, setConfirmDel] = useState(null);
  // Modifiche rapide al piano attivo (Nave 19/12): si accumulano qui e si attivano da oggi con un tocco.
  const [pending, setPending] = useState(null); // { planId, content }
  const [recipes, setRecipes] = useState([]);
  useEffect(() => {
    if (readOnly) return;
    loadRecipes().then(list => setRecipes(list.filter(r => r.row?.professional_id === actorId || r.row?.author_id === actorId))).catch(() => {});
  }, [actorId, readOnly]);

  const reload = () => listPlans(athleteId).then(setPlans).catch(() => setError("Non riesco a caricare i piani."));
  useEffect(() => { reload(); }, [athleteId]); // eslint-disable-line react-hooks/exhaustive-deps

  const onFile = async e => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(""); setBusy(true);
    try {
      const { plan } = await readFiberPdf(file);
      if (!plan.dayTypes.length) setError("Non ho trovato pasti in questo PDF. È il PDF esportato da Fiber?");
      else setDraft({ plan, file, title: "Piano alimentare", validFrom: plan.startDate || "" });
    } catch (err) {
      setError(err.message || "Non riesco a leggere il PDF.");
    } finally { setBusy(false); }
  };

  const run = async fn => {
    setError(""); setBusy(true);
    try { await fn(); await reload(); return true; } catch (err) { setError(err.message || "Operazione non riuscita."); return false; }
    finally { setBusy(false); }
  };

  const save = activate => run(async () => {
    const saved = await saveDraft({ athleteId, actorId, ...draft, existing: plans || [] });
    if (activate) await activatePlanKeepingAge(saved, plans?.find(p => p.status === "active"));
    setDraft(null);
    setOpenId(saved.id);
  });

  // Bozze: ogni modifica del coach si salva subito. Il piano attivo si modifica creando una nuova versione.
  const edit = plan => async content => {
    setPlans(ps => ps.map(p => (p.id === plan.id ? { ...p, content } : p)));
    setError("");
    try { await savePlanContent(plan.id, content); } catch { setError("Modifica non salvata. Controlla la connessione e riprova."); reload(); }
  };
  const activeNow = plans?.find(p => p.status === "active") || null;
  // Sul computer c'è posto: il piano attivo si apre da solo.
  const desk = useDesk() === "desk";
  const opened = useRef(false);
  useEffect(() => {
    if (!desk || opened.current || !activeNow) return;
    opened.current = true;
    setOpenId(activeNow.id);
  }, [desk, activeNow]);
  const applyQuick = (plan, content, editNote) => run(async () => {
    const saved = await quickVersion({ plan, content, actorId, existing: plans || [], editNote, validFrom: todayIso() });
    setPending(null);
    setOpenId(saved.id);
  });
  const saveSupplements = list => applyQuick(activeNow, setSupplements(activeNow.content, list), "Integrazione cambiata");
  const duplicate = plan => run(async () => {
    const copy = await duplicatePlan({ plan, actorId, existing: plans || [] });
    setOpenId(copy.id);
  });

  const openPdf = async path => {
    const url = await pdfUrl(path);
    if (url) window.open(url, "_blank", "noopener");
  };

  if (draft) {
    const { plan } = draft;
    return (
      <div className="stack" style={{ gap: "1rem" }}>
        <p className="muted" style={{ margin: 0 }}>
          Controlla il piano letto dal PDF{draft.file?.name ? ` «${draft.file.name}»` : ""} prima di salvarlo.
          {plan.athleteName ? ` Intestato a: ${plan.athleteName}.` : ""}
        </p>
        {plan.warnings.length > 0 && (
          <div className="notice warning" role="status">
            <strong>Da controllare</strong>
            <ul style={{ margin: "0.4rem 0 0", paddingLeft: "1.1rem" }}>
              {[...new Set(plan.warnings.map(w => w.message))].map(m => <li key={m}>{m}</li>)}
            </ul>
          </div>
        )}
        <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap" }}>
          <div className="field" style={{ flex: 2, minWidth: 200 }}>
            <label htmlFor="np-title">Nome del piano</label>
            <input id="np-title" className="input" value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} />
          </div>
          <div className="field" style={{ flex: 1, minWidth: 160 }}>
            <label htmlFor="np-from">Valido dal</label>
            <input id="np-from" type="date" className="input" value={draft.validFrom} onChange={e => setDraft({ ...draft, validFrom: e.target.value })} />
          </div>
        </div>
        {plan.weekPattern.length === 7 && (
          <p className="muted num" style={{ margin: 0, fontSize: "0.9rem" }}>
            Settimana: {["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"].map((d, i) => `${d} ${plan.weekPattern[i]}`).join(" · ")}
          </p>
        )}
        <PlanSuggestions content={plan} diet={diet} planKey={`bozza:${draft.file?.name || ""}`} />
        <PlanView content={plan} />
        {error && <p className="notice error" role="alert">{error}</p>}
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          <button type="button" className="btn" disabled={busy} onClick={() => save(true)}>Salva e attiva</button>
          <button type="button" className="btn secondary" disabled={busy} onClick={() => save(false)}>Salva come bozza</button>
          <button type="button" className="btn ghost" disabled={busy} onClick={() => setDraft(null)}>Annulla</button>
        </div>
      </div>
    );
  }

  const archived = plans?.filter(p => p.status === "archived").length || 0;
  const archiveLabel = `Archivio · ${archived} ${archived === 1 ? "piano" : "piani"}`;
  const planMenu = p => [
    p.source_path && { label: "Apri il PDF", icon: FileText, onSelect: () => openPdf(p.source_path) },
    !readOnly && prefs.planChangesDiet && p.status === "active" && { label: "Nota sul cambio", hint: "L'atleta la legge con il piano nuovo", icon: MessageSquareText, onSelect: () => setNoteFor(p.id) },
    p.status === "active" && archived > 0 && { label: showArchive ? "Nascondi l'archivio" : archiveLabel, hint: "Le versioni di prima", icon: Archive, onSelect: () => setShowArchive(v => !v) },
    !readOnly && p.status !== "active" && { label: "Elimina", icon: Trash2, danger: true, disabled: busy, onSelect: () => setConfirmDel(p.id) },
  ];
  const open = plans?.find(p => p.id === openId);
  // Su computer il piano sta a sinistra e intolleranze, integrazione e variazioni nella colonna accanto.
  return (
    <div className="np-layout">
      <div className="stack np-side">
      <FruitRequests athleteId={athleteId} actorId={actorId} readOnly={readOnly} />
      <DietNotes athleteId={athleteId} actorId={actorId} readOnly={readOnly} onChange={setDiet} />
      {activeNow && <SupplementsEditor supplements={activeNow.content?.supplements || []} readOnly={readOnly || busy} onSave={saveSupplements} />}
      <MealDiary athleteId={athleteId} day={params.get("giorno")} onDayClose={() => params.has("giorno") && setParams(prev => { const n = new URLSearchParams(prev); n.delete("giorno"); return n; }, { replace: true })} />
      </div>
      <div className="stack np-main">
      {!readOnly && (
        <div>
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden onChange={onFile} />
          <Menu label="Nuovo piano" buttonClass="btn secondary" items={[
            { label: "Importa il PDF di Fiber", hint: "Lo controlli prima di salvarlo", icon: FileUp, disabled: busy, onSelect: () => fileRef.current?.click() },
            activeNow && { label: "Parti dal piano attivo", hint: "Crea una bozza da modificare con calma", icon: Copy, disabled: busy, onSelect: () => duplicate(activeNow) },
            { label: "PDF non Fiber", hint: SOON_AI, icon: Sparkles, disabled: true },
          ]}><Plus strokeWidth={1.75} aria-hidden="true" />{busy ? "Un momento…" : "Nuovo piano"}</Menu>
        </div>
      )}
      {error && <p className="notice error" role="alert">{error}</p>}
      {plans === null ? <p className="muted">Caricamento…</p> : plans.length === 0 ? (
        <p className="muted">Nessun piano alimentare. Con «Nuovo piano» importi il PDF esportato da Fiber.</p>
      ) : (
        <>
          <ul className="plan-cards">
            {plans.filter(p => p.status !== "archived" || showArchive).map(p => (
              <li key={p.id} className={`plan-card ${p.status}${openId === p.id ? " open" : ""}`}>
                <button type="button" className="plan-card-main" aria-expanded={openId === p.id} onClick={() => setOpenId(openId === p.id ? null : p.id)}>
                  <span className="plan-card-title">{p.title}<small>v{p.version}{p.valid_from ? ` · dal ${formatDay(p.valid_from)}` : ""}</small></span>
                  <span className={`status-chip ${p.status}`}>{STATUS[p.status]}</span>
                </button>
                <div className="plan-card-actions">
                  {!readOnly && p.status === "draft" && confirmDel !== p.id && (
                    <button type="button" className="btn sm" disabled={busy} onClick={() => run(() => activatePlanKeepingAge(p, activeNow)).then(ok => ok && prefs.planChangesDiet && setNoteFor(p.id))}>Attiva</button>
                  )}
                  {/* Bozze e piani archiviati si eliminano (Nave 13/12), con conferma al secondo tocco. */}
                  {confirmDel === p.id ? (
                    <>
                      <button type="button" className="btn sm danger" disabled={busy} onClick={() => run(() => deleteDraft(p, plans)).then(() => setConfirmDel(null))}>Elimina davvero</button>
                      <button type="button" className="btn ghost sm" onClick={() => setConfirmDel(null)}>Annulla</button>
                    </>
                  ) : planMenu(p).some(Boolean) && <Menu label={`Azioni su ${p.title} v${p.version}`} items={planMenu(p)} />}
                </div>
              </li>
            ))}
          </ul>
          {/* L'archivio si apre dal menu del piano attivo; senza un piano attivo resta il pulsante. */}
          {archived > 0 && (showArchive || !activeNow) && (
            <button type="button" className="btn link" onClick={() => setShowArchive(v => !v)}>{showArchive ? "Nascondi l'archivio" : archiveLabel}</button>
          )}
        </>
      )}
      {open && (
        <>
          <PlanSuggestions key={`s-${open.id}`} content={open.content} diet={diet} planKey={open.id} />
          {!readOnly && open.status === "active" && (
            <div className={`notice quick-edit${pending?.planId === open.id ? " has-changes" : ""}`} role="status">
              {pending?.planId === open.id ? (
                <>
                  <strong>Modifiche pronte</strong> L'atleta le vede quando le attivi; la versione di adesso resta nell'archivio.
                  <div className="quick-edit-actions">
                    <button type="button" className="btn" disabled={busy} onClick={() => applyQuick(open, pending.content, "Dieta ritoccata")}>Attiva da oggi</button>
                    <button type="button" className="btn ghost" disabled={busy} onClick={() => setPending(null)}>Annulla</button>
                  </div>
                </>
              ) : (
                <>
                  Cambia quello che serve qui sotto: l'atleta vede tutto insieme quando premi «Attiva da oggi».
                </>
              )}
            </div>
          )}
          {!readOnly && open.status === "draft" && (
            <p className="muted" style={{ margin: 0 }}>
              Bozza modificabile: grammi, alimenti, alternative dal catalogo, ricette e spuntini.
              {countCoachAlternatives(open.content) > 0 && ` Alternative aggiunte: ${countCoachAlternatives(open.content)}.`}
              {" "}Le modifiche si salvano da sole; quando hai finito premi Attiva.
            </p>
          )}
          <PlanView key={open.id} recipes={readOnly ? null : recipes}
            content={pending?.planId === open.id ? pending.content : open.content}
            onEdit={readOnly ? null : open.status === "draft" ? edit(open) : open.status === "active" ? content => setPending({ planId: open.id, content }) : null} />
        </>
      )}
      </div>
      <ChangeNoteSheet open={Boolean(noteFor)} onClose={() => setNoteFor(null)} refId={noteFor} what="dieta" readOnly={readOnly} />
    </div>
  );
}
