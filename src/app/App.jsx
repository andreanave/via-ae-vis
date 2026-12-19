import { lazy } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "../features/auth/AuthProvider.jsx";
import { AssistProvider, useActor } from "../lib/assist.jsx";
import { BrandProvider } from "../lib/brand.jsx";
import LoginPage from "../features/auth/LoginPage.jsx";
import NewPasswordPage from "../features/auth/NewPasswordPage.jsx";
import InvitePage from "../features/invite/InvitePage.jsx";
import AppShell from "./AppShell.jsx";
import CoachConsole from "../features/coach/CoachConsole.jsx";
const AthleteCard = lazy(() => import("../features/coach/AthleteCard.jsx"));
const Agenda = lazy(() => import("../features/coach/Agenda.jsx"));
import ReportHome from "../features/report/ReportHome.jsx";
import AthleteHome from "../features/onboarding/AthleteHome.jsx";
import IntakePage from "../features/onboarding/IntakePage.jsx";
const MasterConsole = lazy(() => import("../features/master/MasterConsole.jsx"));
import DailyCheckin from "../features/checkin/DailyCheckin.jsx";
import WeeklyCheckin from "../features/checkin/WeeklyCheckin.jsx";
import CatalogPage from "../features/nutrition/CatalogPage.jsx";
import TrainingHome from "../features/training/TrainingHome.jsx";
import GymSession from "../features/training/GymSession.jsx";
import BonusSession from "../features/training/BonusSession.jsx";
import MyWorkouts from "../features/training/MyWorkouts.jsx";
import MonthReport from "../features/training/MonthReport.jsx";
import TrainingDays from "../features/training/TrainingDays.jsx";
const DigestPage = lazy(() => import("../features/coach/DigestPage.jsx"));
const AnnouncementsPage = lazy(() => import("../features/coach/AnnouncementsPage.jsx"));
const WeekGridPage = lazy(() => import("../features/coach/WeekGridPage.jsx"));
import WorkoutRecap from "../features/training/WorkoutRecap.jsx";
import WorkoutLog from "../features/training/WorkoutLog.jsx";
const ProgramEditor = lazy(() => import("../features/training/ProgramEditor.jsx"));
const ExerciseCatalog = lazy(() => import("../features/training/ExerciseCatalog.jsx"));
import Conversations from "../features/messages/Conversations.jsx";
import ChatRoute from "../features/messages/ChatRoute.jsx";
import NotificationsPage from "../features/messages/NotificationsPage.jsx";
import AthletePlan from "../features/nutrition/AthletePlan.jsx";
import MealPage from "../features/nutrition/MealPage.jsx";
import DayTimes from "../features/athlete/DayTimes.jsx";
import ProgressPage from "../features/progress/ProgressPage.jsx";
import DashboardPage from "../features/dashboard/DashboardPage.jsx";
import WeekValuesPage from "../features/report/WeekValuesPage.jsx";
import KitchenHome from "../features/kitchen/KitchenHome.jsx";
import PrepPage from "../features/kitchen/PrepPage.jsx";
import ShoppingPage from "../features/kitchen/ShoppingPage.jsx";
import RawCookedPage from "../features/kitchen/RawCookedPage.jsx";
import RecipeBookPage from "../features/kitchen/RecipeBookPage.jsx";
import ConnectionsPage from "../features/integrations/ConnectionsPage.jsx";
import CommunityPage from "../features/community/CommunityPage.jsx";
const ExportPage = lazy(() => import("../features/export/ExportPage.jsx"));

function Home() {
  const actor = useActor();
  return actor.role === "professional" || actor.isMaster ? <CoachConsole /> : <AthleteHome />;
}

function Routed() {
  const { session, profile, recovery } = useAuth();
  const actor = useActor();
  if (session === undefined) return <main className="center muted">Caricamento…</main>;
  if (!session) {
    return (
      <Routes>
        <Route path="/invito/:token" element={<InvitePage />} />
        <Route path="*" element={<LoginPage />} />
      </Routes>
    );
  }
  if (recovery) return <NewPasswordPage />;
  // Le rotte dipendono dal ruolo: aspettare il profilo evita che un link diretto (es. #/atleti/:id) finisca sulla Home.
  if (!profile) return <main className="center muted">Caricamento…</main>;
  const isProfessional = actor.role === "professional" || actor.isMaster;
  return (
    <Routes>
      <Route path="/nuova-password" element={<NewPasswordPage />} />
      <Route path="/invito/:token" element={<InvitePage />} />
      <Route element={<AppShell />}>
        <Route index element={<Home />} />
        <Route path="/checkin/:moment" element={<DailyCheckin />} />
        <Route path="/settimanale" element={<WeeklyCheckin />} />
        <Route path="/catalogo" element={<CatalogPage />} />
        <Route path="/allenamento" element={<TrainingHome />} />
        <Route path="/allenamento/seduta/:workoutId" element={<GymSession />} />
        <Route path="/allenamento/bonus/:workoutId" element={<BonusSession />} />
        <Route path="/allenamento/riepilogo/:workoutId" element={<WorkoutRecap />} />
        <Route path="/allenamento/storico" element={<MyWorkouts />} />
        <Route path="/allenamento/mese" element={<MonthReport />} />
        <Route path="/allenamento/giorni" element={<TrainingDays />} />
        <Route path="/allenamento/registro/:workoutId" element={<WorkoutLog />} />
        <Route path="/messaggi" element={<Conversations />} />
        <Route path="/messaggi/:linkId" element={<ChatRoute />} />
        <Route path="/notifiche" element={<NotificationsPage />} />
        <Route path="/community" element={<CommunityPage />} />
        <Route path="/alimentazione" element={<AthletePlan />} />
        <Route path="/alimentazione/pasto/:mealKey" element={<MealPage />} />
        <Route path="/orari" element={<DayTimes />} />
        <Route path="/avvio/questionario" element={<IntakePage />} />
        <Route path="/collegamenti" element={<ConnectionsPage />} />
        <Route path="/esporta" element={<ExportPage />} />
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
        {isProfessional && <Route path="/riepilogo" element={<DigestPage />} />}
        {isProfessional && <Route path="/comunicati" element={<AnnouncementsPage />} />}
        {isProfessional && <Route path="/settimana-atleti" element={<WeekGridPage />} />}
        {/* «Rivedi check-in» tolta (Nave 13/12): le notifiche sugli atleti sono già nella prima pagina. */}
        <Route path="/rivedi-checkin" element={<Navigate to="/" replace />} />
        {isProfessional && <Route path="/ricettario" element={<RecipeBookPage />} />}
        {profile?.is_master && <Route path="/gestione" element={<MasterConsole />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  // HashRouter: funziona su GitHub Pages senza regole di riscrittura lato server.
  return (
    <HashRouter>
      <AuthProvider>
        <AssistProvider>
          <BrandProvider>
            <Routed />
          </BrandProvider>
        </AssistProvider>
      </AuthProvider>
    </HashRouter>
  );
}
