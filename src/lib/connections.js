// Collegamenti esterni: indirizzi delle edge functions e link per i calendari.
import { SUPABASE_URL } from "../config/supabase.js";

export const FUNCTIONS_URL = `${SUPABASE_URL}/functions/v1`;

export const calendarUrl = token => `${FUNCTIONS_URL}/calendario?t=${token}`;
export const webcalUrl = token => calendarUrl(token).replace(/^https?:/, "webcal:");
// Google Calendar apre la schermata "Aggiungi calendario" con l'indirizzo già scritto.
export const googleCalendarUrl = token => `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcalUrl(token))}`;

// Collegamento con le app salute spento (Nave 6/12): si vede solo per disattivare una chiave già creata.
export const HEALTH_ENABLED = false;
export const healthUrl = token => `${FUNCTIONS_URL}/salute?t=${token}`;

export const telegramStartUrl = (bot, code) => `https://t.me/${bot}?start=${code}`;
// Apre la scelta del gruppo, aggiunge il bot come amministratore (serve per leggere i messaggi) e manda il codice da solo.
export const telegramGroupUrl = (bot, code) => `https://t.me/${bot}?startgroup=${code}&admin=pin_messages`;

export const HEALTH_LABELS = {
  steps: { label: "Passi", unit: "" },
  weight: { label: "Peso", unit: "kg" },
  sleep_hours: { label: "Sonno", unit: "h" },
  resting_hr: { label: "Battito a riposo", unit: "bpm" },
  hrv: { label: "Variabilità cardiaca", unit: "ms" },
  active_kcal: { label: "Calorie attive", unit: "kcal" },
};

export const SOURCE_LABELS = { apple_health: "Apple Salute", health_connect: "Health Connect", comandi: "Comandi rapidi" };
