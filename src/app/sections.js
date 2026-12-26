import { ShieldCheck, Apple, Bell, Download, BookOpen, ChartLine, ClipboardList, Clock, CookingPot, Dumbbell, History, House, Link2, ListOrdered, MessageCircle, UsersRound, UtensilsCrossed, CalendarRange, CalendarCog, KeyRound, PartyPopper, SlidersHorizontal, Sparkles } from "lucide-react";
import DashboardIcon from "../ui/icons/DashboardIcon.jsx";
import { isAlone, isSolo, ownsModule } from "../lib/soloState.js";

// Tutte le schermate dell'atleta, raggruppate sotto la scheda della barra a cui appartengono (Nave 10/12:
// "certe schermate sono difficili da raggiungere"). Le usa il menu (cerchio in alto) e la pressione lunga
// su un'icona della barra. module: la sezione c'è solo se il coach l'ha attivata.
export const ATHLETE_SECTIONS = [
  { tab: "/", label: "Oggi", icon: House, pages: [
    { to: "/", label: "Oggi", icon: House },
    { to: "/report", label: "Report", hint: "Check-in di mattina, sera e settimana", icon: ClipboardList },
    { to: "/chiedi", label: "Chiedi", hint: "Dieta, alimenti, allenamenti e dati a parole", icon: Sparkles },
  ] },
  { tab: "/dashboard", label: "Dashboard", icon: DashboardIcon, pages: [
    { to: "/dashboard", label: "Dashboard", icon: DashboardIcon },
    { to: "/andamento", label: "Andamento", hint: "Come cambiano i tuoi dati nel tempo", icon: ChartLine },
    // Riordino 12/12: i numeri stanno tutti nella Dashboard.
    { to: "/settimana", label: "Valori della settimana", hint: "Medie e totali dei sette giorni", icon: CalendarRange },
    { to: "/anno", label: "Il tuo anno", hint: "Il riepilogo da sfogliare e condividere", icon: PartyPopper },
  ] },
  { tab: "/allenamento", label: "Allenamento", icon: Dumbbell, module: "training", pages: [
    { to: "/allenamento", label: "Allenamento", icon: Dumbbell },
    { to: "/allenamento/storico", label: "Le mie sedute", icon: History },
    { to: "/allenamento/storico?vista=esercizi", label: "I miei esercizi", hint: "Storico e record per esercizio", icon: ListOrdered },
    { to: "/allenamento/mese", label: "Report del mese", hint: "Allenamenti, volume e giorni del mese", icon: CalendarRange },
  ] },
  { tab: "/alimentazione", label: "Nutrizione", icon: UtensilsCrossed, module: "nutrition", pages: [
    { to: "/alimentazione", label: "Il tuo piano", icon: UtensilsCrossed },
    { to: "/cucina", label: "Spesa e meal prep", icon: CookingPot },
    { to: "/cucina/ricette", label: "Ricette", icon: BookOpen },
    { to: "/catalogo", label: "Alimenti", hint: "Cerca o scansiona un prodotto", icon: Apple },
  ] },
  { tab: "/messaggi", label: "Chat", icon: MessageCircle, pages: [
    { to: "/messaggi", label: "Chat", icon: MessageCircle },
    { to: "/community", label: "Community", icon: UsersRound },
    { to: "/notifiche", label: "Notifiche", icon: Bell },
  ] },
];

// Menu del cerchio = solo configurazione (Nave 12/12: "più la parte di configurazione, non un menu di
// scorrimento tra le pagine"). Orari e giorni di allenamento stanno solo qui, non più anche tra le sezioni.
export const SETTINGS_PAGES = [
  { to: "/orari", group: "giornata", label: "Orari della giornata", hint: "Sveglia, pasti, allenamento e orari diversi", icon: Clock, athleteOnly: true },
  { to: "/notifiche/impostazioni", group: "avvisi", label: "Notifiche", hint: "Cosa ti avvisa, quando e su quale dispositivo", icon: Bell },
  { to: "/collegamenti", group: "avvisi", label: "Collegamenti", hint: "Telegram, Google Calendar e calendario del telefono", icon: Link2 },
  // Nave 11/12: anche dalle impostazioni, se il coach ha sbagliato i giorni.
  { to: "/allenamento/giorni", group: "giornata", label: "Giorni di allenamento", hint: "Correggi i giorni della settimana", icon: CalendarCog, module: "training" },
  // Nave 11/12: GDPR prima degli atleti veri, ed export in Excel di sedute, check-in e piani.
  { to: "/esporta", group: "account", label: "Esporta i tuoi dati", hint: "Sedute, check-in e piani in Excel", icon: Download },
  { to: "/accesso", group: "account", label: "E-mail e password", hint: "Con cosa entri e cambio della password", icon: KeyRound },
  { to: "/ia", group: "account", label: "Intelligenza artificiale", hint: "Scegli se il coach può farsi riassumere la settimana", icon: Sparkles },
  { to: "/report/domande", group: "giornata", label: "Domande del report", hint: "Cosa segnare ogni giorno e a fine settimana", icon: ListOrdered, owns: "checkin" },
  { to: "/autonomia", group: "account", label: "Chi mi segue e i miei dati", hint: "Coach, permessi ed eliminazione dell'account", icon: UsersRound, solo: true },
  { to: "/privacy", group: "account", label: "Privacy", hint: "Chi tratta i tuoi dati, consenso e cancellazione", icon: ShieldCheck, athleteOnly: true, notSolo: true },
  { to: "/configura", group: "studio", label: "Configura lo studio", hint: "Aspetto, regole e questionario, passo per passo", icon: SlidersHorizontal, coachOnly: true },
];

// Impostazioni a gruppi (24/12): prima erano un elenco solo di otto voci. Una voce senza group finisce in «Account e dati».
export const SETTINGS_GROUPS = [
  { id: "giornata", label: "La tua giornata" },
  { id: "avvisi", label: "Avvisi e collegamenti" },
  { id: "studio", label: "Studio" },
  { id: "account", label: "Account e dati" },
];
export function settingsGroups({ athlete = true, training = false, master = false, solo = isSolo(), alone = isAlone(), owns = ownsModule } = {}) {
  const known = new Set(SETTINGS_GROUPS.map(g => g.id));
  const pages = SETTINGS_PAGES.filter(pg => (athlete ? !pg.coachOnly : !pg.athleteOnly && (!pg.coachOnly || !master)) && (pg.module !== "training" || training)
    && (!pg.solo || (athlete && solo)) && !(pg.notSolo && solo) && (!pg.owns || (athlete && owns(pg.owns))) && !(alone && pg.to === "/ia"));
  return SETTINGS_GROUPS
    .map(g => ({ ...g, pages: pages.filter(pg => (known.has(pg.group) ? pg.group : "account") === g.id) }))
    .filter(g => g.pages.length);
}

// Senza coach (alone) la chat e la community non esistono: le notifiche restano nella campanella.
const TRAINING_OWN = [{ to: "/allenamento/scheda", label: "La mia scheda", hint: "Scrivila, caricala da foto o cambiala", icon: ListOrdered }];
const NUTRITION_OWN = [{ to: "/alimentazione/piano", label: "La mia dieta", hint: "Carica il PDF e attiva il piano", icon: ClipboardList }];
const OWN = { training: TRAINING_OWN, nutrition: NUTRITION_OWN };
export const sectionsFor = (modules, { alone = isAlone(), owns = ownsModule } = {}) => ATHLETE_SECTIONS
  .filter(s => (!s.module || !modules || modules.has(s.module)) && !(alone && s.tab === "/messaggi"))
  .map(s => (s.module && owns(s.module) ? { ...s, pages: [s.pages[0], ...OWN[s.module], ...s.pages.slice(1)] } : s));

// A quale scheda della barra appartiene un indirizzo.
export function tabOf(p) {
  if (p.startsWith("/allenamento")) return "/allenamento";
  if (["/alimentazione", "/cucina", "/catalogo"].some(x => p.startsWith(x))) return "/alimentazione";
  if (["/messaggi", "/community", "/notifiche"].some(x => p.startsWith(x))) return "/messaggi";
  if (["/dashboard", "/andamento"].some(x => p.startsWith(x)) || p === "/settimana" || p === "/anno") return "/dashboard";
  if (p === "/" || ["/report", "/chiedi", "/orari", "/checkin", "/settimanale"].some(x => p.startsWith(x))) return "/";
  return null;
}

// Tipo di passaggio tra due schermate, per l'animazione in stile iOS: cambio di scheda (dissolvenza),
// avanti dentro la stessa scheda (entra da destra) o indietro (rientra da sinistra).
export function navKind(from, to, pop) {
  if (from === to) return null;
  const a = tabOf(from), b = tabOf(to);
  if (a && b && a !== b) return "tab";
  return pop ? "back" : "push";
}

// Seduta in corso, ricordata sul telefono: la scheda Allenamento riporta lì (Nave 10/12: "mantenere la sessione attiva").
const ACTIVE = id => `app.active-workout.${id}`;
export function readActiveWorkout(id, storage = globalThis.localStorage) {
  try { const v = storage.getItem(ACTIVE(id)); return v && v.startsWith("/allenamento/seduta/") ? v : null; } catch { return null; }
}
export function writeActiveWorkout(id, path, storage = globalThis.localStorage) {
  try { if (path) storage.setItem(ACTIVE(id), path); else storage.removeItem(ACTIVE(id)); } catch { /* */ }
}
