import { Suspense, lazy, useState } from "react";
import { HashRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "../features/auth/AuthProvider.jsx";
import { AssistProvider, useActor } from "../lib/assist.jsx";
import { BrandProvider } from "../lib/brand.jsx";
import { SoloProvider, useSolo } from "../lib/solo.jsx";
import { PracticeProvider } from "../lib/practiceProvider.jsx";
import { isPlatformHost, platformMovedTo } from "../lib/address.js";
import { isStandalone } from "../lib/push.js";
import LoginPage from "../features/auth/LoginPage.jsx";
import NewPasswordPage from "../features/auth/NewPasswordPage.jsx";
import SuspendedPage from "../features/auth/SuspendedPage.jsx";
import InvitePage from "../features/invite/InvitePage.jsx";
import AppShell from "./AppShell.jsx";
const ShowcasePage = lazy(() => import("../features/showcase/ShowcasePage.jsx"));
const ClaimPage = lazy(() => import("../features/claim/ClaimPage.jsx"));
const ConfirmPage = lazy(() => import("../features/auth/ConfirmPage.jsx"));
const MovedPage = lazy(() => import("./MovedPage.jsx"));
const MfaPage = lazy(() => import("../features/auth/MfaPage.jsx"));
// Prima di PR 246 questo foglio stava nel CSS principale a questo punto della cascata: lo teniamo lì
// anche ora che le schermate che lo usano si caricano a richiesta.
import "../styles/orari-prep-1012.css";
const CoachConsole = lazy(() => import("../features/coach/CoachConsole.jsx"));
const AthleteCard = lazy(() => import("../features/coach/AthleteCard.jsx"));
const Agenda = lazy(() => import("../features/coach/Agenda.jsx"));
import ReportHome from "../features/report/ReportHome.jsx";
import AthleteHome from "../features/onboarding/AthleteHome.jsx";
const IntakePage = lazy(() => import("../features/onboarding/IntakePage.jsx"));
const FeesPage = lazy(() => import("../features/fees/FeesPage.jsx"));
const MasterConsole = lazy(() => import("../features/master/MasterConsole.jsx"));
const WeeklyCheckin = lazy(() => import("../features/checkin/WeeklyCheckin.jsx"));
const CatalogPage = lazy(() => import("../features/nutrition/CatalogPage.jsx"));
import TrainingHome from "../features/training/TrainingHome.jsx";
import GymSession from "../features/training/GymSession.jsx";
const MyWorkouts = lazy(() => import("../features/training/MyWorkouts.jsx"));
const MonthReport = lazy(() => import("../features/training/MonthReport.jsx"));
const TrainingDays = lazy(() => import("../features/training/TrainingDays.jsx"));
const PracticePage = lazy(() => import("../features/practice/PracticePage.jsx"));
const DigestPage = lazy(() => import("../features/coach/DigestPage.jsx"));
const AnnouncementsPage = lazy(() => import("../features/coach/AnnouncementsPage.jsx"));
const WeekGridPage = lazy(() => import("../features/coach/WeekGridPage.jsx"));
const YearRecap = lazy(() => import("../features/recap/YearRecap.jsx"));
const WorkoutRecap = lazy(() => import("../features/training/WorkoutRecap.jsx"));
const WorkoutLog = lazy(() => import("../features/training/WorkoutLog.jsx"));
const ProgramEditor = lazy(() => import("../features/training/ProgramEditor.jsx"));
const ExerciseCatalog = lazy(() => import("../features/training/ExerciseCatalog.jsx"));
import PrivacyGate from "../features/privacy/PrivacyGate.jsx";
import ChatRoute from "../features/messages/ChatRoute.jsx";
const NotificationsPage = lazy(() => import("../features/messages/NotificationsPage.jsx"));
import AthletePlan from "../features/nutrition/AthletePlan.jsx";
import MealPage from "../features/nutrition/MealPage.jsx";
const DayTimes = lazy(() => import("../features/athlete/DayTimes.jsx"));
const ProgressPage = lazy(() => import("../features/progress/ProgressPage.jsx"));
const DashboardPage = lazy(() => import("../features/dashboard/DashboardPage.jsx"));
const WeekValuesPage = lazy(() => import("../features/report/WeekValuesPage.jsx"));
const KitchenHome = lazy(() => import("../features/kitchen/KitchenHome.jsx"));
const PrepPage = lazy(() => import("../features/kitchen/PrepPage.jsx"));
const ShoppingPage = lazy(() => import("../features/kitchen/ShoppingPage.jsx"));
const RawCookedPage = lazy(() => import("../features/kitchen/RawCookedPage.jsx"));
const RecipeBookPage = lazy(() => import("../features/kitchen/RecipeBookPage.jsx"));
const ConnectionsPage = lazy(() => import("../features/integrations/ConnectionsPage.jsx"));
const NotificationSettings = lazy(() => import("../features/notifications/NotificationSettings.jsx"));
const SetupPage = lazy(() => import("../features/guide/SetupPage.jsx"));
const CommunityPage = lazy(() => import("../features/community/CommunityPage.jsx"));
const AskPage = lazy(() => import("../features/coach/AskPage.jsx"));
const AskMePage = lazy(() => import("../features/athlete/AskMePage.jsx"));
const PrivacyPage = lazy(() => import("../features/privacy/PrivacyPage.jsx"));
const AiConsentPage = lazy(() => import("../features/athlete/AiConsent.jsx"));
const AccessPage = lazy(() => import("../features/auth/AccessPage.jsx"));
const SoloProgramPage = lazy(() => import("../features/solo/SoloPages.jsx").then(m => ({ default: m.SoloProgramPage })));
const SoloDietPage = lazy(() => import("../features/solo/SoloPages.jsx").then(m => ({ default: m.SoloDietPage })));
const SoloQuestionsPage = lazy(() => import("../features/solo/SoloPages.jsx").then(m => ({ default: m.SoloQuestionsPage })));
const AutonomyPage = lazy(() => import("../features/solo/AutonomyPage.jsx"));
const ExportPage = lazy(() => import("../features/export/ExportPage.jsx"));

function Home() {
  const actor = useActor();
  // Il master non segue atleti: la sua prima pagina è la Gestione.
  if (actor.isMaster) return <Navigate to="/gestione" replace />;
  return actor.role === "professional" ? <CoachConsole /> : <AthleteHome />;
}

// Chat e community esistono solo con un coach.
const WithCoach = ({ children }) => (useSolo().alone ? <Navigate to="/" replace /> : children);

// Vetrina di PhysioGraph (Nave 26/12): solo all'indirizzo della piattaforma. Chi ha installato l'app da lì va dritto all'accesso.
const SHOWCASE = isPlatformHost(window.location.hostname);

function Routed() {
  const { solo, modules: own, canStart } = useSolo();
  const { session, profile, recovery, codeNeeded } = useAuth();
  const { pathname } = useLocation();
  const actor = useActor();
  if (session === undefined) return <main className="center muted">Caricamento…</main>;
  const waiting = <main className="center muted">Caricamento…</main>;
  // Prima di tutto il resto e sempre allo stesso modo, dentro o fuori: a metà della pagina l'accesso cambia.
  if (pathname.startsWith("/attiva/")) return <Suspense fallback={waiting}><Routes><Route path="/attiva/:token" element={<ClaimPage />} /></Routes></Suspense>;
  if (pathname === "/conferma") return <Suspense fallback={waiting}><ConfirmPage /></Suspense>;
  // Si può riguardare anche dopo essere entrati.
  if (SHOWCASE && pathname === "/vetrina") return <Suspense fallback={waiting}><ShowcasePage entered={Boolean(session)} /></Suspense>;
  if (!session) {
    return (
      <Routes>
        <Route path="/invito/:token" element={<InvitePage />} />
        {SHOWCASE && !isStandalone() && <Route index element={<Suspense fallback={waiting}><ShowcasePage /></Suspense>} />}
        <Route path="*" element={<LoginPage showcase={SHOWCASE} />} />
      </Routes>
    );
  }
  if (codeNeeded) return <Suspense fallback={waiting}><MfaPage /></Suspense>;
  if (recovery || session.user.user_metadata?.must_change_password) return <NewPasswordPage />;
  // Le rotte dipendono dal ruolo: aspettare il profilo evita che un link diretto (es. #/atleti/:id) finisca sulla Home.
  if (!profile) return <main className="center muted">Caricamento…</main>;
  if (profile.suspended_at) return <SuspendedPage />;
  const isProfessional = actor.role === "professional" || actor.isMaster;
  return (
    <PrivacyGate><Routes>
      <Route path="/nuova-password" element={<NewPasswordPage />} />
      <Route path="/invito/:token" element={<InvitePage />} />
      {/* A tutto schermo, senza barra e testata, come le storie. */}
      {!isProfessional && <Route path="/anno" element={<Suspense fallback={waiting}><YearRecap /></Suspense>} />}
      <Route element={<AppShell />}>
        <Route index element={<Home />} />
        {/* Indirizzo dei vecchi check-in: oggi si compila dal Report. */}
        <Route path="/checkin/:moment" element={<Navigate to="/report" replace />} />
        <Route path="/settimanale" element={<WeeklyCheckin />} />
        <Route path="/catalogo" element={<CatalogPage />} />
        <Route path="/allenamento" element={<TrainingHome />} />
        <Route path="/allenamento/seduta/:workoutId" element={<GymSession />} />
        <Route path="/allenamento/bonus/:workoutId" element={<GymSession />} />
        <Route path="/allenamento/riepilogo/:workoutId" element={<WorkoutRecap />} />
        <Route path="/allenamento/storico" element={<MyWorkouts />} />
        <Route path="/allenamento/mese" element={<MonthReport />} />
        <Route path="/allenamento/giorni" element={<TrainingDays />} />
        <Route path="/allenamento/registro/:workoutId" element={<WorkoutLog />} />
        <Route path="/messaggi" element={<WithCoach><ChatRoute /></WithCoach>} />
        <Route path="/messaggi/:linkId" element={<WithCoach><ChatRoute /></WithCoach>} />
        <Route path="/notifiche" element={<NotificationsPage />} />
        <Route path="/notifiche/impostazioni" element={<NotificationSettings />} />
        <Route path="/community" element={<WithCoach><CommunityPage /></WithCoach>} />
        <Route path="/alimentazione" element={<AthletePlan />} />
        <Route path="/alimentazione/pasto/:mealKey" element={<MealPage />} />
        {/* Atleta autonomo: le aree che gestisce da sé hanno gli stessi editor del coach, solo per i propri dati. */}
        {own.includes("training") && <Route path="/allenamento/scheda" element={<SoloProgramPage />} />}
        {own.includes("training") && <Route path="/allenamento/esercizi" element={<ExerciseCatalog />} />}
        {own.includes("nutrition") && <Route path="/alimentazione/piano" element={<SoloDietPage />} />}
        {own.includes("checkin") && <Route path="/report/domande" element={<SoloQuestionsPage />} />}
        {(solo || canStart) && <Route path="/autonomia" element={<AutonomyPage />} />}
        <Route path="/orari" element={<DayTimes />} />
        <Route path="/avvio/questionario" element={<IntakePage />} />
        <Route path="/collegamenti" element={<ConnectionsPage />} />
        <Route path="/accesso" element={<AccessPage />} />
        <Route path="/esporta" element={<ExportPage />} />
        {!isProfessional && <Route path="/ia" element={<AiConsentPage />} />}
        {!isProfessional && <Route path="/privacy" element={solo ? <AutonomyPage /> : <PrivacyPage />} />}
        <Route path="/andamento" element={<ProgressPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/settimana" element={<WeekValuesPage />} />
        <Route path="/report" element={<ReportHome />} />
        <Route path="/cucina" element={<KitchenHome />} />
        <Route path="/cucina/prep" element={<PrepPage />} />
        <Route path="/cucina/prep/:id" element={<PrepPage />} />
        <Route path="/cucina/spesa" element={<ShoppingPage />} />
        <Route path="/cucina/menu" element={<Navigate to="/cucina/spesa" replace />} />
        <Route path="/cucina/crudo-cotto" element={<RawCookedPage />} />
        <Route path="/cucina/ricette" element={<RecipeBookPage />} />
        {isProfessional && <Route path="/atleti/:id" element={<AthleteCard />} />}
        {isProfessional && <Route path="/atleti/:id/allenamento" element={<ProgramEditor />} />}
        {isProfessional && <Route path="/esercizi" element={<ExerciseCatalog />} />}
        {isProfessional && <Route path="/agenda" element={<Agenda />} />}
        {isProfessional && <Route path="/metodo" element={<PracticePage />} />}
        {isProfessional && !actor.isMaster && <Route path="/configura" element={<SetupPage />} />}
        {isProfessional && <Route path="/riepilogo" element={<DigestPage />} />}
        <Route path="/chiedi" element={isProfessional ? <AskPage /> : <AskMePage />} />
        {isProfessional && <Route path="/comunicati" element={<AnnouncementsPage />} />}
        {isProfessional && <Route path="/settimana-atleti" element={<WeekGridPage />} />}
        {/* «Rivedi check-in» tolta (Nave 13/12): le notifiche sugli atleti sono già nella prima pagina. */}
        <Route path="/rivedi-checkin" element={<Navigate to="/" replace />} />
        {isProfessional && <Route path="/quote" element={actor.isMaster ? <Navigate to="/gestione/quote" replace /> : <FeesPage />} />}
        {isProfessional && <Route path="/ricettario" element={<RecipeBookPage />} />}
        {profile?.is_master && !actor.acting && <Route path="/gestione/*" element={<MasterConsole />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes></PrivacyGate>
  );
}

// Si imposta solo quando l'app cambia indirizzo, nella pubblicazione del vecchio (docs/MIGRAZIONE.md, parte C).
const MOVED_TO = import.meta.env.VITE_MOVED_TO || "";
// Lo stesso per coaching.navelab.it dopo il passaggio a physiograph. Le e-mail già partite si confermano ancora da qui.
// Si decide al primo disegno: prima, src/main.jsx deve aver già letto il link dall'indirizzo.
const platformTo = () => (window.location.hash.startsWith("#/conferma") ? null : platformMovedTo(window.location.hostname, import.meta.env.VITE_APP_URL));

export default function App() {
  const [moved] = useState(platformTo);
  if (MOVED_TO) return <AuthProvider><Suspense fallback={null}><MovedPage to={MOVED_TO} /></Suspense></AuthProvider>;
  if (moved) return <AuthProvider><Suspense fallback={null}><MovedPage to={moved} direct /></Suspense></AuthProvider>;
  // HashRouter: funziona su GitHub Pages senza regole di riscrittura lato server.
  return (
    <HashRouter>
      <AuthProvider>
        <AssistProvider>
          <SoloProvider>
            <BrandProvider>
              <PracticeProvider>
                <Routed />
              </PracticeProvider>
            </BrandProvider>
          </SoloProvider>
        </AssistProvider>
      </AuthProvider>
    </HashRouter>
  );
}
