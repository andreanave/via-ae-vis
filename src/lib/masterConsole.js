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
  ["setup", "Avvio da finire"],
  ["noplan", "Senza scheda o dieta"],
  ["paused", "In pausa"],
];

export function filterPeople(people = [], { query = "", filter = "all", links = [], selfId = null, flags = {} } = {}) {
  const q = query.trim().toLowerCase();
  const linked = new Set(links.filter(l => l.status === "active").map(l => l.athlete_id));
  return people.filter(p => {
    if (p.id === selfId) return false;
    if (q && !`${p.full_name || ""} ${p.nickname || ""} ${p.email || ""}`.toLowerCase().includes(q)) return false;
    if (filter === "athlete" || filter === "professional") return p.role === filter;
    if (filter === "unlinked") return p.role === "athlete" && !linked.has(p.id);
    if (filter === "never") return !p.last_sign_in_at;
    if (["setup", "noplan", "paused"].includes(filter)) return Boolean(flags[p.id]?.has(filter));
    return true;
  });
}

// Riassunto dei collegamenti di una persona, con lo stato di ciascuno.
// state: "ok" (funziona), "idle" (attivo ma fermo da giorni), "off" (non collegato).
// L'app salute è spenta (Nave 6/12): la riga compare solo con health: true.
export function connectionRows(c, now = Date.now(), { health = false } = {}) {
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
  ].filter(r => health || r.key !== "health");
}

// Cose da sistemare, dalla più urgente. Ogni voce dice cosa e dove intervenire.
export function attentionItems({ people = [], links = [], invites = [], members = [], system = null, flags = {}, now = Date.now() }) {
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
  const count = f => people.filter(p => flags[p.id]?.has(f));
  const setup = count("setup");
  if (setup.length) items.push({ level: "mid", section: "persone", filter: "setup",
    text: setup.length === 1 ? `L'avvio di ${setup[0].full_name || "un atleta"} non è finito` : `${setup.length} avvii di atleti non finiti` });
  const noplan = count("noplan");
  if (noplan.length) items.push({ level: "mid", section: "persone", filter: "noplan",
    text: noplan.length === 1 ? `${noplan[0].full_name || "Un atleta"} non ha la scheda o la dieta attiva` : `${noplan.length} atleti senza scheda o dieta attiva` });
  const pausedLong = count("paused_long");
  if (pausedLong.length) items.push({ level: "low", section: "persone", filter: "paused",
    text: pausedLong.length === 1 ? `${pausedLong[0].full_name || "Un atleta"} è in pausa da più di un mese` : `${pausedLong.length} atleti in pausa da più di un mese` });
  const coachesOut = people.filter(p => p.role === "professional" && !p.is_master && !inStudio.has(p.id));
  if (coachesOut.length) items.push({ level: "low", section: "studi",
    text: coachesOut.length === 1 ? `${coachesOut[0].full_name || "Un coach"} non è in nessuno studio` : `${coachesOut.length} coach fuori da ogni studio` });
  const never = people.filter(p => !p.last_sign_in_at);
  if (never.length) items.push({ level: "low", section: "persone", filter: "never", text: `${never.length} ${never.length === 1 ? "account mai entrato" : "account mai entrati"}` });
  return items;
}

// ---------------------------------------------------------------- Novità di dicembre (11/12)
// Pausa e archivio (per rapporto), palestra, avvio, età di dieta e scheda, gruppi, comunicati, community, contenuti.
// Tutto tollerante: se una tabella non c'è ancora (PR non unita) l'elenco arriva vuoto e la riga non compare.

export const PAUSE_LABEL = { paused: "In pausa", archived: "Archiviato" };
export const COMMUNITY_LABEL = { off: "Spenta", on: "Legge e reagisce", post: "Può anche pubblicare" };
const weeks = (iso, now) => (iso ? Math.max(0, Math.floor((now - new Date(iso).getTime()) / (7 * DAY))) : null);
export const weeksText = n => (n === null ? "" : n === 0 ? "da meno di una settimana" : n === 1 ? "da 1 settimana" : `da ${n} settimane`);
const fmtDay = iso => new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "short" });

// Dieta e scheda attive di un atleta (la più recente se per errore ce n'è più d'una).
const activeOf = (rows = [], athleteId) => rows.filter(r => r.athlete_id === athleteId && r.status === "active")
  .sort((a, b) => String(b.activated_at || b.starts_on || b.created_at || "").localeCompare(String(a.activated_at || a.starts_on || a.created_at || "")))[0] || null;

// Segnali per atleta, usati dai filtri e da "Da sistemare": in pausa, avvio da finire, senza scheda o dieta.
export function personFlags({ links = [], programs = [], plans = [] } = {}, now = Date.now()) {
  const flags = {};
  const add = (id, f) => { (flags[id] ||= new Set()).add(f); };
  for (const l of links.filter(x => x.status === "active")) {
    if (l.pause_state) { add(l.athlete_id, "paused"); if (l.pause_state === "paused" && daysAgo(l.paused_at, now) > 30) add(l.athlete_id, "paused_long"); continue; }
    if (!l.setup_done_at && l.started_at && daysAgo(l.started_at, now) >= 3) add(l.athlete_id, "setup");
    if (l.setup_done_at && (l.modules || []).includes("training") && !activeOf(programs, l.athlete_id)) add(l.athlete_id, "noplan");
    if (l.setup_done_at && (l.modules || []).includes("nutrition") && !activeOf(plans, l.athlete_id)) add(l.athlete_id, "noplan");
  }
  return flags;
}

// Le righe della scheda di un atleta per un rapporto: stato, palestra, avvio, dieta, scheda, community, gruppi.
export function athleteFacts(link, x = {}, now = Date.now()) {
  const rows = [];
  rows.push({ key: "state", label: "Stato",
    value: link.pause_state ? `${PAUSE_LABEL[link.pause_state]}${link.paused_at ? ` dal ${fmtDay(link.paused_at)}` : ""}` : "Attivo",
    tone: link.pause_state ? "idle" : "ok" });
  const gym = (x.gyms || []).find(g => g.id === link.gym_id);
  rows.push({ key: "gym", label: "Palestra", value: gym ? [gym.name, gym.city].filter(Boolean).join(" · ") : "Nessuna" });
  const intake = (x.intakes || []).find(i => i.athlete_id === link.athlete_id && i.professional_id === link.professional_id);
  rows.push({ key: "setup", label: "Avvio",
    value: link.setup_done_at ? `Fatto il ${fmtDay(link.setup_done_at)}`
      : intake?.status === "done" ? "Questionario compilato, manca il via del coach"
      : intake ? "Questionario mandato, da compilare" : "Da iniziare",
    tone: link.setup_done_at ? undefined : "idle" });
  const mods = link.modules || [];
  if (mods.includes("nutrition")) {
    const plan = activeOf(x.plans, link.athlete_id);
    rows.push({ key: "plan", label: "Dieta", value: plan ? `Stessa dieta ${weeksText(weeks(plan.activated_at || plan.valid_from, now))}` : "Nessuna attiva", tone: plan ? undefined : "idle" });
  }
  if (mods.includes("training")) {
    const prog = activeOf(x.programs, link.athlete_id);
    const same = prog?.exercises_changed_at ? weeks(prog.exercises_changed_at, now) : null;
    rows.push({ key: "program", label: "Scheda",
      value: prog ? `${prog.name || "Attiva"} · ${weeksText(weeks(prog.starts_on || prog.created_at, now))}${same !== null ? `, esercizi uguali ${weeksText(same)}` : ""}` : "Nessuna attiva",
      tone: prog ? undefined : "idle" });
  }
  rows.push({ key: "community", label: "Community", value: COMMUNITY_LABEL[link.community || "off"] });
  const groups = (x.groupMembers || []).filter(m => m.care_link_id === link.id)
    .map(m => (x.groups || []).find(g => g.id === m.group_id)?.name).filter(Boolean);
  if ((x.groups || []).length) rows.push({ key: "groups", label: "Gruppi del coach", value: groups.length ? groups.join(", ") : "Nessuno" });
  const rec = (x.recurring || []).filter(r => r.care_link_id === link.id && r.active).length;
  if ((x.recurring || []).length) rows.push({ key: "recurring", label: "Messaggi ricorrenti", value: rec ? `${rec} ${rec === 1 ? "attivo" : "attivi"}` : "Nessuno" });
  return rows;
}

// Le righe della scheda di un coach: palestre, gruppi, comunicati, ricorrenti, esercizi, ricette, atleti in pausa.
export function coachFacts(coachId, links = [], x = {}, now = Date.now()) {
  const mine = links.filter(l => l.professional_id === coachId && l.status === "active");
  const rows = [];
  const gyms = (x.gyms || []).filter(g => g.owner_id === coachId);
  rows.push({ key: "gyms", label: "Palestre", value: gyms.length ? gyms.map(g => `${g.name} (${mine.filter(l => l.gym_id === g.id).length})`).join(", ") : "Nessuna" });
  const groups = (x.groups || []).filter(g => g.professional_id === coachId);
  if ((x.groups || []).length || groups.length) rows.push({ key: "groups", label: "Gruppi di atleti",
    value: groups.length ? groups.map(g => `${g.name} (${(x.groupMembers || []).filter(m => m.group_id === g.id).length})`).join(", ") : "Nessuno" });
  const ann = (x.announcements || []).filter(a => a.professional_id === coachId).sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (x.announcementsAvailable) {
    let value = "Nessuno";
    if (ann.length) {
      const last = ann[0];
      const sent = (x.announcementMessages || []).filter(m => m.announcement_id === last.id);
      const read = sent.filter(m => m.read_at).length;
      value = `${ann.length} · l'ultimo il ${fmtDay(last.created_at)}${sent.length ? `, letto da ${read} su ${sent.length}` : ""}`;
    }
    rows.push({ key: "announcements", label: "Comunicati", value });
  }
  if ((x.recurring || []).length) {
    const rec = (x.recurring || []).filter(r => r.owner_id === coachId && r.active).length;
    rows.push({ key: "recurring", label: "Messaggi ricorrenti", value: rec ? `${rec} ${rec === 1 ? "attivo" : "attivi"}` : "Nessuno" });
  }
  const ex = (x.exercises || []).filter(e => e.owner_id === coachId).length;
  rows.push({ key: "exercises", label: "Esercizi nel catalogo", value: String(ex) });
  const rc = (x.recipes || []).filter(r => r.professional_id === coachId).length;
  rows.push({ key: "recipes", label: "Ricette", value: String(rc) });
  const paused = mine.filter(l => l.pause_state).length;
  if (paused) rows.push({ key: "paused", label: "Atleti in pausa o archiviati", value: String(paused), tone: "idle" });
  const comm = mine.filter(l => l.community && l.community !== "off").length;
  rows.push({ key: "community", label: "Atleti nella community", value: `${comm} su ${mine.length}` });
  return rows;
}

// Community di uno studio: chi è dentro e quanto si scrive.
export function studioCommunity(studioId, { links = [], members = [] } = {}, posts = [], now = Date.now()) {
  const coaches = new Set(members.filter(m => m.studio_id === studioId).map(m => m.profile_id));
  const inside = links.filter(l => l.status === "active" && l.community && l.community !== "off"
    && (l.studio_id === studioId || (!l.studio_id && coaches.has(l.professional_id))));
  const mine = posts.filter(p => p.studio_id === studioId);
  const week = mine.filter(p => daysAgo(p.created_at, now) < 7).length;
  const last = mine.map(p => p.created_at).sort().pop() || null;
  return { athletes: new Set(inside.map(l => l.athlete_id)).size, posters: inside.filter(l => l.community === "post").length, week, total: mine.length, last };
}

// Doppioni nel catalogo esercizi di un coach: stesso nome a meno di maiuscole, accenti e spazi.
export const normName = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export function exerciseStats(exercises = [], coachId) {
  const mine = exercises.filter(e => e.owner_id === coachId);
  const by = {};
  for (const e of mine) (by[normName(e.name)] ||= []).push(e);
  const dups = Object.values(by).filter(g => g.length > 1).map(g => g[0].name).sort((a, b) => a.localeCompare(b, "it"));
  return { total: mine.length, noGroup: mine.filter(e => !e.muscle_group).length, dups };
}
