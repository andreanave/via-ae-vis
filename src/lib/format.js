import { linkBase } from "./address.js";

// Titoli davanti al nome ("Dott. Ruggero Fattore"): non contano per le iniziali né per il nome con cui salutare.
const TITLE = /^(dott|dott\.ssa|dottssa|dr|dr\.ssa|prof|prof\.ssa|ing|avv|sig|sig\.ra)\.?$/i;
const nameParts = name => (name || "").trim().split(/\s+/).filter(Boolean);
const withoutTitles = name => { const parts = nameParts(name); const rest = parts.filter(p => !TITLE.test(p)); return rest.length ? rest : parts; };

export const initials = name =>
  withoutTitles(name || "?").map(p => p[0]).join("").slice(0, 2).toUpperCase() || "?";

// Come chiamare la persona nell'app: il soprannome se c'è («Nave»), altrimenti il primo nome senza titolo.
export const callName = (fullName, nickname) => (nickname || "").trim() || withoutTitles(fullName)[0] || "";

// Nome completo con il soprannome accanto, per gli elenchi del coach: "Andrea Navetta «Nave»".
export const nameWithNickname = (fullName, nickname) => {
  const nick = (nickname || "").trim();
  return nick && nick !== (fullName || "").trim() ? `${fullName || ""} «${nick}»`.trim() : (fullName || "");
};

const dayFmt = new Intl.DateTimeFormat("it-IT", { weekday: "short", day: "numeric", month: "short" });
export const formatDay = iso => (iso ? dayFmt.format(new Date(`${iso}T12:00:00`)) : "");

export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const MODULE_LABELS = { training: "Allenamento", nutrition: "Alimentazione", checkin: "Check-in" };

// Link senza "#": i client di posta e i redirect di Supabase a volte perdono la parte dopo il cancelletto.
// `address`: indirizzo dello studio della persona a cui va il link (src/lib/address.js).
export const appUrl = (params = {}, address) => {
  const q = new URLSearchParams(params).toString();
  return `${linkBase(address, { here: `${window.location.origin}${import.meta.env.BASE_URL}` })}${q ? `?${q}` : ""}`;
};
export const inviteLink = (token, address) => appUrl({ invito: token }, address);
export const claimLink = (token, address) => appUrl({ attiva: token }, address);
