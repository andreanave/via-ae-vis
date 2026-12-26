// Console del master: calcoli puri (niente database), così si provano nei test.

import { controllerIncomplete } from "./privacyNotice.js";

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (iso, now) => (iso ? Math.floor((now - new Date(iso).getTime()) / DAY) : null);

export const ROLE_LABEL = { athlete: "Atleta", professional: "Coach" };
// Il master è uno solo e non è un coach, anche se nel database il suo ruolo è professional.
export const roleOf = p => (p?.is_master ? "Master" : ROLE_LABEL[p?.role] || "");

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
// Indirizzo dello studio di una persona (visaevis), per i link che le mandiamo: atleta dal rapporto attivo, coach dallo studio.
export const addressOf = (personId, data) => {
  const id = studiosOf(personId, data.members)[0]?.studio_id || data.links.find(l => l.athlete_id === personId && l.status === "active")?.studio_id;
  return data.studios.find(s => s.id === id && !s.suspended_at)?.address || null;
};
// L'atleta autonomo non ha uno studio: il suo link resta sull'indirizzo della piattaforma.
export const inviteAddress = (i, data) => i.kind === "solo" ? null : data.studios.find(s => s.id === i.studio_id)?.address || addressOf(i.invited_by, data);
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
  ["quiet", "Fermi da una settimana"],
  ["paused", "In pausa"],
  ["suspended", "Sospesi"],
];

// Ultimo uso dell'app: viene dalla sessione aperta, non dall'ultimo accesso con password (che resta fermo per settimane).
export const seenAt = p => p?.last_seen || p?.last_sign_in_at || null;
// Atleta entrato almeno una volta ma che non apre l'app da più di sette giorni.
export const isQuiet = (p, now = Date.now()) => p.role === "athlete" && !p.suspended_at && !p.is_demo && Boolean(seenAt(p)) && daysAgo(seenAt(p), now) > 7;

export function filterPeople(people = [], { query = "", filter = "all", links = [], selfId = null, flags = {} } = {}) {
  const q = query.trim().toLowerCase();
  const linked = new Set(links.filter(l => l.status === "active").map(l => l.athlete_id));
  return people.filter(p => {
    if (p.id === selfId) return false;
    if (q && !`${p.full_name || ""} ${p.nickname || ""} ${p.email || ""}`.toLowerCase().includes(q)) return false;
    if (filter === "athlete" || filter === "professional") return p.role === filter;
    if (filter === "unlinked") return p.role === "athlete" && !p.solo && !linked.has(p.id);
    if (filter === "never") return !p.last_sign_in_at && !p.last_seen;
    if (filter === "suspended") return Boolean(p.suspended_at);
    if (filter === "quiet") return isQuiet(p);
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

// Cose da sistemare, dalla più urgente. Ogni voce dice cosa e dove intervenire: con un caso solo si apre proprio quello (item),
// e se la soluzione è una sola c'è anche il pulsante (act), così si chiude dalla Panoramica.
const FEW = 3; // fino a tre casi si elencano uno per uno, oltre si raccolgono in una riga
export function attentionItems({ people: everyone = [], links = [], invites = [], members = [], system = null, flags = {}, fees = [], usage = null, checks = [], studios = [], deletions = [], controllers = null, mfa = null, now = Date.now() }) {
  const items = [];
  const only = list => (list.length === 1 ? { item: list[0].id } : {});
  // Chi è sospeso e gli atleti di prova non sono cose da sistemare.
  const people = everyone.filter(p => !p.suspended_at && !p.is_demo);
  const linked = new Set(links.filter(l => l.status === "active").map(l => l.athlete_id));
  const inStudio = new Set(members.map(m => m.profile_id));
  for (const d of deletions) {
    const left = 30 - Math.floor((now - new Date(d.created_at).getTime()) / DAY);
    items.push({ level: "high", section: "persone", item: d.athlete_id, text: `${people.find(p => p.id === d.athlete_id)?.full_name || "Un atleta"} chiede di cancellare l'account`,
      hint: left > 0 ? `La risposta va data entro ${left === 1 ? "un giorno" : `${left} giorni`}.` : "Il mese per rispondere è passato." });
  }
  const noOwnerData = controllers ? studios.filter(s => !s.suspended_at && controllerIncomplete(controllers.find(c => c.studio_id === s.id))) : [];
  for (const s of noOwnerData.slice(0, FEW)) items.push({ level: "mid", section: "studi", item: s.id, text: `Mancano i dati del titolare di ${s.brand_name || s.name}`, hint: "Servono nell'informativa che leggono gli atleti." });
  if (system) {
    const cron = system.cron;
    if (!cron || cron.active === false) items.push({ level: "high", section: "sistema", text: "L'invio automatico degli avvisi non è attivo" });
    else if (cron.last_status && cron.last_status !== "succeeded") items.push({ level: "high", section: "sistema", text: "L'ultimo invio automatico degli avvisi non è riuscito" });
    const late = (system.alerts_late || 0) + (system.supplements_late || 0) + (system.rest_late || 0);
    if (late) items.push({ level: "high", section: "sistema", text: `${late} ${late === 1 ? "avviso in ritardo" : "avvisi in ritardo"} nella coda` });
  }
  // Dai controlli: quelle basse si vedono solo nella loro pagina.
  const odd = checks.filter(c => CHECKS[c.kind] && CHECKS[c.kind].level !== "low");
  if (odd.length && odd.length <= FEW) for (const r of checkRows(odd, { people: everyone, studios })) {
    items.push({ level: r.level, section: "controlli", text: r.title, hint: r.text, act: r.fix ? { do: "fix", label: r.fix, ask: r.ask, kind: r.kind, id: r.fixId } : null });
  }
  else if (odd.length) items.push({ level: odd.some(c => CHECKS[c.kind].level === "high") ? "high" : "mid", section: "controlli",
    text: `${odd.length} anomalie da controllare` });
  // mfa: null se non si sa ancora, false se il codice dal telefono manca.
  if (mfa === false) items.push({ level: "mid", path: "/accesso", text: "Il tuo accesso da master ha solo la password", hint: "Vedi i dati di tutti: aggiungi il codice dal telefono." });
  if (usage) {
    const space = usageRows(usage).filter(r => r.share >= 0.7);
    for (const r of space) items.push({ level: r.share >= 0.9 ? "high" : "mid", section: "sistema", text: `${r.label}: usato il ${Math.round(r.share * 100)}% del piano gratuito` });
  }
  const lateFees = fees.filter(f => feeState(f, now) === "late").length;
  if (lateFees) items.push({ level: "mid", section: "quote", text: lateFees === 1 ? "Una quota è scaduta" : `${lateFees} quote scadute` });
  // Chi usa l'app da solo non ha un coach per scelta: non è da sistemare.
  const unlinked = people.filter(p => p.role === "athlete" && !p.solo && !p.is_master && !linked.has(p.id));
  if (unlinked.length) items.push({ level: "mid", section: "persone", filter: "unlinked", ...only(unlinked),
    text: unlinked.length === 1 ? `${unlinked[0].full_name || "Un atleta"} non ha un coach` : `${unlinked.length} atleti senza coach` });
  const expired = invites.filter(i => !i.accepted_at && new Date(i.expires_at).getTime() <= now);
  if (expired.length && expired.length <= FEW) for (const i of expired) {
    items.push({ level: "mid", section: "inviti", text: `L'invito di ${i.full_name || i.email} è scaduto`, act: { do: "renew", label: "Rinnova", id: i.id } });
  }
  else if (expired.length) items.push({ level: "mid", section: "inviti", text: `${expired.length} inviti scaduti da rinnovare o togliere` });
  const count = f => people.filter(p => flags[p.id]?.has(f));
  const setup = count("setup");
  if (setup.length) items.push({ level: "mid", section: "persone", filter: "setup", ...only(setup),
    text: setup.length === 1 ? `L'avvio di ${setup[0].full_name || "un atleta"} non è finito` : `${setup.length} avvii di atleti non finiti` });
  const noplan = count("noplan");
  if (noplan.length) items.push({ level: "mid", section: "persone", filter: "noplan", ...only(noplan),
    text: noplan.length === 1 ? `${noplan[0].full_name || "Un atleta"} non ha la scheda o la dieta attiva` : `${noplan.length} atleti senza scheda o dieta attiva` });
  const pausedLong = count("paused_long");
  if (pausedLong.length) items.push({ level: "low", section: "persone", filter: "paused", ...only(pausedLong),
    text: pausedLong.length === 1 ? `${pausedLong[0].full_name || "Un atleta"} è in pausa da più di un mese` : `${pausedLong.length} atleti in pausa da più di un mese` });
  const coachesOut = people.filter(p => p.role === "professional" && !p.is_master && !inStudio.has(p.id));
  if (coachesOut.length) items.push({ level: "low", section: "studi",
    text: coachesOut.length === 1 ? `${coachesOut[0].full_name || "Un coach"} non è in nessuno studio` : `${coachesOut.length} coach fuori da ogni studio` });
  const never = people.filter(p => !seenAt(p));
  if (never.length) items.push({ level: "low", section: "persone", filter: "never", ...only(never),
    text: never.length === 1 ? `${never[0].full_name || "Una persona"} non ha mai aperto l'app` : `${never.length} account mai entrati` });
  const quiet = people.filter(p => isQuiet(p, now) && !flags[p.id]?.has("paused"));
  if (quiet.length) items.push({ level: "low", section: "persone", filter: "quiet", ...only(quiet),
    text: quiet.length === 1 ? `${quiet[0].full_name || "Un atleta"} non apre l'app da più di una settimana` : `${quiet.length} atleti non aprono l'app da più di una settimana` });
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
  const mine = exercises.filter(e => e.owner_id === coachId && !e.archived_at);
  const by = {};
  for (const e of mine) (by[normName(e.name)] ||= []).push(e);
  const dups = Object.values(by).filter(g => g.length > 1).map(g => g[0].name).sort((a, b) => a.localeCompare(b, "it"));
  return { total: mine.length, noGroup: mine.filter(e => !e.muscle_group).length, dups };
}

// ---------------------------------------------------------------- Gestionale 22/12
// Avvio di un atleta, passo per passo, dal link mandato alla prima attività.
export const SETUP_STEPS = [
  ["account", "Account"], ["intake", "Questionario"], ["go", "Via del coach"], ["plan", "Piano attivo"], ["first", "Primo uso"],
];
export function setupProgress(link, person, x = {}) {
  const intake = (x.intakes || []).find(i => i.athlete_id === link.athlete_id && i.professional_id === link.professional_id);
  const mods = link.modules || [];
  const needs = [mods.includes("training") && "programs", mods.includes("nutrition") && "plans"].filter(Boolean);
  const done = {
    account: Boolean(seenAt(person)),
    // Il coach può dare il via anche senza questionario: in quel caso il passo non resta aperto.
    intake: intake?.status === "done" || Boolean(link.setup_done_at),
    go: Boolean(link.setup_done_at),
    plan: needs.every(k => activeOf(x[k], link.athlete_id)),
    first: Boolean(person?.last_checkin || person?.last_workout || person?.last_meal),
  };
  const next = SETUP_STEPS.find(([k]) => !done[k])?.[0] || null;
  const waiting = { account: "Deve entrare nell'app", intake: intake ? "Deve compilare il questionario" : "Il coach deve mandare il questionario",
    go: "Il coach deve dare il via", plan: needs.length > 1 ? "Mancano la scheda o la dieta" : needs[0] === "plans" ? "Manca la dieta" : "Manca la scheda",
    first: "Deve registrare la prima attività" }[next] || "Avvio finito";
  return { done, next, waiting, count: SETUP_STEPS.filter(([k]) => done[k]).length };
}

// Quote segnate a mano.
export const FEE_REPEAT = [[1, "Ogni mese"], [2, "Ogni 2 mesi"], [3, "Ogni 3 mesi"], [6, "Ogni 6 mesi"], [12, "Ogni anno"], [0, "Una volta sola"]];
export const euro = cents => (cents / 100).toLocaleString("it-IT", { style: "currency", currency: "EUR", minimumFractionDigits: cents % 100 ? 2 : 0 });
// "80", "80,50", "1.200" o "80.50" in centesimi; null se non è un importo.
export function parseEuro(text) {
  let t = String(text ?? "").replace(/[€\s]/g, "");
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) t = t.replace(/\./g, "");
  t = t.replace(",", ".");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}
const dayDiff = (day, now) => {
  const t = new Date(now);
  return Math.round((Date.parse(`${day}T00:00:00Z`) - Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())) / DAY);
};
export function feeState(fee, now = Date.now()) {
  if (fee.paid_on) return "paid";
  const d = dayDiff(fee.due_on, now);
  return d < 0 ? "late" : d <= 7 ? "soon" : "open";
}
export function feeWhen(fee, now = Date.now()) {
  if (fee.paid_on) return `Pagata il ${fmtDay(`${fee.paid_on}T12:00:00`)}`;
  const d = dayDiff(fee.due_on, now);
  if (d === 0) return "Scade oggi";
  if (d === 1) return "Scade domani";
  if (d > 1) return `Scade tra ${d} giorni`;
  return d === -1 ? "Scaduta ieri" : `Scaduta da ${-d} giorni`;
}
export function feeTotals(fees = [], now = Date.now()) {
  const t = new Date(now);
  const month = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`;
  const sum = list => list.reduce((a, f) => a + f.amount_cents, 0);
  return {
    late: sum(fees.filter(f => feeState(f, now) === "late")),
    lateCount: fees.filter(f => feeState(f, now) === "late").length,
    dueThisMonth: sum(fees.filter(f => !f.paid_on && f.due_on.startsWith(month) && feeState(f, now) !== "late")),
    paidThisMonth: sum(fees.filter(f => f.paid_on?.startsWith(month))),
  };
}

// Spazio usato rispetto al piano gratuito di Supabase (500 MB di database, 1 GB di file).
export const FREE_DB = 500 * 1024 * 1024;
export const FREE_FILES = 1024 * 1024 * 1024;
export const sizeText = b => (b >= 1073741824 ? `${(b / 1073741824).toLocaleString("it-IT", { maximumFractionDigits: 1 })} GB`
  : b >= 1048576 ? `${Math.round(b / 1048576).toLocaleString("it-IT")} MB` : `${Math.max(b ? 1 : 0, Math.round(b / 1024))} KB`);
export function usageRows(u) {
  if (!u) return [];
  const files = (u.files || []).reduce((a, f) => a + Number(f.bytes || 0), 0);
  return [
    { key: "db", label: "Database", used: Number(u.db_bytes || 0), max: FREE_DB, share: Number(u.db_bytes || 0) / FREE_DB },
    { key: "files", label: "File", used: files, max: FREE_FILES, share: files / FREE_FILES },
  ];
}
export const BUCKET_LABEL = { "nutrition-pdfs": "PDF delle diete", "food-labels": "Foto delle etichette", avatars: "Foto profilo", community: "Foto della community",
  "brand-assets": "Loghi degli studi", "chat-audio": "Vocali della chat", "chat-photos": "Foto della chat" };
export const JOB_LABEL = { "avvisi-invia": "Invio degli avvisi", "google-sync": "Google Calendar", promemoria: "Promemoria di mattina e sera",
  "messaggi-ricorrenti": "Messaggi ricorrenti", "quote-promemoria": "Avviso delle quote", "pulizia-registro": "Pulizia del registro tecnico" };
export function scheduleText(s = "") {
  let m = s.match(/^(\d+) seconds?$/);
  if (m) return `ogni ${m[1]} secondi`;
  m = s.match(/^\*\/(\d+) \* \* \* \*$/);
  if (m) return `ogni ${m[1]} minuti`;
  m = s.match(/^(\d+) (\d+) \* \* \*$/);
  // pg_cron ragiona in UTC: qui si legge l'ora italiana.
  if (m) return `ogni giorno alle ${new Date(new Date().setUTCHours(Number(m[2]), Number(m[1]), 0, 0)).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" })}`;
  return s;
}

// Registro: una riga in parole per ogni operazione del master.
const MOD = { training: "allenamento", nutrition: "alimentazione", checkin: "check-in" };
const mods = list => (list || []).map(m => MOD[m] || m).join(", ");
const AUDIENCE = { all: "tutti", athlete: "gli atleti", professional: "i coach" };
export const audienceText = a => AUDIENCE[a] || a;
// Modifiche fatte dal master al posto di un altro: la tabella o la funzione, in parole.
const ACT_WHAT = [
  [/^nutrition_plans$|nutrition_plan/, "dieta"], [/^programs$|^program_|^session_exercises$|_program/, "scheda"],
  [/^workout_logs$|^set_logs$/, "sedute"], [/^daily_entries$/, "check-in"], [/^weekly_checkins$|coach_reviews/, "settimanale"],
  [/^meal_|^food_yields$|cooking|shopping/, "pasti e cucina"], [/recipe/, "ricette"], [/food/, "alimenti"], [/exercise/, "esercizi"],
  [/appointment/, "agenda"], [/checkin/, "impostazioni del check-in"], [/^care_links$/, "rapporto coach e atleta"], [/^invites$/, "inviti"],
  [/^athlete_fees$|^fee_/, "quote"], [/^practice_|^studio/, "metodo e studio"], [/^profiles$/, "profilo"], [/message|community|announcement/, "messaggi e post"],
  [/^coach_/, "appunti del coach"], [/gym/, "palestra"], [/^schedule_|reminder|weekday/, "orari e giorni"],
];
function actText(who, items = {}) {
  const label = key => ACT_WHAT.find(([re]) => re.test(key))?.[1] || key;
  const of = removed => [...new Set(Object.keys(items).filter(k => k.startsWith("-") === removed).map(k => label(k.replace("-", ""))))].join(", ");
  return `Al posto di ${who}: ${[of(false) && `modifiche a ${of(false)}`, of(true) && `eliminazioni in ${of(true)}`].filter(Boolean).join("; ")}`;
}
export function logText({ action, target_name: who = "", detail: d = {} }) {
  const n = who || "Una persona";
  switch (action) {
    case "act": return actText(n, d.items);
    case "view_as": return `Hai aperto l'app come ${n}`;
    case "role": return `${n} ora è ${d.to === "professional" ? "coach" : "atleta"}`;
    case "rename": return d.from ? `${d.from} ora si chiama ${n}` : `Nome impostato: ${n}`;
    case "link": return `${n} collegato a ${d.coach || "un coach"}${d.modules ? ` (${mods(d.modules)})` : ""}`;
    case "unlink": return `Rapporto chiuso tra ${n} e ${d.coach || "un coach"}`;
    case "modules": return `Moduli di ${n} con ${d.coach || "il coach"}: ${mods(d.modules)}`;
    case "invite": return `Invito ${d.kind === "professional" ? "da coach" : d.kind === "solo" ? "da atleta autonomo" : "da atleta"} per ${n}`;
    case "self_delete": return "Un atleta autonomo ha eliminato il suo account";
    case "deletion_done": return "Account cancellato su richiesta dell'atleta";
    case "invite_renew": return `Invito rinnovato per ${n}`;
    case "invite_remove": return `Invito tolto a ${n}`;
    case "studio_new": return `Studio creato: ${n}`;
    case "studio_edit": return `Studio modificato: ${n}`;
    case "studio_remove": return `Studio eliminato: ${n}`;
    case "member_add": return `${n} aggiunto allo studio ${d.studio || ""}${d.role === "owner" ? " come titolare" : ""}`.trim();
    case "member_remove": return `${n} tolto dallo studio ${d.studio || ""}`.trim();
    case "suspend": return `Account sospeso: ${n}${d.reason ? `. Motivo: ${d.reason}` : ""}`;
    case "unsuspend": return `Account riattivato: ${n}`;
    case "sign_out": return `${n}: uscita da tutti i dispositivi`;
    case "email": return `E-mail di accesso cambiata per ${n}`;
    case "temp_password": return `Password provvisoria creata per ${n}`;
    case "claim_link": return `Link di attivazione creato per ${n}`;
    case "claim_done": return `${n} ha attivato il suo account con la sua e-mail`;
    case "mfa_reset": return `Codice dal telefono tolto a ${n}`;
    case "fix": return `Sistemato: ${(CHECKS[d.kind]?.title || "anomalia").toLowerCase()}${who ? ` (${who})` : ""}`;
    case "close_session": return `${n}: chiuso l'accesso su un dispositivo`;
    case "close_device": return `${n}: notifiche tolte da un dispositivo`;
    case "record": return d.action === "reopen" ? `Riaperto il settimanale di ${n}${d.day ? ` del ${fmtDay(d.day)}` : ""}`
      : d.action === "close" ? `Segnata come finita la seduta di ${n}${d.day ? ` del ${fmtDay(d.day)}` : ""}`
      : `${d.kind === "workout" ? "Seduta" : "Check-in"} di ${n} spostat${d.kind === "workout" ? "a" : "o"} dal ${fmtDay(d.day)} al ${fmtDay(d.to)}`;
    case "merge": return `Due account uniti in quello di ${n}`;
    case "studio_suspend": return `Studio sospeso: ${n} (${d.people ?? 0} ${d.people === 1 ? "persona" : "persone"})${d.reason ? `. Motivo: ${d.reason}` : ""}`;
    case "studio_unsuspend": return `Studio riattivato: ${n} (${d.people ?? 0} ${d.people === 1 ? "persona" : "persone"})`;
    case "notice": return `Avviso a ${audienceText(d.audience)}: ${n} (${d.recipients ?? 0} ${d.recipients === 1 ? "persona" : "persone"})`;
    default: return `${action} ${who}`.trim();
  }
}
export const LOG_GROUPS = [
  ["all", "Tutto", null],
  ["people", "Persone", ["role", "rename", "link", "unlink", "modules", "suspend", "unsuspend", "sign_out", "temp_password", "email", "claim_link", "claim_done", "mfa_reset", "close_session", "close_device", "merge"]],
  ["invites", "Inviti", ["invite", "invite_renew", "invite_remove"]],
  ["studios", "Studi", ["studio_new", "studio_edit", "studio_remove", "studio_suspend", "studio_unsuspend", "member_add", "member_remove"]],
  ["fixes", "Correzioni", ["fix", "record"]],
  ["acts", "Al posto di altri", ["act"]],
  ["views", "Vedi come", ["view_as"]],
  ["notices", "Avvisi", ["notice"]],
];

// Elenco incollato (da Excel, note o e-mail) per invitare più atleti insieme: una persona per riga,
// con nome ed e-mail in qualunque ordine, separati da virgola, punto e virgola, tabulazione o spazi.
export function parseInviteList(text = "") {
  const seen = new Set();
  return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
    const email = (line.match(/[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+/) || [""])[0].toLowerCase();
    const name = line.replace(/<?[^\s@<>,;"]+@[^\s@<>,;"]+>?/, " ").replace(/[,;\t"<>]+/g, " ").replace(/\s+/g, " ").trim();
    const error = !email ? "Manca l'e-mail" : seen.has(email) ? "E-mail ripetuta" : "";
    if (email) seen.add(email);
    return { name, email, error };
  });
}

// Una riga per coach: atleti seguiti, quanti hanno usato l'app in 7 giorni, avvii non finiti, quote scadute.
export function coachRows({ people = [], links = [], fees = [], flags = {}, now = Date.now() }) {
  const byId = Object.fromEntries(people.map(p => [p.id, p]));
  return people.filter(p => p.role === "professional" && !p.is_master).map(person => {
    const mine = links.filter(l => l.professional_id === person.id && l.status === "active" && !byId[l.athlete_id]?.is_demo);
    const ids = new Set(mine.map(l => l.id));
    return {
      person, athletes: mine.length,
      active: mine.filter(l => { const d = daysAgo(seenAt(byId[l.athlete_id]), now); return d !== null && d < 7; }).length,
      setup: mine.filter(l => !l.setup_done_at && !l.pause_state).length,
      lateFees: fees.filter(f => ids.has(f.care_link_id) && feeState(f, now) === "late").length,
    };
  });
}

// Atleti di uno studio: quelli seguiti dai suoi coach o con lo studio scritto nel rapporto.
// Tra gli iscritti ci possono essere anche atleti (marchio e community): i coach sono solo i professionisti.
export function studioPeople(id, { members, links, people = [] }) {
  const athlete = new Set(people.filter(p => p.role === "athlete").map(p => p.id));
  const coaches = members.filter(m => m.studio_id === id && !athlete.has(m.profile_id));
  const ids = new Set(coaches.map(m => m.profile_id));
  return { coaches, athletes: [...new Set(links.filter(l => l.status === "active" && (ids.has(l.professional_id) || l.studio_id === id)).map(l => l.athlete_id))] };
}

// Console degli studi (Nave 26/12: un solo master e una pagina da cui aprirle tutte). Si apre l'app del titolare o, se manca,
// del primo coach attivo; person null = non c'è ancora nessuno da cui guardare.
export function studioConsoles(data) {
  const byId = Object.fromEntries(data.people.map(p => [p.id, p]));
  return data.studios.map(s => {
    const { coaches, athletes } = studioPeople(s.id, data);
    const open = m => { const p = byId[m?.profile_id]; return p && !p.is_master && !p.suspended_at ? p : null; };
    const p = s.suspended_at ? null : open(coaches.find(m => m.role === "owner")) || coaches.map(open).find(Boolean) || null;
    return { id: s.id, studio: s, name: s.brand_name || s.name, coaches: coaches.length, athletes: athletes.length, person: p };
  }).sort((a, b) => a.name.localeCompare(b.name, "it"));
}

// ---------------------------------------------------------------- Controlli (23/12)
// Le anomalie trovate da master_checks(), in parole. fix: si sistema con un tocco; altrimenti si apre dove si decide.
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export const CHECKS = {
  no_profile: { level: "high", title: "Accesso senza profilo", text: (c) => `${c.info.email} può entrare ma non trova niente, perché il suo profilo non è stato creato.`,
    fix: "Crea il profilo", ask: "Nasce un profilo da atleta, senza coach. Poi lo colleghi dalla scheda della persona." },
  ban_mismatch: { level: "high", title: "Accesso e stato non coincidono", text: (c, n) => (c.info.suspended ? `${n} risulta sospeso ma può ancora entrare.` : `${n} risulta attivo ma il suo accesso è bloccato.`),
    fix: "Allinea", ask: "Vale quello che vedi nella scheda: chi è sospeso non entra, chi è attivo sì." },
  coach_suspended: { level: "high", title: "Atleti rimasti senza guida", text: (c, n) => `${n} è sospeso e segue ancora ${plural(c.info.athletes, "atleta attivo", "atleti attivi")}. Passali a un altro coach o chiudi i rapporti.` },
  email_unconfirmed: { level: "mid", title: "E-mail mai confermata", text: (c, n) => `${n} si è registrato ${since(c.info.since)} ma non ha aperto il link di conferma, quindi non riesce a entrare.`,
    fix: "Conferma tu", ask: "Fallo solo se sai che l'indirizzo è davvero suo." },
  link_role: { level: "mid", title: "Rapporto con il ruolo sbagliato", text: c => (c.info.wrong === "coach" ? `${c.info.coach} segue ${c.info.athlete}, ma il suo account non è più da coach.` : `${c.info.athlete} è seguito da ${c.info.coach}, ma il suo account non è più da atleta.`) + " Correggi il ruolo o chiudi il rapporto." },
  link_studio: { level: "mid", title: "Atleta con lo studio sbagliato", text: (c, n) => `${n} vede il marchio di ${c.info.now}, ma ${c.info.coach} ${c.info.right ? `lavora con ${c.info.right}` : "non è in nessuno studio"}.`,
    fix: "Metti quello giusto", ask: "L'atleta vedrà il marchio dello studio del suo coach. Dati e chat non cambiano." },
  old_studio: { level: "mid", title: "Atleta iscritto a uno studio vecchio", text: (c, n) => `${n} risulta ancora in ${c.info.now}, dove non lo segue più nessuno.`,
    fix: "Aggiorna", ask: "Passa allo studio di chi lo segue adesso. Dati e chat non cambiano." },
  duplicate: { level: "mid", title: "Forse è la stessa persona due volte", text: (c, n) => `Ci sono due account a nome ${n}. Confrontali: se sono la stessa persona li puoi unire.`, open: "Confronta" },
  future: { level: "mid", title: "Registrazioni con una data futura", text: (c, n) => `${n} ha ${plural(c.info.count, "registrazione", "registrazioni")} dal ${fmtDay(c.info.day)} in poi. Di solito il telefono aveva la data sbagliata.`, open: "Vedi le registrazioni", tool: "records" },
  no_owner: { level: "mid", title: "Studio senza titolare", text: c => (c.info.members ? "Scegli il titolare tra i suoi coach: è chi può cambiare nome, logo e regole." : "Non ha nessun coach. Invita il titolare o elimina lo studio.") },
  many_studios: { level: "low", title: "Coach in più studi", text: (c, n) => `${n} è in ${c.info.studios.join(" e ")}. Va bene se lavora davvero in tutti; i suoi atleti nuovi prendono il primo.` },
  temp_password: { level: "low", title: "Password provvisoria mai cambiata", text: (c, n) => `${n} l'ha ricevuta ${since(c.info.since)} e non è ancora entrato a sceglierne una sua.` },
  invite_done: { level: "low", title: "Invito che non serve più", text: c => `${c.info.email} è già dentro, ma il suo invito è ancora aperto.`, fix: "Togli l'invito" },
  workout_open: { level: "low", title: "Sedute rimaste aperte", text: (c, n) => `${n} ha ${plural(c.info.count, "seduta iniziata e mai chiusa", "sedute iniziate e mai chiuse")}, dal ${fmtDay(c.info.day)}.`, open: "Vedi le registrazioni", tool: "records" },
  push_dead: { level: "low", title: "Dispositivi che non rispondono", text: (c, n) => `${n} ha ${plural(c.info.count, "dispositivo che non riceve", "dispositivi che non ricevono")} notifiche da più di un mese.`,
    fix: "Togli i dispositivi", ask: "Se li usa ancora, le notifiche si riattivano da sole quando riapre l'app." },
};
const LEVELS = { high: 0, mid: 1, low: 2 };
// Righe pronte per la pagina, dalla più urgente. fixId è l'id che vuole master_fix; to è dove si va per decidere.
export function checkRows(checks = [], { people = [], studios = [] } = {}) {
  const name = Object.fromEntries(people.map(p => [p.id, p.full_name || "Senza nome"]));
  return checks.filter(c => CHECKS[c.kind]).map((c, i) => {
    const k = CHECKS[c.kind];
    const studio = studios.find(s => s.id === c.studio);
    const n = c.info?.name || name[c.person] || "Una persona";
    const query = c.kind === "duplicate" ? `?unisci=${c.ref}` : k.tool ? `?apri=${k.tool}` : "";
    return {
      id: `${c.kind}-${c.ref || c.person || c.studio || i}`, kind: c.kind, level: k.level, title: k.title,
      who: c.kind === "no_owner" ? studio?.brand_name || studio?.name || "" : "", text: k.text({ ...c, info: c.info || {} }, n),
      fix: k.fix || null, ask: k.ask || null, fixId: ["no_profile", "link_studio", "invite_done"].includes(c.kind) ? c.ref : c.person,
      to: c.kind === "no_owner" ? `studi/${c.studio}` : c.person ? `persone/${c.person}${query}` : null, open: k.open || (c.kind === "no_owner" ? "Apri lo studio" : "Apri la scheda"),
    };
  }).sort((a, b) => LEVELS[a.level] - LEVELS[b.level]);
}
