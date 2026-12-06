// Normalizza i dati che arrivano dalle app salute del telefono in campioni { metric, value, at, day, source }.
// JavaScript semplice: lo usa l'edge function "salute" (Deno) e lo provano i test (vitest).
// Formati accettati:
//  1. Semplice (Comandi rapidi di iPhone, gratis, o prove a mano):
//     { "steps": 8123, "weight": 81.2, "sleep_hours": 7.5, "date": "2026-12-05" }
//     oppure { "samples": [{ "metric": "steps", "value": 8123, "at": "2026-12-05T20:00:00+01:00" }] }
//  2. Health Auto Export (iPhone, Apple Salute): { "data": { "metrics": [{ "name": "step_count", "units": "count", "data": [{ "date": "2026-12-05 00:00:00 +0100", "qty": 8123 }] }] } }
//  3. Health Connect Webhook (Android): { "steps": [{ "count": 812, "start_time": "...", "end_time": "..." }], "weight": [{ "kilograms": 81.2, "time": "..." }], ... }

export const METRICS = ["steps", "weight", "sleep_hours", "resting_hr", "hrv", "active_kcal"];
const TZ = "Europe/Rome";

// "2026-12-05 07:10:00 +0100" (Health Auto Export) -> "2026-12-05T07:10:00+01:00"
export function toIso(s) {
  if (s == null) return null;
  if (typeof s === "number") return new Date(s * (s < 1e12 ? 1000 : 1)).toISOString();
  const t = String(s).trim();
  const m = t.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)\s*([+-])(\d{2}):?(\d{2})$/);
  if (m) return `${m[1]}T${m[2].length === 5 ? m[2] + ":00" : m[2]}${m[3]}${m[4]}:${m[5]}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return `${t}T00:00:00${romeOffset(t)}`;
  if (Number.isNaN(Date.parse(t))) return null;
  return t;
}

function romeOffset(day) {
  const d = new Date(`${day}T12:00:00Z`);
  const part = new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "longOffset" }).formatToParts(d).find(p => p.type === "timeZoneName");
  const o = part?.value.replace("GMT", "") || "+01:00";
  return o === "" ? "+00:00" : o;
}

// Giorno locale del campione: quello scritto nel timestamp se ha un fuso, altrimenti il giorno a Roma.
export function dayOf(iso) {
  if (!iso) return null;
  if (/^\d{4}-\d{2}-\d{2}T[^Z]*[+-]\d{2}:\d{2}$/.test(iso)) return iso.slice(0, 10);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("sv-SE", { timeZone: TZ }).format(d);
}

const num = v => (v == null || v === "" ? null : Number(v));
const sample = (metric, value, at, source) => {
  const iso = toIso(at);
  const v = num(value);
  if (!METRICS.includes(metric) || iso == null || v == null || !Number.isFinite(v)) return null;
  return { metric, value: v, at: iso, day: dayOf(iso), source };
};

const HAE = {
  step_count: "steps",
  weight_body_mass: "weight",
  resting_heart_rate: "resting_hr",
  heart_rate_variability: "hrv",
  active_energy: "active_kcal",
  sleep_analysis: "sleep_hours",
};

function fromHealthAutoExport(payload) {
  const out = [];
  for (const m of payload.data?.metrics || []) {
    const metric = HAE[m.name];
    if (!metric) continue;
    const units = String(m.units || "").toLowerCase();
    for (const p of m.data || []) {
      if (metric === "sleep_hours") {
        // Sonno aggregato: ore totali (totalSleep, oppure asleep nelle versioni vecchie), giorno = risveglio.
        const hours = num(p.totalSleep ?? p.asleep ?? p.qty);
        out.push(sample(metric, hours, p.sleepEnd || p.date, "apple_health"));
        continue;
      }
      let v = num(p.qty ?? p.Avg ?? p.avg);
      if (v == null) continue;
      if (metric === "weight" && units === "lb") v = Math.round(v * 0.45359237 * 10) / 10;
      if (metric === "active_kcal" && units === "kj") v = Math.round(v / 4.184);
      out.push(sample(metric, v, p.date, "apple_health"));
    }
  }
  return out;
}

function fromHealthConnect(payload) {
  const src = "health_connect";
  const list = k => (Array.isArray(payload[k]) ? payload[k] : []);
  return [
    ...list("steps").map(r => sample("steps", r.count, r.start_time || r.time, src)),
    ...list("weight").map(r => sample("weight", r.kilograms, r.time, src)),
    ...list("sleep").map(r => sample("sleep_hours", num(r.duration_seconds) / 3600, r.session_end_time || r.end_time, src)),
    ...list("resting_heart_rate").map(r => sample("resting_hr", r.bpm, r.time, src)),
    ...list("heart_rate_variability").map(r => sample("hrv", r.rmssd_millis ?? r.avg, r.time, src)),
    ...list("active_calories").map(r => sample("active_kcal", r.calories, r.start_time || r.time, src)),
  ];
}

function fromSimple(payload) {
  const src = String(payload.source || "comandi").slice(0, 40);
  if (Array.isArray(payload.samples)) {
    return payload.samples.map(s => sample(s.metric, s.value, s.at || s.date || s.day || payload.date, String(s.source || src).slice(0, 40)));
  }
  // Valori del giorno: un campione per metrica, alle 00:00 del giorno (reinviare lo stesso giorno lo aggiorna).
  const day = String(payload.date || payload.day || "").slice(0, 10) || dayOf(new Date().toISOString());
  return METRICS.filter(k => payload[k] != null && payload[k] !== "").map(k => sample(k, looseNumber(k, payload[k]), day, src));
}

// Comandi rapidi di iPhone a volte mandano il valore come testo con unità e virgola ("81,2 kg", "8.123 passi").
export function looseNumber(metric, v) {
  if (typeof v === "number") return v;
  const t = String(v).match(/-?\d[\d.,]*/)?.[0];
  if (!t) return null;
  if (metric === "steps") return Number(t.split(/[.,]/)[0].length <= 3 && /^\d{1,3}([.,]\d{3})+$/.test(t) ? t.replace(/[.,]/g, "") : t.replace(",", "."));
  return Number(t.includes(",") && t.includes(".") ? t.replace(/\./g, "").replace(",", ".") : t.replace(",", "."));
}

export function normalizeHealth(payload) {
  if (Array.isArray(payload)) payload = { samples: payload };
  if (!payload || typeof payload !== "object") return [];
  let out;
  if (payload.data && Array.isArray(payload.data.metrics)) out = fromHealthAutoExport(payload);
  else if (["steps", "weight", "sleep", "resting_heart_rate", "heart_rate_variability", "active_calories"].some(k => Array.isArray(payload[k]))) out = fromHealthConnect(payload);
  else out = fromSimple(payload);
  return out.filter(s => s && s.day);
}
