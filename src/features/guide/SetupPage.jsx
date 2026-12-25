import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Apple, BellRing, BookOpen, CalendarDays, Check, ChevronRight, Dumbbell, Link2 } from "lucide-react";
import "../../styles/metodo-2212.css";
import Band from "../../ui/Band.jsx";
import { useActor } from "../../lib/assist.jsx";
import { confirmLeave } from "../../lib/unsavedGuard.jsx";
import { SETUP_STEPS, doneSteps, nextStep, resumeStep } from "../../lib/studioSetup.js";
import { scrollToY } from "../../lib/scroller.js";
import IntakeFormEditor from "../onboarding/IntakeFormEditor.jsx";
import InviteForm from "../coach/InviteForm.jsx";
import BrandEditor from "../practice/BrandEditor.jsx";
import PracticeEditor from "../practice/PracticeEditor.jsx";
import { loadMyStudio } from "../practice/practiceApi.js";
import { loadGuides, saveStudioProgress } from "./guideApi.js";

const TOOLS = [
  ["/notifiche/impostazioni", BellRing, "Notifiche", "Cosa ti avvisa e quando"],
  ["/collegamenti", Link2, "Telegram e calendario", "Avvisi e appuntamenti dove li guardi già"],
  ["/agenda", CalendarDays, "Agenda", "Appuntamenti e attività"],
  ["/esercizi", Dumbbell, "Esercizi", "Catalogo con video e note tue"],
  ["/catalogo", Apple, "Alimenti", "Catalogo con i valori nutrizionali"],
  ["/ricettario", BookOpen, "Ricette", "Da proporre agli atleti"],
];

export default function SetupPage() {
  const actor = useActor();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [studio, setStudio] = useState(undefined); // undefined = lettura, false = non riuscita, null = nessuno studio
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState(false);
  const readOnly = actor.assisting;
  const loadStudio = useCallback(() => loadMyStudio(actor.id).then(setStudio).catch(() => setStudio(false)), [actor.id]);
  useEffect(() => {
    loadStudio();
    loadGuides(actor.id).then(g => setProgress(g.studio)).catch(() => setProgress([]));
  }, [actor.id, loadStudio]);

  const asked = params.get("passo");
  const key = SETUP_STEPS.some(s => s.key === asked) ? asked : resumeStep(progress);
  const index = SETUP_STEPS.findIndex(s => s.key === key);
  const step = SETUP_STEPS[index];
  const done = doneSteps(progress);
  const go = async to => {
    if (to === key || !await confirmLeave()) return;
    setParams({ passo: to }, { replace: true });
    scrollToY(0);
  };
  // saved: le modifiche del passo sono appena state salvate, non c'è niente da chiedere.
  const next = async ({ saved = false } = {}) => {
    if (!saved && !await confirmLeave()) return;
    const seen = [...new Set([...done, key])];
    const to = nextStep(key);
    setProgress(seen); setError(false);
    if (!readOnly) {
      try { await saveStudioProgress(actor.id, seen, !to); } catch { setError(true); if (!to) return; }
    }
    if (to) { setParams({ passo: to }, { replace: true }); scrollToY(0); } else navigate("/", { replace: true });
  };

  if (studio === undefined || !progress) return <section className="hf-page hf-flow"><Band eyebrow="Configurazione" title="Il tuo studio" /><p className="muted">Caricamento…</p></section>;
  const owner = Boolean(studio?.owner);
  const area = { allenamento: "training", alimentazione: "nutrition" }[key];
  // Una barra sola in fondo a ogni passo: con modifiche in corso salva e va avanti (Nave 24/12).
  const footer = ({ dirty = false, busy = false, save, cancel } = {}) => (
    <div className="setup-cta">
      {dirty ? <button type="button" className="btn secondary" disabled={busy} onClick={cancel}>Annulla</button>
        : index > 0 && <button type="button" className="btn secondary" disabled={busy} onClick={() => go(SETUP_STEPS[index - 1].key)}>Indietro</button>}
      <button type="button" className="btn" disabled={busy} onClick={dirty ? async () => { if (await save()) next({ saved: true }); } : () => next()}>
        {busy ? "Salvo…" : dirty ? (nextStep(key) ? "Salva e continua" : "Salva e finisci") : nextStep(key) ? "Continua" : "Finisci"}
      </button>
    </div>
  );
  const ownFooter = studio !== false && ((key === "aspetto" && owner) || Boolean(area));
  return (
    <section className="hf-page hf-flow pm-page setup-page">
      <Band back={{ to: "/", label: "Atleti", fromAnywhere: true }} eyebrow={`Configurazione · passo ${index + 1} di ${SETUP_STEPS.length}`} title={step.title} sub={area && owner ? `${step.sub} Vale per tutto lo studio.` : step.sub} />
      <nav className="setup-nav" aria-label="Passi della configurazione">
        {SETUP_STEPS.map((s, i) => (
          <button key={s.key} type="button" className={`setup-tab${s.key === key ? " here" : ""}`} aria-current={s.key === key ? "step" : undefined} aria-label={`${i + 1}. ${s.title}${done.includes(s.key) ? ", fatto" : ""}`} onClick={() => go(s.key)}>
            <span aria-hidden="true">{done.includes(s.key) ? <Check size={16} strokeWidth={2.5} /> : i + 1}</span>
            <small aria-hidden="true">{s.short}</small>
          </button>
        ))}
      </nav>
      {studio === false && <div className="notice error" role="alert">Non riesco a leggere il tuo studio. Controlla la connessione e riprova.</div>}
      {studio !== false && (
        <div className="setup-body">
          {key === "aspetto" && (owner ? <BrandEditor key={studio.id} studio={studio} readOnly={readOnly} onSaved={loadStudio} footer={footer} />
            : <div className="notice">{studio ? "Nome, logo e colore sono dello studio: si cambiano dall'account del titolare. Vai pure avanti." : "Il tuo account non è ancora legato a uno studio, quindi l'app usa l'aspetto di base. Chiedi all'amministratore di crearlo; intanto puoi andare avanti."}</div>)}
          {area && (owner
            ? <PracticeEditor key={`studio-${area}`} studioId={studio.id} area={area} readOnly={readOnly} footer={footer} />
            : <PracticeEditor key={`coach-${area}`} studioId={studio?.id} coachId={actor.id} area={area} readOnly={readOnly} footer={footer} />)}
          {key === "questionario" && <IntakeFormEditor professionalId={actor.id} readOnly={readOnly} />}
          {key === "strumenti" && (
            <ul className="ios-group setup-tools">
              {TOOLS.map(([to, Icon, label, hint]) => (
                <li key={to}><Link to={to} className="ios-row nt-row"><Icon size={20} strokeWidth={1.6} aria-hidden="true" /><span className="nt-label">{label}<small>{hint}</small></span>
                  <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" /></Link></li>
              ))}
            </ul>
          )}
          {key === "atleta" && (readOnly ? <div className="notice">In sola lettura gli inviti non si creano.</div> : <div className="hf-card setup-invite"><InviteForm cancel={false} onDone={() => next()} /></div>)}
        </div>
      )}
      {error && <div className="notice error" role="alert">Non riesco a ricordare a che punto sei. Le impostazioni salvate restano: riprova.</div>}
      {!ownFooter && footer()}
    </section>
  );
}
