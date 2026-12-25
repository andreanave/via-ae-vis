import { Activity, Apple, BellRing, BookOpen, Building2, CalendarDays, CalendarRange, Dumbbell, FileSpreadsheet, History, LayoutDashboard, Library, ListChecks, Megaphone, MessageCircle, ReceiptEuro, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, UserPlus, Users, UsersRound } from "lucide-react";

// Schermate del coach: ognuna è descritta una volta sola, i due menu qui sotto le mettono in ordine.
const COACH = {
  atleti: { to: "/", label: "Atleti", icon: Users, end: true, tab: true, words: "home elenco oggi" },
  agenda: { to: "/agenda", label: "Agenda", icon: CalendarDays, tab: true, words: "appuntamenti attività promemoria calendario" },
  settimana: { to: "/settimana-atleti", label: "Settimana", icon: CalendarRange, tab: true, words: "griglia solleciti indietro" },
  riepilogo: { to: "/riepilogo", label: "Riepilogo", icon: ListChecks, words: "variazioni fuori piano" },
  quote: { to: "/quote", label: "Quote", icon: ReceiptEuro, words: "pagamenti scadenze soldi abbonamenti" },
  chiedi: { to: "/chiedi", label: "Chiedi ai dati", icon: Sparkles, words: "ia cerca confronta domanda" },
  chat: { to: "/messaggi", label: "Chat", icon: MessageCircle, count: "chat", tab: true, words: "messaggi conversazioni" },
  comunicati: { to: "/comunicati", label: "Comunicati", icon: Megaphone, words: "avviso a tutti gruppi" },
  community: { to: "/community", label: "Community", icon: UsersRound, words: "bacheca sondaggi risultati" },
  esercizi: { to: "/esercizi", label: "Esercizi", icon: Dumbbell, words: "catalogo palestra video" },
  alimenti: { to: "/catalogo", label: "Alimenti", icon: Apple, words: "catalogo cibo macro" },
  ricette: { to: "/ricettario", label: "Ricette", icon: BookOpen, words: "ricettario" },
  esporta: { to: "/esporta", label: "Esporta", icon: FileSpreadsheet, words: "excel dati" },
  metodo: { to: "/metodo", label: "Il mio metodo", icon: SlidersHorizontal, words: "colori aspetto allenamento alimentazione impostazioni" },
};

// count: quale contatore mostrare ("chat" | "notifiche"). tab: sul telefono la voce sta anche nella barra in basso.
// pages: schermate che stanno sotto la voce, [{ to, label, icon, words }]. Nel menu non si vedono, ma la voce resta
// accesa quando ci si è dentro e la ricerca rapida le trova.
// first: nome e icona della schermata della voce stessa, quando la voce ne raccoglie più d'una; in quel caso le
// schermate diventano linguette in cima alla pagina (PageTabs). under: indirizzi di dettaglio che la tengono accesa.
const voice = (label, icon, [own, ...pages], more) => ({ ...own, label, icon, first: { label: own.label, icon: own.icon }, pages, ...more });

// Computer e tablet (Nave 24/12: «tutti menu, funzioni e sotto funzioni possono essere migliorate»): sei voci invece di
// quattordici, le altre schermate sono linguette.
export const COACH_NAV = [
  { label: "Sezioni", bare: true, items: [
    voice("Atleti", Users, [{ ...COACH.atleti, label: "Elenco atleti" }, COACH.settimana, COACH.riepilogo, COACH.chiedi], { under: ["/atleti"] }),
    COACH.agenda,
    voice("Messaggi", MessageCircle, [COACH.chat, COACH.comunicati, COACH.community]),
    COACH.quote,
    voice("Archivio", Library, [COACH.esercizi, COACH.alimenti, COACH.ricette]),
    voice("Studio", SlidersHorizontal, [COACH.metodo, COACH.esporta]),
  ] },
];

// Telefono: il menu a comparsa mostra tutte le schermate, divise per lavoro da fare, senza passaggi in più.
export const COACH_PHONE_NAV = [
  { label: "Lavoro", items: [COACH.atleti, COACH.agenda, COACH.settimana, COACH.riepilogo, COACH.quote, COACH.chiedi] },
  { label: "Messaggi", items: [COACH.chat, COACH.comunicati, COACH.community] },
  { label: "Archivio", items: [COACH.esercizi, COACH.alimenti, COACH.ricette, COACH.esporta] },
  { label: "Studio", items: [COACH.metodo] },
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
// Menu a comparsa e barra in basso del telefono.
export const phoneNavFor = who => { const nav = proNavFor(who); return nav === COACH_NAV ? COACH_PHONE_NAV : nav; };

export const flatNav = groups => groups.flatMap(g => g.items);
// Voci e schermate sotto le voci: per la ricerca rapida. Una voce che raccoglie schermate si cerca col nome della sua.
export const flatPages = groups => flatNav(groups).flatMap(i => [i.first ? { ...i, ...i.first, words: `${i.label} ${i.words}` } : i, ...(i.pages || [])]);
const within = (to, pathname) => pathname === to || pathname.startsWith(`${to}/`);
// La voce da tenere accesa: la sua schermata (anche il dettaglio, senza end) o una di quelle sotto.
export const navActive = (item, pathname) => (item.end ? pathname === item.to : within(item.to, pathname))
  || (item.under || []).some(to => within(to, pathname))
  || (item.pages || []).some(p => within(p.to.split("?")[0], pathname));
// Linguette in cima alla pagina: le schermate della voce aperta, se ne raccoglie più d'una. Nei dettagli (/atleti/1) no.
export const pageTabs = (groups, pathname) => {
  const item = flatNav(groups).find(i => i.first && navActive(i, pathname));
  if (!item) return null;
  const tabs = [{ ...item, ...item.first, pages: undefined, under: undefined }, ...item.pages];
  return tabs.some(t => navActive(t, pathname)) ? { label: item.label, tabs } : null;
};
// Schermate principali: solo qui, sul telefono, c'è la barra in basso (nella scheda di un atleta e nelle chat no).
export const isProRoot = (groups, pathname) => pathname === "/notifiche" || flatPages(groups).some(i => i.to === pathname);
