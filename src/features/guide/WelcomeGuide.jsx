import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BellRing, Check, ChevronRight, ClipboardList, Clock, Dumbbell, LayoutList, MessageCircle, SlidersHorizontal, UserPlus, Users } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import ThemePicker from "../../ui/ThemePicker.jsx";
import AccentPicker from "../../ui/studio/AccentPicker.jsx";
import { useBrand } from "../../lib/brand.jsx";
import { callName } from "../../lib/format.js";
import { BRAND } from "../../config/brand.js";
import { isStandalone, pushState } from "../../lib/push.js";
import { isPhone, useInstall } from "../../lib/install.js";
import { closeAsked, closeMoved, deviceSteps, guideFor, movedSeen, readAsked, wasMoved, writeAsked } from "../../lib/guide.js";
import { useAuth } from "../auth/AuthProvider.jsx";
import InstallHelp, { OtherPlaces } from "../notifications/InstallHelp.jsx";
import { CategoryList, SaveState } from "../notifications/PrefsCards.jsx";
import { DeniedHelp, EnableButton, TestButton, usePushHere } from "../notifications/PushCard.jsx";
import { usePrefs } from "../notifications/usePrefs.js";
import { finishGuides, loadGuides } from "./guideApi.js";
import { isAlone } from "../../lib/soloState.js";

export const OPEN_GUIDE = "app:guida";
export const openGuide = () => window.dispatchEvent(new Event(OPEN_GUIDE));

const TITLES = { benvenuto: "Benvenuto", giornata: "Come si usa", vecchia: "Un solo indirizzo, una sola icona", installa: "L'app sulla schermata Home", notifiche: "Le notifiche", personale: "Come piace a te" };

const Row = ({ icon: Icon, title, children }) => (
  <li><span className="nt-icon" aria-hidden="true"><Icon size={20} strokeWidth={1.75} /></span><span className="nt-label"><strong>{title}</strong><small>{children}</small></span></li>
);

function Welcome({ athlete, modules, brandName, name }) {
  const has = m => !modules || modules.has(m);
  return (
    <>
      <p className="guide-lead">{name ? `Ciao ${name}, ` : ""}{athlete ? isAlone() ? "qui tieni insieme allenamento, dieta e misure, da solo." : `qui trovi il percorso che ${brandName} prepara per te.` : `da qui segui i tuoi atleti di ${brandName}.`}</p>
      <ul className="guide-points">
        {athlete ? (
          <>
            {has("checkin") && <Row icon={ClipboardList} title="Il report di ogni giorno">{isAlone() ? "Pochi dati la mattina e la sera, per vedere come cambi." : "Pochi dati la mattina e la sera. Il coach li legge e regola il piano."}</Row>}
            {(has("training") || has("nutrition")) && <Row icon={Dumbbell} title={has("training") && has("nutrition") ? "Scheda e dieta" : has("training") ? "La tua scheda" : "La tua dieta"}>{isAlone() ? "Le scrivi o le carichi da foto e PDF, poi le segui anche senza rete." : "Sempre aggiornate dal coach, anche senza rete."}</Row>}
            {!isAlone() && <Row icon={MessageCircle} title="La chat">Per qualunque dubbio, scrivi direttamente al coach.</Row>}
          </>
        ) : (
          <>
            <Row icon={Users} title="I tuoi atleti">La prima pagina dice chi aspetta una risposta e cosa c'è di nuovo.</Row>
            <Row icon={SlidersHorizontal} title="Il tuo metodo">Colori, regole e questionario si adattano al tuo modo di lavorare.</Row>
            <Row icon={MessageCircle} title="Chat e appuntamenti">Messaggi, comunicati e agenda in un solo posto.</Row>
          </>
        )}
      </ul>
    </>
  );
}

function Daily({ athlete, modules }) {
  const has = m => !modules || modules.has(m);
  return (
    <ul className="guide-points">
      {athlete ? (
        <>
          <Row icon={LayoutList} title="Parti da Oggi">Mostra quello che c'è da fare adesso, nell'ordine della tua giornata.</Row>
          {has("training") && <Row icon={Dumbbell} title="In palestra">Apri la seduta e conferma le serie: il recupero parte da solo.</Row>}
          <Row icon={MessageCircle} title="Muoviti veloce">Le schede sono in basso. Tieni premuta un'icona per vedere tutte le sue pagine.</Row>
        </>
      ) : (
        <>
          <Row icon={Users} title="Apri un atleta">Trovi report, scheda, dieta e chat senza cambiare pagina.</Row>
          <Row icon={UserPlus} title="Invita">Il pulsante Invita crea un link da mandare all'atleta: vale 7 giorni.</Row>
          <Row icon={LayoutList} title="Cerca ovunque">Dal computer premi Ctrl e K, dal telefono tocca la lente.</Row>
        </>
      )}
    </ul>
  );
}

// Dopo il link di attivazione: l'indirizzo giusto e la vecchia icona da togliere. Eliminandola si perde quello che non aveva
// ancora spedito, quindi prima si riapre con la rete.
function OldIcon() {
  const here = <strong>{window.location.host}</strong>;
  return (
    <>
      <p>Da ora l'app si apre da {here}. Entri sempre con la tua nuova e-mail e ritrovi tutti i tuoi dati.</p>
      <p>{isStandalone() ? "L'icona da cui sei entrato adesso è quella giusta. Se ne hai un'altra più vecchia, toglila:" : "Se avevi già l'app sulla schermata Home, togli prima la vecchia icona:"}</p>
      <ol className="nt-steps">
        <li>Se di recente l'hai usata senza rete, aprila un'ultima volta ed entra con la nuova e-mail: spedisce quello che mancava.</li>
        <li>{isPhone() ? "Tieni premuta la vecchia icona e scegli di rimuoverla o eliminarla." : "Disinstalla la vecchia app o togli il collegamento."}</li>
        <li>Togli anche i vecchi preferiti dal browser.</li>
      </ol>
    </>
  );
}

function Notifications({ userId, professional, master, modules }) {
  const { state, refresh } = usePushHere();
  const { prefs, state: saving, change } = usePrefs(userId);
  if (state === null) return <p className="muted">Caricamento…</p>;
  return (
    <>
      {state === "on" ? (
        <><p className="nt-ok"><Check size={18} strokeWidth={2.25} aria-hidden="true" />Attive su questo dispositivo.</p><TestButton /></>
      ) : state === "denied" ? <DeniedHelp />
        : state === "off" ? (
          <><p>{professional ? "Ti avvisano quando un atleta scrive o manda il settimanale, anche con l'app chiusa." : isAlone() ? "Ti ricordano allenamento, pasti e check-in, anche con l'app chiusa. Nella notifica non ci sono mai i tuoi dati." : "Ti avvisano quando il coach scrive o cambia qualcosa, anche con l'app chiusa. Nella notifica non ci sono mai i tuoi dati."}</p>
            <EnableButton userId={userId} onDone={refresh} />
            <p className="muted small">Il telefono chiederà il permesso: tocca «Consenti».</p></>
        ) : <p className="muted">Su questo browser le notifiche non arrivano. Puoi riceverle su Telegram dai Collegamenti.</p>}
      {state === "on" && prefs && !master && (
        <><h3 className="ios-header">Cosa ti avvisa</h3><CategoryList professional={professional} modules={modules} prefs={prefs} change={change} /><SaveState state={saving} /></>
      )}
    </>
  );
}

function Personal({ athlete, studioDone, onLeave }) {
  const links = athlete
    ? [["/orari", Clock, "Orari della tua giornata", "Sveglia, pasti, allenamento: l'app ti avvisa al momento giusto"], ["/notifiche/impostazioni", BellRing, "Non disturbare e promemoria", "Quando il telefono può suonare"]]
    : [["/configura", SlidersHorizontal, studioDone ? "Rivedi la configurazione" : "Configura il tuo studio", "Aspetto, regole, questionario: un passo alla volta. Quello che hai già scelto resta"], ["/notifiche/impostazioni", BellRing, "Non disturbare e riepilogo", "Quando il telefono può suonare"]];
  return (
    <>
      <div className="guide-theme"><ThemePicker />{athlete && <AccentPicker />}</div>
      <ul className="ios-group">
        {links.map(([to, Icon, label, hint]) => (
          <li key={to}><Link to={to} className="ios-row nt-row" onClick={onLeave}>
            <Icon size={20} strokeWidth={1.6} aria-hidden="true" /><span className="nt-label">{label}<small>{hint}</small></span>
            <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />
          </Link></li>
        ))}
      </ul>
      <p className="muted small">Questa guida resta nel profilo, alla voce «Guida all'app».</p>
    </>
  );
}

// Guida al primo accesso (Nave 23/12) e, per chi usa già l'app, un passaggio breve su notifiche e installazione.
// ready: siamo su una schermata principale, dove una finestra non interrompe niente. onSettled(true se si è aperta): le altre finestre possono aprirsi.
export default function WelcomeGuide({ actor, athlete, modules, ready, onSettled }) {
  const { brand } = useBrand();
  const { user } = useAuth();
  const moved = user?.id === actor.id && wasMoved(user, window.location.hostname);
  const { canPrompt } = useInstall();
  const prompt = useRef(canPrompt);
  prompt.current = canPrompt;
  const [guide, setGuide] = useState(null); // { kind, steps }
  const [studioDone, setStudioDone] = useState(true);
  const [step, setStep] = useState(0);
  const [open, setOpen] = useState(false);
  const isCoach = !athlete && !actor.isMaster;

  const settled = useRef(onSettled);
  settled.current = onSettled;
  useEffect(() => {
    if (actor.assisting || !actor.id) { settled.current?.(); return undefined; }
    let active = true;
    (async () => {
      const [guides, push] = await Promise.all([loadGuides(actor.id), pushState()]);
      if (!active) return;
      setStudioDone(guides.done.has("studio"));
      const g = guideFor({ done: guides.done, master: actor.isMaster, moved: moved && !movedSeen(actor.id), asked: readAsked(actor.id),
        device: { push, standalone: isStandalone(), phone: isPhone(), canPrompt: prompt.current } });
      // Ai coach che usavano già l'app si propone anche la configurazione dello studio.
      if (g?.kind === "novita" && isCoach && !guides.done.has("studio")) g.steps = [...g.steps, "personale"];
      if (g) setGuide(g); else settled.current?.();
    })().catch(() => active && settled.current?.());
    return () => { active = false; };
  }, [actor.id, actor.assisting, actor.isMaster, isCoach, moved]);

  // Si apre alla prima schermata principale, una volta sola.
  const shown = useRef(false);
  useEffect(() => {
    if (!guide || !ready || shown.current) return;
    shown.current = true;
    writeAsked(actor.id);
    setStep(0); setOpen(true);
  }, [guide, ready, actor.id]);

  const full = async () => {
    const push = await pushState().catch(() => "unsupported");
    const steps = deviceSteps({ push, standalone: isStandalone(), phone: isPhone(), canPrompt: prompt.current });
    shown.current = true;
    setGuide({ kind: "ripasso", steps: [...(actor.isMaster ? [] : ["benvenuto", "giornata"]), ...(moved ? ["vecchia"] : []), ...steps, ...(actor.isMaster ? [] : ["personale"])] });
    setStep(0); setOpen(true);
  };
  const replay = useRef(full);
  replay.current = full;
  useEffect(() => {
    const go = () => replay.current();
    window.addEventListener(OPEN_GUIDE, go);
    return () => window.removeEventListener(OPEN_GUIDE, go);
  }, []);

  if (!guide || !open) return null;
  const close = () => { setOpen(false); settled.current?.(true); };
  // Arrivati in fondo o «Salta»: non si ripresenta più. Con la X si riprova alla prossima apertura, al massimo due volte.
  const finish = () => {
    if (guide.steps.includes("vecchia")) closeMoved(actor.id);
    if (guide.kind !== "ripasso") {
      closeAsked(actor.id);
      finishGuides(actor.id, guide.kind === "benvenuto" ? ["benvenuto", "notifiche"] : ["notifiche"]).catch(() => {});
    }
    close();
  };
  const key = guide.steps[step];
  const last = step === guide.steps.length - 1;
  const short = ["novita", "dispositivo", "trasloco"].includes(guide.kind);
  const title = key === "benvenuto" && isAlone() ? "Benvenuto" : key === "benvenuto" ? `Benvenuto in ${brand?.brand_name || brand?.name || BRAND.name}` : TITLES[key];
  return (
    <Sheet open onClose={close} title={title}>
      <div className="guide">
        {guide.steps.length > 1 && (
          <div className="guide-dots" role="img" aria-label={`Passo ${step + 1} di ${guide.steps.length}`}>
            {guide.steps.map((s, i) => <i key={s} className={i <= step ? "on" : ""} />)}
          </div>
        )}
        <div className="guide-step" key={key}>
          {guide.kind === "novita" && key === "notifiche" && <p className="guide-lead">Ora scegli tu quali far suonare e quando. Quello che avevi già attivato resta com'era.</p>}
          {key === "benvenuto" && <Welcome athlete={athlete} modules={modules} brandName={brand?.brand_name || brand?.name || BRAND.name} name={callName(actor.fullName, actor.nickname)} />}
          {key === "giornata" && <Daily athlete={athlete} modules={modules} />}
          {key === "vecchia" && <OldIcon />}
          {key === "installa" && <><p>Si apre a tutto schermo, come le altre app{isPhone() ? ", e può mandarti le notifiche" : ""}. Si fa una volta sola.</p><InstallHelp /><OtherPlaces /></>}
          {key === "notifiche" && <Notifications userId={actor.id} professional={!athlete} master={actor.isMaster} modules={athlete ? modules : null} />}
          {key === "personale" && <Personal athlete={athlete} studioDone={studioDone} onLeave={finish} />}
          {short && last && <button type="button" className="btn link" onClick={full}>Mostrami la guida completa</button>}
        </div>
        <div className="sheet-cta guide-cta">
          {step > 0 ? <button type="button" className="btn secondary" onClick={() => setStep(step - 1)}>Indietro</button>
            : <button type="button" className="btn secondary" onClick={finish}>{guide.kind === "ripasso" ? "Chiudi" : "Salta"}</button>}
          <button type="button" className="btn" onClick={() => (last ? finish() : setStep(step + 1))}>{last ? "Ho finito" : "Avanti"}</button>
        </div>
      </div>
    </Sheet>
  );
}
