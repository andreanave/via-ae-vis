// Date e ore della chat e della bacheca, in italiano.
export const timeOf = iso => new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
export const whenOf = iso => new Date(iso).toLocaleString("it-IT", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(/\./g, "");
export const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
const daysAgo = iso => Math.round((new Date(new Date().toDateString()) - new Date(new Date(iso).toDateString())) / 86400000);
// Solo il giorno, per le pillole al centro: «Oggi», «Ieri», «lunedì 7 dicembre».
export function dayPill(iso) {
  const days = daysAgo(iso);
  if (days === 0) return "Oggi";
  if (days === 1) return "Ieri";
  return new Date(iso).toLocaleDateString("it-IT", { weekday: days < 7 ? "long" : "short", day: "numeric", month: "long", ...(days > 300 ? { year: "numeric" } : {}) });
}
// «Oggi 14:41», «Ieri 18:57», «lun 7 dic 14:41».
export function stampLabel(iso) {
  const days = daysAgo(iso);
  const day = days === 0 ? "Oggi" : days === 1 ? "Ieri" : new Date(iso).toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short", ...(days > 300 ? { year: "numeric" } : {}) }).replace(/\./g, "");
  return `${day} ${timeOf(iso)}`;
}
// Quanto tempo fa, per post e commenti: «ora», «5 min», «3 h», «ieri», «12 dic».
export function agoLabel(iso) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "ora";
  if (mins < 60) return `${mins} min`;
  const days = daysAgo(iso);
  if (days === 0) return `${Math.floor(mins / 60)} h`;
  if (days === 1) return `ieri ${timeOf(iso)}`;
  return new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "short", ...(days > 300 ? { year: "numeric" } : {}) }).replace(/\./g, "");
}
// Valore per <input type="datetime-local"> nell'ora locale.
export const localInput = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
export const tomorrowAt8 = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); return localInput(d); };
// Da campo data-ora a ISO; null se non è almeno un minuto nel futuro.
export const futureIso = value => { const d = new Date(value); return d.getTime() > Date.now() + 60000 ? d.toISOString() : null; };
