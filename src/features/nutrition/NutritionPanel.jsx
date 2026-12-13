import { useEffect, useRef, useState } from "react";
import { FileUp, MessageSquareText } from "lucide-react";
import ChangeNoteSheet from "../coach/ChangeNoteSheet.jsx";
import { useCoachPrefs } from "../../lib/coachPrefs.js";
import { formatDay } from "../../lib/format.js";
import DietNotes from "./DietNotes.jsx";
import MealDiary from "./MealDiary.jsx";
import PlanSuggestions from "./PlanSuggestions.jsx";
import PlanView from "./PlanView.jsx";
import { countCoachAlternatives } from "../../lib/planEdit.js";
import { SoonAiButton } from "../../ui/SoonAi.jsx";
import { activatePlan, deleteDraft, duplicatePlan, listPlans, pdfUrl, readFiberPdf, savePlanContent, saveDraft } from "./nutritionApi.js";

const STATUS = { draft: "Bozza", active: "Attivo", archived: "Archiviato" };

// Piano alimentare nella scheda atleta: import del PDF Fiber, revisione, attivazione e storico delle versioni.
export default function NutritionPanel({ athleteId, actorId, readOnly }) {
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
    if (activate) await activatePlan(saved.id);
    setDraft(null);
    setOpenId(saved.id);
  });

  // Bozze: ogni modifica del coach si salva subito. Il piano attivo si modifica creando una nuova versione.
  const edit = plan => async content => {
    setPlans(ps => ps.map(p => (p.id === plan.id ? { ...p, content } : p)));
    setError("");
    try { await savePlanContent(plan.id, content); } catch { setError("Modifica non salvata. Controlla la connessione e riprova."); reload(); }
  };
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

  const open = plans?.find(p => p.id === openId);
  return (
    <div className="stack" style={{ gap: "1rem" }}>
      <DietNotes athleteId={athleteId} actorId={actorId} readOnly={readOnly} onChange={setDiet} />
      <MealDiary athleteId={athleteId} />
      {!readOnly && (
        <div>
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden onChange={onFile} />
          <button type="button" className="btn secondary" disabled={busy} onClick={() => fileRef.current?.click()}>
            <FileUp strokeWidth={1.5} aria-hidden="true" />{busy ? "Lettura…" : "Importa PDF Fiber"}
          </button>
          <SoonAiButton icon={FileUp}>Piani in PDF non Fiber</SoonAiButton>
        </div>
      )}
      {error && <p className="notice error" role="alert">{error}</p>}
      {plans === null ? <p className="muted">Caricamento…</p> : plans.length === 0 ? (
        <p className="muted">Nessun piano alimentare. Importa il PDF esportato da Fiber.</p>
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
                  {p.source_path && <button type="button" className="btn ghost sm" onClick={() => openPdf(p.source_path)}>PDF</button>}
                  {!readOnly && prefs.planChangesDiet && p.status === "active" && (
                    <button type="button" className="btn ghost sm" onClick={() => setNoteFor(p.id)}>
                      <MessageSquareText size={16} strokeWidth={1.5} aria-hidden="true" />Nota sul cambio
                    </button>
                  )}
                  {!readOnly && p.status === "draft" && (
                    <button type="button" className="btn sm" disabled={busy} onClick={() => run(() => activatePlan(p.id)).then(ok => ok && prefs.planChangesDiet && setNoteFor(p.id))}>Attiva</button>
                  )}
                  {/* Bozze e piani archiviati si eliminano (Nave 13/12), con conferma al secondo tocco. */}
                  {!readOnly && p.status !== "active" && (confirmDel === p.id ? (
                    <>
                      <button type="button" className="btn sm danger" disabled={busy} onClick={() => run(() => deleteDraft(p, plans)).then(() => setConfirmDel(null))}>Elimina davvero</button>
                      <button type="button" className="btn ghost sm" onClick={() => setConfirmDel(null)}>Annulla</button>
                    </>
                  ) : (
                    <button type="button" className="btn ghost sm" disabled={busy} onClick={() => setConfirmDel(p.id)}>Elimina</button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          {plans.some(p => p.status === "archived") && (
            <button type="button" className="btn link" onClick={() => setShowArchive(v => !v)}>
              {showArchive ? "Nascondi l'archivio" : `Archivio · ${plans.filter(p => p.status === "archived").length} ${plans.filter(p => p.status === "archived").length === 1 ? "piano" : "piani"}`}
            </button>
          )}
        </>
      )}
      {open && (
        <>
          <PlanSuggestions key={`s-${open.id}`} content={open.content} diet={diet} planKey={open.id} />
          {!readOnly && open.status === "active" && (
            <div className="notice" role="status">
              Per aggiungere alternative o cambiare il piano attivo crea una nuova versione: resta in bozza finché non la attivi,
              e intanto l'atleta continua a vedere quella di adesso.
              <div style={{ marginTop: "0.6rem" }}>
                <button type="button" className="btn secondary" disabled={busy} onClick={() => duplicate(open)}>Modifica il piano</button>
              </div>
            </div>
          )}
          {!readOnly && open.status === "draft" && (
            <p className="muted" style={{ margin: 0 }}>
              Bozza modificabile: sotto ogni alimento puoi aggiungere un'alternativa dal catalogo, con la grammatura già ricalcolata.
              {countCoachAlternatives(open.content) > 0 && ` Alternative aggiunte: ${countCoachAlternatives(open.content)}.`}
              {" "}Le modifiche si salvano da sole; quando hai finito premi Attiva.
            </p>
          )}
          <PlanView key={open.id} content={open.content} onEdit={!readOnly && open.status === "draft" ? edit(open) : null} />
        </>
      )}
      <ChangeNoteSheet open={Boolean(noteFor)} onClose={() => setNoteFor(null)} refId={noteFor} what="dieta" readOnly={readOnly} />
    </div>
  );
}
