// Categorie delle notifiche: le stesse di notify_category nel database (tests/notifiche2412.test.js controlla che coincidano).
import { Apple, BellRing, CalendarDays, ClipboardCheck, ClipboardList, Dumbbell, Megaphone, MessageCircle, Pill, ReceiptEuro, UsersRound } from "lucide-react";

export function categoryOf({ kind, link = "" }) {
  if (kind === "message") return "messaggi";
  if (kind === "weekly_confirmed" || kind === "checkin_comment") return "checkin";
  if (kind === "meal_note") return "pasti";
  if (kind === "program_active") return "piani";
  if (kind === "appointment") return "appuntamenti";
  if (kind === "community") return "bacheca";
  if (kind === "reminder" && String(link).startsWith("/quote")) return "quote";
  if (kind === "reminder" || kind === "digest") return "promemoria";
  return "sistema";
}

export const CATEGORY_ICONS = {
  messaggi: MessageCircle, checkin: ClipboardCheck, pasti: Apple, piani: Dumbbell, appuntamenti: CalendarDays, bacheca: UsersRound,
  quote: ReceiptEuro, promemoria: ClipboardList, sistema: Megaphone, integratori: Pill, altro: BellRing,
};

// Cosa può scegliere ciascuno. module: la voce c'è solo se il coach ha attivato quella parte.
export const ATHLETE_CATEGORIES = [
  { key: "messaggi", coach: true, label: "Messaggi", hint: "Chat e comunicati del coach" },
  { key: "checkin", coach: true, label: "Commenti ai check-in", hint: "Quando il coach ti risponde" },
  { key: "integratori", label: "Integratori", hint: "All'ora in cui li prendi", module: "nutrition" },
  { key: "piani", coach: true, label: "Scheda nuova", hint: "Quando il coach la attiva", module: "training" },
  { key: "appuntamenti", coach: true, label: "Appuntamenti", hint: "Nuovi, spostati e promemoria" },
  { key: "bacheca", coach: true, label: "Bacheca", hint: "Post e commenti dello studio" },
];
export const COACH_CATEGORIES = [
  { key: "messaggi", label: "Messaggi", hint: "Le chat dei tuoi atleti" },
  { key: "checkin", label: "Check-in", hint: "Settimanali inviati e risposte" },
  { key: "pasti", label: "Note sui pasti", hint: "Fuori piano e note degli atleti" },
  { key: "appuntamenti", label: "Appuntamenti", hint: "Promemoria dell'agenda" },
  { key: "quote", label: "Quote", hint: "Scadute o in scadenza" },
  { key: "bacheca", label: "Bacheca", hint: "Post e commenti dello studio" },
];

const dayKey = d => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
// Elenco diviso per giorno: Oggi, Ieri, poi la data.
export function groupByDay(items, now = new Date()) {
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const out = [];
  for (const n of items || []) {
    const d = new Date(n.created_at);
    const k = dayKey(d);
    if (out[out.length - 1]?.key !== k) {
      const label = k === dayKey(now) ? "Oggi" : k === dayKey(yesterday) ? "Ieri"
        : d.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
      out.push({ key: k, label, items: [] });
    }
    out[out.length - 1].items.push(n);
  }
  return out;
}
