import { Activity, Apple, BellRing, BookOpen, Building2, CalendarDays, CalendarRange, Dumbbell, FileSpreadsheet, History, LayoutDashboard, Library, ListChecks, Megaphone, MessageCircle, ReceiptEuro, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, UserPlus, Users, UsersRound } from "lucide-react";

// Voci della console, divise per lavoro da fare. count: quale contatore mostrare ("chat" | "notifiche").
// tab: nel telefono la voce sta anche nella barra in basso.
// pages: schermate che stanno sotto la voce, [{ to, label, icon, words }]. Nel menu non si vedono, ma la voce resta
// accesa quando ci si è dentro e la ricerca rapida le trova.
export const COACH_NAV = [
  { label: "Lavoro", items: [
    { to: "/", label: "Atleti", icon: Users, end: true, tab: true, words: "home elenco oggi" },
    { to: "/agenda", label: "Agenda", icon: CalendarDays, tab: true, words: "appuntamenti attività promemoria calendario" },
    { to: "/settimana-atleti", label: "Settimana", icon: CalendarRange, tab: true, words: "griglia solleciti indietro" },
    { to: "/riepilogo", label: "Riepilogo", icon: ListChecks, words: "variazioni fuori piano" },
    { to: "/quote", label: "Quote", icon: ReceiptEuro, words: "pagamenti scadenze soldi abbonamenti" },
    { to: "/chiedi", label: "Chiedi ai dati", icon: Sparkles, words: "ia cerca confronta domanda" },
  ] },
  { label: "Messaggi", items: [
    { to: "/messaggi", label: "Chat", icon: MessageCircle, count: "chat", tab: true, words: "messaggi conversazioni" },
    { to: "/comunicati", label: "Comunicati", icon: Megaphone, words: "avviso a tutti gruppi" },
    { to: "/community", label: "Community", icon: UsersRound, words: "bacheca sondaggi risultati" },
  ] },
  { label: "Archivio", items: [
    { to: "/esercizi", label: "Esercizi", icon: Dumbbell, words: "catalogo palestra video" },
    { to: "/catalogo", label: "Alimenti", icon: Apple, words: "catalogo cibo macro" },
    { to: "/ricettario", label: "Ricette", icon: BookOpen, words: "ricettario" },
    { to: "/esporta", label: "Esporta", icon: FileSpreadsheet, words: "excel dati" },
  ] },
  { label: "Studio", items: [
    { to: "/metodo", label: "Il mio metodo", icon: SlidersHorizontal, words: "colori aspetto allenamento alimentazione impostazioni" },
  ] },
];

// Super amministratore: gestisce la piattaforma e non segue atleti (Nave 5/12), quindi ha solo il suo menu.
// Cinque voci (Nave 24/12: «troppo elaborata e piena di pulsanti e menu»): quello che si usa di rado sta in Piattaforma.
// Le schermate del coach le apre con «Vedi come».
export const PLATFORM_PAGES = [
  { to: "/gestione/controlli", label: "Controlli", icon: ShieldCheck, words: "anomalie errori problemi sistemare verificare doppioni", text: "Cose che non tornano, con la correzione pronta" },
  { to: "/gestione/avvisi", label: "Avvisi", icon: BellRing, words: "comunicazione a tutti manutenzione", text: "Un messaggio a tutti, ai coach o agli atleti" },
  { to: "/gestione/ia", label: "IA", icon: Sparkles, words: "intelligenza artificiale limiti consumi", text: "Chi può usarla, limiti e consumi" },
  { to: "/gestione/contenuti", label: "Contenuti", icon: Library, words: "alimenti esercizi ricette palestre catalogo", text: "Alimenti da verificare, esercizi, ricette e palestre" },
  { to: "/gestione/sistema", label: "Stato", icon: Activity, words: "collegamenti telegram push spazio lavori programmati", text: "Notifiche, collegamenti, spazio e lavori automatici" },
  { to: "/gestione/registro", label: "Registro", icon: History, words: "storico operazioni", text: "Tutte le operazioni fatte da qui" },
];
export const MASTER_NAV = [
  { label: "Gestione", items: [
    { to: "/gestione", label: "Panoramica", icon: LayoutDashboard, end: true, tab: true, words: "home inizio da sistemare numeri" },
    { to: "/gestione/persone", label: "Persone", icon: Users, tab: true, words: "atleti coach account ruoli sospendi",
      pages: [{ to: "/gestione/inviti", label: "Inviti", icon: UserPlus, words: "invita nuovo link scaduto" }] },
    { to: "/gestione/studi", label: "Studi", icon: Building2, tab: true, words: "palestre marchi loghi colori" },
    { to: "/gestione/quote", label: "Quote", icon: ReceiptEuro, tab: true, words: "pagamenti scadenze soldi abbonamenti" },
    { to: "/gestione/piattaforma", label: "Piattaforma", icon: Settings2, tab: true, words: "sistema impostazioni", pages: PLATFORM_PAGES },
  ] },
];

export const proNavFor = ({ isMaster = false, viewAs = null } = {}) => (isMaster && !viewAs ? MASTER_NAV : COACH_NAV);

export const flatNav = groups => groups.flatMap(g => g.items);
// Voci e schermate sotto le voci: per la ricerca rapida.
export const flatPages = groups => flatNav(groups).flatMap(i => [i, ...(i.pages || [])]);
const within = (to, pathname) => pathname === to || pathname.startsWith(`${to}/`);
// La voce da tenere accesa: la sua schermata (anche il dettaglio, senza end) o una di quelle sotto.
export const navActive = (item, pathname) => (item.end ? pathname === item.to : within(item.to, pathname))
  || (item.pages || []).some(p => within(p.to.split("?")[0], pathname));
// Schermate principali: solo qui, sul telefono, c'è la barra in basso (nella scheda di un atleta e nelle chat no).
export const isProRoot = (groups, pathname) => pathname === "/notifiche" || flatPages(groups).some(i => i.to === pathname);
