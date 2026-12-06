// Console del master: calcoli puri (niente database), così si provano nei test.

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (iso, now) => (iso ? Math.floor((now - new Date(iso).getTime()) / DAY) : null);

export const ROLE_LABEL = { athlete: "Atleta", professional: "Coach" };

// "oggi", "ieri", "3 giorni fa", "mai".
export function since(iso, now = Date.now()) {
  const d = daysAgo(iso, now);
  if (d === null) return "mai";
  if (d <= 0) return "oggi";
  if (d === 1) return "ieri";
  if (d < 30) return `${d} giorni fa`;
  const m = Math.floor(d / 30);
  return m === 1 ? "un mese fa" : `${m} mesi fa`;
}

// Rapporti attivi per persona: per un atleta i suoi coach, per un coach i suoi atleti.
export function linksOf(personId, links = []) {
  const active = links.filter(l => l.status === "active");
  return {
    asAthlete: active.filter(l => l.athlete_id === personId),
    asCoach: active.filter(l => l.professional_id === personId),
    ended: links.filter(l => l.status !== "active" && (l.athlete_id === personId || l.professional_id === personId)),
  };
}

// Studi di una persona (titolare o membro).
export const studiosOf = (personId, members = []) => members.filter(m => m.profile_id === personId);

// Filtri dell'elenco persone.
export const PEOPLE_FILTERS = [
  ["all", "Tutti"],
  ["athlete", "Atleti"],
  ["professional", "Coach"],
  ["unlinked", "Senza coach"],
  ["never", "Mai entrati"],
];

export function filterPeople(people = [], { query = "", filter = "all", links = [], selfId = null } = {}) {
  const q = query.trim().toLowerCase();
  const linked = new Set(links.filter(l => l.status === "active").map(l => l.athlete_id));
  return people.filter(p => {
    if (p.id === selfId) return false;
    if (q && !`${p.full_name || ""} ${p.email || ""}`.toLowerCase().includes(q)) return false;
    if (filter === "athlete" || filter === "professional") return p.role === filter;
    if (filter === "unlinked") return p.role === "athlete" && !linked.has(p.id);
    if (filter === "never") return !p.last_sign_in_at;
    return true;
  });
}

// Riassunto dei collegamenti di una persona, con lo stato di ciascuno.
// state: "ok" (funziona), "idle" (attivo ma fermo da giorni), "off" (non collegato).
export function connectionRows(c, now = Date.now()) {
  if (!c) return [];
  const idle = (iso, days) => (iso && daysAgo(iso, now) > days ? "idle" : "ok");
  return [
    { key: "push", label: "Notifiche push",
      state: c.push_devices ? idle(c.push_ok_at || null, 7) : "off",
      detail: c.push_devices
        ? `${c.push_devices} ${c.push_devices === 1 ? "dispositivo" : "dispositivi"} · ultima consegna ${since(c.push_ok_at, now)}`
        : "Nessun dispositivo iscritto" },
    { key: "telegram", label: "Telegram",
      state: c.telegram ? "ok" : "off",
      detail: c.telegram ? `${c.telegram_label || "Collegato"} · ultimo avviso ${since(c.telegram_used_at, now)}` : "Non collegato" },
    { key: "calendar", label: "Calendario",
      state: c.calendar ? idle(c.calendar_used_at, 3) : "off",
      detail: c.calendar ? `Ultima lettura del calendario ${since(c.calendar_used_at, now)}` : "Non collegato" },
    { key: "health", label: "App salute",
      state: c.health ? idle(c.health_last_sample, 3) : "off",
      detail: c.health ? `Ultimi dati ricevuti ${since(c.health_last_sample, now)}` : "Non collegata" },
  ];
}

// Cose da sistemare, dalla più urgente. Ogni voce dice cosa e dove intervenire.
export function attentionItems({ people = [], links = [], invites = [], members = [], system = null, now = Date.now() }) {
  const items = [];
  const linked = new Set(links.filter(l => l.status === "active").map(l => l.athlete_id));
  const inStudio = new Set(members.map(m => m.profile_id));
  if (system) {
    const cron = system.cron;
    if (!cron || cron.active === false) items.push({ level: "high", section: "collegamenti", text: "L'invio automatico degli avvisi non è attivo" });
    else if (cron.last_status && cron.last_status !== "succeeded") items.push({ level: "high", section: "collegamenti", text: "L'ultimo invio automatico degli avvisi non è riuscito" });
    const late = (system.alerts_late || 0) + (system.supplements_late || 0) + (system.rest_late || 0);
    if (late) items.push({ level: "high", section: "collegamenti", text: `${late} ${late === 1 ? "avviso in ritardo" : "avvisi in ritardo"} nella coda` });
  }
  const unlinked = people.filter(p => p.role === "athlete" && !p.is_master && !linked.has(p.id));
  if (unlinked.length) items.push({ level: "mid", section: "persone", filter: "unlinked",
    text: unlinked.length === 1 ? `${unlinked[0].full_name || "Un atleta"} non ha un coach` : `${unlinked.length} atleti senza coach` });
  const expired = invites.filter(i => !i.accepted_at && new Date(i.expires_at).getTime() <= now);
  if (expired.length) items.push({ level: "mid", section: "persone", text: `${expired.length} ${expired.length === 1 ? "invito scaduto" : "inviti scaduti"} da rinnovare o togliere` });
  const coachesOut = people.filter(p => p.role === "professional" && !p.is_master && !inStudio.has(p.id));
  if (coachesOut.length) items.push({ level: "low", section: "studi",
    text: coachesOut.length === 1 ? `${coachesOut[0].full_name || "Un coach"} non è in nessuno studio` : `${coachesOut.length} coach fuori da ogni studio` });
  const never = people.filter(p => !p.last_sign_in_at);
  if (never.length) items.push({ level: "low", section: "persone", filter: "never", text: `${never.length} ${never.length === 1 ? "account mai entrato" : "account mai entrati"}` });
  return items;
}
