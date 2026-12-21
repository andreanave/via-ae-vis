import { Apple, BookOpen, CalendarDays, CalendarRange, Dumbbell, FileSpreadsheet, ListChecks, Megaphone, MessageCircle, ShieldCheck, Users, UsersRound } from "lucide-react";

// Voci della console, divise per lavoro da fare. count: quale contatore mostrare ("chat" | "notifiche").
// tab: nel telefono la voce sta anche nella barra in basso.
export const COACH_NAV = [
  { label: "Lavoro", items: [
    { to: "/", label: "Atleti", icon: Users, end: true, tab: true, words: "home elenco oggi" },
    { to: "/agenda", label: "Agenda", icon: CalendarDays, tab: true, words: "appuntamenti attività promemoria calendario" },
    { to: "/settimana-atleti", label: "Settimana", icon: CalendarRange, tab: true, words: "griglia solleciti indietro" },
    { to: "/riepilogo", label: "Riepilogo", icon: ListChecks, words: "variazioni fuori piano" },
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
];

export function proNavFor({ isMaster = false, viewAs = null } = {}) {
  if (!isMaster || viewAs) return COACH_NAV;
  return [...COACH_NAV, { label: "Piattaforma", items: [{ to: "/gestione", label: "Gestione", icon: ShieldCheck, words: "master studi persone" }] }];
}

export const flatNav = groups => groups.flatMap(g => g.items);
// Schermate principali: solo qui, sul telefono, c'è la barra in basso (nella scheda di un atleta e nelle chat no).
export const isProRoot = (groups, pathname) => pathname === "/notifiche" || flatNav(groups).some(i => i.to === pathname);
