import { readFileSync } from "node:fs";
// Console del master: filtri persone, stato collegamenti, cose da sistemare.
import { describe, expect, it } from "vitest";
import {
  athleteFacts, attentionItems, coachFacts, connectionRows, euro, exerciseStats, feeState, feeTotals, feeWhen, filterPeople, isQuiet, logText, parseEuro, parseInviteList, scheduleText, setupProgress, usageRows, linksOf, personFlags, since, studioCommunity,
  CHECKS, LOG_GROUPS, checkRows, roleOf, coachRows, studioPeople } from "../src/lib/masterConsole.js";
import { communitiesFor } from "../src/features/community/communityApi.js";

const NOW = new Date("2026-12-05T20:00:00Z").getTime();
const ago = d => new Date(NOW - d * 864e5).toISOString();
const people = [
  { id: "m", full_name: "Nave", role: "professional", is_master: true, email: "m@x.it", last_sign_in_at: ago(0) },
  { id: "c", full_name: "Rugge", role: "professional", email: "rugge@x.it", last_sign_in_at: ago(1) },
  { id: "c2", full_name: "Nuovo coach", role: "professional", email: "n@x.it", last_sign_in_at: null },
  { id: "a", full_name: "Nave Test", role: "athlete", email: "a@x.it", last_sign_in_at: ago(2) },
  { id: "b", full_name: "Bianca", role: "athlete", email: "b@x.it", last_sign_in_at: ago(40) },
];
const links = [
  { id: "l1", athlete_id: "a", professional_id: "c", status: "active", modules: ["training"] },
  { id: "l0", athlete_id: "b", professional_id: "c", status: "ended", modules: ["training"] },
];

describe("console del master", () => {
  it("since dice quando, in parole", () => {
    expect(since(null, NOW)).toBe("mai");
    expect(since(ago(0), NOW)).toBe("oggi");
    expect(since(ago(1), NOW)).toBe("ieri");
    expect(since(ago(5), NOW)).toBe("5 giorni fa");
    expect(since(ago(65), NOW)).toBe("2 mesi fa");
  });

  it("filtra per ruolo, senza coach, mai entrati e testo; esclude sé stesso", () => {
    const ids = opts => filterPeople(people, { links, selfId: "m", ...opts }).map(p => p.id);
    expect(ids({})).toEqual(["c", "c2", "a", "b"]);
    expect(ids({ filter: "athlete" })).toEqual(["a", "b"]);
    expect(ids({ filter: "professional" })).toEqual(["c", "c2"]);
    expect(ids({ filter: "unlinked" })).toEqual(["b"]);
    expect(ids({ filter: "never" })).toEqual(["c2"]);
    expect(ids({ query: "rugge@" })).toEqual(["c"]);
  });

  it("separa rapporti attivi e chiusi", () => {
    expect(linksOf("c", links).asCoach.map(l => l.id)).toEqual(["l1"]);
    expect(linksOf("b", links)).toMatchObject({ asAthlete: [], ended: [{ id: "l0" }] });
  });

  it("stato dei collegamenti: attivo, fermo, assente", () => {
    const rows = Object.fromEntries(connectionRows({
      push_devices: 2, push_ok_at: ago(10), telegram: true, telegram_label: "@nave", telegram_used_at: ago(0),
      calendar: true, calendar_used_at: ago(1), health: false,
    }, NOW).map(r => [r.key, r]));
    expect(rows.push).toMatchObject({ state: "idle" });
    expect(rows.push.detail).toContain("2 dispositivi");
    expect(rows.telegram).toMatchObject({ state: "ok" });
    expect(rows.calendar.state).toBe("ok");
    expect(rows.health).toBeUndefined(); // app salute spenta
    expect(connectionRows({ health: false }, NOW, { health: true }).find(r => r.key === "health").state).toBe("off");
    expect(connectionRows(null)).toEqual([]);
  });

  it("elenca cosa sistemare, prima l'urgente", () => {
    const items = attentionItems({
      people: people.filter(p => p.id !== "m"), links,
      invites: [{ id: "i1", email: "luca@x.it", accepted_at: null, expires_at: ago(1) }, { accepted_at: null, expires_at: ago(-3) }],
      members: [{ profile_id: "c", studio_id: "s" }],
      system: { cron: { active: true, last_status: "succeeded" }, alerts_late: 2, supplements_late: 1, rest_late: 0 },
      now: NOW,
    });
    expect(items.map(i => i.text)).toEqual([
      "3 avvisi in ritardo nella coda",
      "Bianca non ha un coach",
      "L'invito di luca@x.it è scaduto",
      "Nuovo coach non è in nessuno studio",
      "Nuovo coach non ha mai aperto l'app",
      "Bianca non apre l'app da più di una settimana",
    ]);
    // Un caso solo apre proprio quello; l'invito si rinnova da lì.
    expect(items[1]).toMatchObject({ section: "persone", item: "b" });
    expect(items[2].act).toEqual({ do: "renew", label: "Rinnova", id: "i1" });
    const many = attentionItems({ invites: [1, 2, 3, 4].map(n => ({ id: `i${n}`, email: `${n}@x.it`, expires_at: ago(1) })), now: NOW });
    expect(many.map(i => [i.text, i.act])).toEqual([["4 inviti scaduti da rinnovare o togliere", undefined]]);
    // Il codice dal telefono del master: si ricorda solo quando si sa che manca.
    expect(attentionItems({ mfa: false })[0]).toMatchObject({ path: "/accesso" });
    expect([attentionItems({ mfa: null }), attentionItems({ mfa: true })]).toEqual([[], []]);
    expect(attentionItems({ system: { cron: null } })[0].text).toMatch(/non è attivo/);
  });

  it("le anomalie: il pulsante c'è solo se la soluzione è una, con la sua conferma", () => {
    const kinds = Object.keys(CHECKS).filter(k => CHECKS[k].level !== "low");
    for (const kind of kinds) {
      const [row] = attentionItems({ checks: [{ kind, person: "a", ref: "r", info: {} }], people: [], now: NOW });
      expect(row.section).toBe("controlli");
      expect(Boolean(row.act), kind).toBe(Boolean(CHECKS[kind].fix));
      if (row.act) expect(row.act.ask).toBe(CHECKS[kind].ask || null);
    }
    expect(roleOf({ role: "professional", is_master: true })).toBe("Master");
    expect(roleOf({ role: "professional" })).toBe("Coach");
  });

  it("segnali per atleta: pausa, avvio da finire, senza scheda o dieta", () => {
    const ls = [
      { id: "1", athlete_id: "a", professional_id: "c", status: "active", modules: ["training"], setup_done_at: ago(20), started_at: ago(30) },
      { id: "2", athlete_id: "b", professional_id: "c", status: "active", modules: ["nutrition"], setup_done_at: null, started_at: ago(5) },
      { id: "3", athlete_id: "d", professional_id: "c", status: "active", modules: ["training"], pause_state: "paused", paused_at: ago(40), setup_done_at: ago(60) },
      { id: "4", athlete_id: "e", professional_id: "c", status: "active", modules: ["training"], setup_done_at: null, started_at: ago(1) },
    ];
    const f = personFlags({ links: ls, programs: [], plans: [] }, NOW);
    expect([...f.a]).toEqual(["noplan"]);
    expect([...f.b]).toEqual(["setup"]);
    expect([...f.d].sort()).toEqual(["paused", "paused_long"]); // in pausa: niente avviso "senza scheda"
    expect(f.e).toBeUndefined(); // avvio iniziato da meno di 3 giorni
    expect(personFlags({ links: ls, programs: [{ athlete_id: "a", status: "active" }] }, NOW).a).toBeUndefined();
    const ppl = [{ id: "a", full_name: "Nave Test", role: "athlete" }, { id: "b", full_name: "Bianca", role: "athlete" }, { id: "d", full_name: "Dario", role: "athlete" }];
    expect(filterPeople(ppl, { filter: "paused", flags: f }).map(p => p.id)).toEqual(["d"]);
    const texts = attentionItems({ people: ppl, links: ls, flags: f, now: NOW }).map(i => i.text);
    expect(texts).toContain("L'avvio di Bianca non è finito");
    expect(texts).toContain("Nave Test non ha la scheda o la dieta attiva");
    expect(texts).toContain("Dario è in pausa da più di un mese");
  });

  it("righe della scheda atleta e coach, tolleranti alle tabelle che mancano", () => {
    const link = { id: "l1", athlete_id: "a", professional_id: "c", status: "active", modules: ["training", "nutrition"], gym_id: "g", community: "post", setup_done_at: ago(30), pause_state: "paused", paused_at: ago(3) };
    const x = {
      gyms: [{ id: "g", owner_id: "c", name: "RS Fitness", city: "Vercelli" }],
      programs: [{ athlete_id: "a", status: "active", name: "Upper / Lower", starts_on: ago(21), exercises_changed_at: ago(14) }],
      plans: [{ athlete_id: "a", status: "active", activated_at: ago(8) }],
      groups: [{ id: "gr", professional_id: "c", name: "Mattina" }], groupMembers: [{ group_id: "gr", care_link_id: "l1" }],
    };
    const r = Object.fromEntries(athleteFacts(link, x, NOW).map(v => [v.key, v.value]));
    expect(r.state).toMatch(/^In pausa dal/);
    expect(r.gym).toBe("RS Fitness · Vercelli");
    expect(r.plan).toBe("Stessa dieta da 1 settimana");
    expect(r.program).toBe("Upper / Lower · da 3 settimane, esercizi uguali da 2 settimane");
    expect(r.community).toBe("Può anche pubblicare");
    expect(r.groups).toBe("Mattina");
    expect(r.recurring).toBeUndefined(); // tabella non ancora presente
    const c = Object.fromEntries(coachFacts("c", [link], { ...x, exercises: [{ owner_id: "c" }], recipes: [], announcementsAvailable: true,
      announcements: [{ id: "an", professional_id: "c", created_at: ago(1) }], announcementMessages: [{ announcement_id: "an", read_at: ago(0) }, { announcement_id: "an", read_at: null }] }, NOW).map(v => [v.key, v.value]));
    expect(c.gyms).toBe("RS Fitness (1)");
    expect(c.announcements).toMatch(/^1 · l'ultimo il .*, letto da 1 su 2$/);
    expect(c.paused).toBe("1");
    expect(c.community).toBe("1 su 1");
  });

  it("community dello studio e doppioni del catalogo esercizi", () => {
    const ls = [
      { athlete_id: "a", professional_id: "c", status: "active", community: "on", studio_id: null },
      { athlete_id: "b", professional_id: "c", status: "active", community: "post", studio_id: "s" },
      { athlete_id: "d", professional_id: "c", status: "active", community: "off", studio_id: "s" },
    ];
    const cm = studioCommunity("s", { links: ls, members: [{ studio_id: "s", profile_id: "c" }] }, [{ studio_id: "s", created_at: ago(2) }, { studio_id: "s", created_at: ago(12) }], NOW);
    expect(cm).toMatchObject({ athletes: 2, posters: 1, week: 1, total: 2 });
    const st = exerciseStats([{ owner_id: "c", name: "Panca piana" }, { owner_id: "c", name: "panca  Piana", muscle_group: "Pettorali" }, { owner_id: "x", name: "Panca piana" }], "c");
    expect(st).toEqual({ total: 2, noGroup: 1, dups: ["Panca piana"] });
  });

  it("community viste in assistenza come la persona scelta", () => {
    const tables = {
      studios: [{ id: "s", name: "Vis Æ Vis" }],
      members: [{ studio_id: "s", profile_id: "c", role: "owner" }],
      links: [{ athlete_id: "a", professional_id: "c", studio_id: null, status: "active", community: "on" }],
    };
    expect(communitiesFor("c", { ...tables, profiles: [{ id: "c", role: "professional" }] })).toEqual([{ studio_id: "s", name: "Vis Æ Vis", level: "staff" }]);
    expect(communitiesFor("a", { ...tables, profiles: [{ id: "a", role: "athlete" }] })[0].level).toBe("member");
    expect(communitiesFor("z", { ...tables, profiles: [] })).toEqual([]);
  });
});

describe("gestionale 22/12", () => {
  const T = new Date("2027-01-15T10:00:00").getTime();
  it("conta chi usa davvero l'app, non chi ha rimesso la password", () => {
    const p = { role: "athlete", last_sign_in_at: ago(20), last_seen: ago(1) };
    expect(isQuiet(p, NOW)).toBe(false);
    expect(isQuiet({ ...p, last_seen: ago(9) }, NOW)).toBe(true);
    expect(isQuiet({ ...p, last_seen: ago(9), suspended_at: ago(1) }, NOW)).toBe(false);
    expect(isQuiet({ role: "athlete" }, NOW)).toBe(false);
  });
  it("legge un elenco incollato in qualunque ordine e segnala le righe sbagliate", () => {
    expect(parseInviteList("Mario Rossi, Mario@Test.it\nluca@test.it;Luca Bianchi\n\nSara Verdi <sara@test.it>\nSenza email\nX\tmario@test.it")).toEqual([
      { name: "Mario Rossi", email: "mario@test.it", error: "" }, { name: "Luca Bianchi", email: "luca@test.it", error: "" },
      { name: "Sara Verdi", email: "sara@test.it", error: "" }, { name: "Senza email", email: "", error: "Manca l'e-mail" },
      { name: "X", email: "mario@test.it", error: "E-mail ripetuta" }]);
  });
  it("importi e scadenze", () => {
    expect(["80", "80,50", "1.200", "1.200,5", "80.5", "€ 90", "abc", "-3", ""].map(parseEuro)).toEqual([8000, 8050, 120000, 120050, 8050, 9000, null, null, null]);
    expect(euro(8000).replace(/\s/g, " ")).toBe("80 €");
    const f = (due_on, paid_on = null) => ({ due_on, paid_on, amount_cents: 5000 });
    expect(["2027-01-14", "2027-01-15", "2027-01-22", "2027-01-23"].map(d => feeState(f(d), T))).toEqual(["late", "soon", "soon", "open"]);
    expect(feeWhen(f("2027-01-10"), T)).toBe("Scaduta da 5 giorni");
    expect(feeWhen(f("2027-01-16"), T)).toBe("Scade domani");
    expect(feeTotals([f("2027-01-10"), f("2027-01-30"), f("2027-02-01"), f("2027-01-02", "2027-01-03")], T)).toEqual({ late: 5000, lateCount: 1, dueThisMonth: 5000, paidThisMonth: 5000 });
  });
  it("l'avvio dice a che punto è e chi deve muoversi", () => {
    const l = { athlete_id: "a", professional_id: "c", modules: ["nutrition"], setup_done_at: null };
    expect(setupProgress(l, { last_seen: null })).toMatchObject({ next: "account", count: 0 });
    expect(setupProgress(l, { last_seen: ago(1) }, { intakes: [{ athlete_id: "a", professional_id: "c", status: "sent" }] }).waiting).toBe("Deve compilare il questionario");
    expect(setupProgress({ ...l, setup_done_at: ago(1) }, { last_seen: ago(1) }).waiting).toBe("Manca la dieta");
    expect(setupProgress({ ...l, setup_done_at: ago(1) }, { last_seen: ago(1), last_meal: "2026-12-01" }, { plans: [{ athlete_id: "a", status: "active" }] })).toMatchObject({ next: null, count: 5 });
  });
  it("spazio, orari dei lavori e registro in parole", () => {
    expect(usageRows({ db_bytes: 250 * 1048576, files: [{ bytes: 1048576 }] })[0].share).toBe(0.5);
    expect(attentionItems({ usage: { db_bytes: 460 * 1048576 }, system: null })[0]).toMatchObject({ level: "high", section: "sistema" });
    expect(["10 seconds", "*/5 * * * *", "0 8 * * *"].map(scheduleText)).toEqual(["ogni 10 secondi", "ogni 5 minuti", expect.stringMatching(/^ogni giorno alle (09|10):00$/)]);
    expect(logText({ action: "modules", target_name: "Ada", detail: { coach: "Rugge", modules: ["training", "checkin"] } })).toBe("Moduli di Ada con Rugge: allenamento, check-in");
  });
});

describe("righe per coach e studio", () => {
  const now = Date.parse("2026-12-22T10:00:00Z");
  const people = [
    { id: "c1", role: "professional", full_name: "Coach" }, { id: "m", role: "professional", is_master: true },
    { id: "a1", role: "athlete", last_seen: "2026-12-21T10:00:00Z" }, { id: "a2", role: "athlete", last_seen: "2026-12-01T10:00:00Z" },
    { id: "d", role: "athlete", is_demo: true, last_seen: "2026-12-22T09:00:00Z" },
  ];
  const links = ["a1", "a2", "d"].map(a => ({ id: `l${a}`, athlete_id: a, professional_id: "c1", status: "active", setup_done_at: a === "a1" ? "2026-12-01" : null }));
  it("conta atleti, attivi, avvii e quote scadute senza l'atleta di prova e senza il master", () => {
    const fees = [{ care_link_id: "la1", due_on: "2026-12-10" }, { care_link_id: "la2", due_on: "2026-12-30" }];
    const rows = coachRows({ people, links, fees, now });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ athletes: 2, active: 1, setup: 1, lateFees: 1 });
  });
  it("gli atleti di uno studio sono quelli dei suoi coach, contati una volta", () => {
    const { coaches, athletes } = studioPeople("s1", { members: [{ studio_id: "s1", profile_id: "c1", role: "owner" }], links: [...links, { athlete_id: "a1", professional_id: "x", studio_id: "s1", status: "active" }] });
    expect(coaches).toHaveLength(1);
    expect(athletes.sort()).toEqual(["a1", "a2", "d"]);
  });
});

describe("controlli del 23/12", () => {
  const people = [{ id: "a", full_name: "Ada", role: "athlete" }, { id: "c", full_name: "Rugge", role: "professional" }];
  const checks = [
    { kind: "push_dead", person: "a", info: { count: 2 } },
    { kind: "duplicate", person: "a", ref: "a0", info: { name: "Ada" } },
    { kind: "ban_mismatch", person: "a", info: { suspended: true } },
    { kind: "link_studio", person: "a", studio: "s2", ref: "l1", info: { coach: "Rugge", now: "Nova", right: "Vis Æ Vis" } },
    { kind: "no_owner", studio: "s2", info: { members: 0 } },
    { kind: "future", person: "a", info: { count: 1, day: "2027-02-01" } },
    { kind: "sconosciuto", person: "a", info: {} },
  ];
  it("prima le urgenti, con parole, soluzione e posto dove andare", () => {
    const rows = checkRows(checks, { people, studios: [{ id: "s2", name: "Studio Nova" }] });
    expect(rows.map(r => r.kind)).toEqual(["ban_mismatch", "duplicate", "link_studio", "no_owner", "future", "push_dead"]);
    const by = Object.fromEntries(rows.map(r => [r.kind, r]));
    expect(by.ban_mismatch).toMatchObject({ text: "Ada risulta sospeso ma può ancora entrare.", fix: "Allinea", fixId: "a" });
    expect(by.link_studio).toMatchObject({ text: "Ada vede il marchio di Nova, ma Rugge lavora con Vis Æ Vis.", fixId: "l1", to: "persone/a" });
    expect(by.duplicate).toMatchObject({ fix: null, to: "persone/a?unisci=a0", open: "Confronta" });
    expect(by.no_owner).toMatchObject({ who: "Studio Nova", to: "studi/s2", fix: null });
    expect(by.future).toMatchObject({ to: "persone/a?apri=records" });
    expect(new Set(rows.map(r => r.id)).size).toBe(rows.length);
  });
  it("ogni controllo del database ha la sua spiegazione", () => {
    const sql = readFileSync("supabase/migrations/20261224100500_poteri_master.sql", "utf8");
    const body = sql.slice(sql.indexOf("function public.master_checks()"), sql.indexOf("function public.athlete_studio_sync"));
    const kinds = [...body.matchAll(/return query select '([a-z_]+)'::text/g)].map(m => m[1]);
    expect(kinds.length).toBeGreaterThan(12);
    expect(kinds.sort()).toEqual(Object.keys(CHECKS).sort());
  });
  it("in Panoramica solo le anomalie che contano", () => {
    expect(attentionItems({ checks })).toEqual([{ level: "high", section: "controlli", text: "5 anomalie da controllare" }]);
    expect(attentionItems({ checks: [checks[0]] })).toEqual([]);
  });
  it("il registro spiega le correzioni", () => {
    expect(logText({ action: "record", target_name: "Ada", detail: { kind: "daily", action: "move", day: "2026-12-30", to: "2026-12-20" } })).toBe("Check-in di Ada spostato dal 30 dic al 20 dic");
    expect(logText({ action: "fix", target_name: "Ada", detail: { kind: "ban_mismatch" } })).toBe("Sistemato: accesso e stato non coincidono (Ada)");
    expect(logText({ action: "studio_suspend", target_name: "Nova", detail: { people: 1, reason: "prova" } })).toBe("Studio sospeso: Nova (1 persona). Motivo: prova");
    expect(LOG_GROUPS.find(([k]) => k === "fixes")[2]).toContain("record");
  });
  it("gli atleti iscritti a uno studio non sono suoi coach", () => {
    const { coaches } = studioPeople("s1", { people, links: [], members: [{ studio_id: "s1", profile_id: "a", role: "member" }, { studio_id: "s1", profile_id: "c", role: "owner" }] });
    expect(coaches.map(m => m.profile_id)).toEqual(["c"]);
  });
});
