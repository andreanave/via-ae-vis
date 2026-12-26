// Passaggio al dominio (Nave 25/12): indirizzi degli studi, link delle e-mail e configurazione dell'accesso.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { pendingOnDevice } from "../src/lib/trainingOutbox.js";
import { cleanEmail, isEmail, isPlatformHost, isTestEmail, linkBase, movedUrl, platformMovedTo, studioAddress, toAddress } from "../src/lib/address.js";
import { readEmailLink } from "../src/lib/emailLink.js";
import { addressOf, inviteAddress } from "../src/lib/masterConsole.js";
import { changes, describe as say, wanted } from "../scripts/configura-accesso.mjs";

describe("indirizzi", () => {
  it("ripulisce l'e-mail incollata da una frase e riconosce quelle sbagliate", () => {
    for (const t of ["nome@studio.it.", " Nome@Studio.it ", "«nome@studio.it».", "<nome@studio.it>,"]) expect(cleanEmail(t)).toBe("nome@studio.it");
    for (const e of ["nome.cognome+app@sotto.studio.it", "n@studio.fitness"]) expect(isEmail(cleanEmail(e))).toBe(true);
    for (const e of ["", "nome", "nome@studio", "nome@studio..it", "nome@.it", "no me@studio.it", "a@b@studio.it", "nome@studio.it."]) expect(isEmail(e)).toBe(false);
  });
  it("riconosce lo studio dall'indirizzo aperto", () => {
    expect(studioAddress("visaevis.navelab.it", "navelab.it")).toBe("visaevis");
    expect(studioAddress("VISAEVIS.navelab.it", "navelab.it")).toBe("visaevis");
    for (const h of ["navelab.it", "a.b.navelab.it", "visaevis.navelab.it.altro.it", "finto-navelab.it", "andreanave.github.io", ""]) {
      expect(studioAddress(h, "navelab.it")).toBe(null);
    }
    expect(studioAddress("visaevis.navelab.it", "")).toBe(null);
    for (const h of ["physiograph.navelab.it", "coaching.navelab.it"]) expect(isPlatformHost(h, "navelab.it")).toBe(true);
    for (const h of ["visaevis.navelab.it", "andreanave.github.io"]) expect(isPlatformHost(h, "navelab.it")).toBe(false);
  });
  it("dal vecchio indirizzo si va allo studio, altrimenti alla piattaforma", () => {
    const to = "https://coaching.navelab.it/";
    expect(movedUrl(to, "visaevis")).toBe("https://visaevis.navelab.it/");
    for (const a of [null, undefined, "", "altro.it/x"]) expect(movedUrl(to, a)).toBe(to);
  });
  it("da coaching si passa a physiograph solo quando APP_URL lo indica, mai dagli altri indirizzi", () => {
    const go = (host, app) => platformMovedTo(host, app, "navelab.it");
    expect(go("coaching.navelab.it", "https://physiograph.navelab.it")).toBe("https://physiograph.navelab.it/");
    for (const app of ["", undefined, "https://coaching.navelab.it", "https://physiograph.altro.it"]) expect(go("coaching.navelab.it", app)).toBe(null);
    for (const h of ["physiograph.navelab.it", "visaevis.navelab.it", "andreanave.github.io", "localhost"]) expect(go(h, "https://physiograph.navelab.it")).toBe(null);
  });
  it("i link vanno all'indirizzo dello studio solo se il dominio è acceso", () => {
    const here = "https://andreanave.github.io/via-ae-vis/";
    expect(linkBase("nova", { domain: "navelab.it", here })).toBe("https://nova.navelab.it/");
    expect(linkBase(null, { domain: "navelab.it", here })).toBe(here);
    expect(linkBase("nova", { domain: "", here })).toBe(here);
  });
  it("trova l'indirizzo di atleti, coach e inviti", () => {
    const data = { members: [{ profile_id: "c", studio_id: "s", role: "owner" }], links: [{ athlete_id: "a", status: "active", studio_id: "s" }, { athlete_id: "z", status: "ended", studio_id: "s" }], studios: [{ id: "s", address: "nova" }] };
    expect([addressOf("a", data), addressOf("c", data), addressOf("z", data)]).toEqual(["nova", "nova", null]);
    expect(inviteAddress({ invited_by: "c" }, data)).toBe("nova");
  });
  it("scrive bene un indirizzo e riconosce gli account di prova", () => {
    expect(toAddress("Vis Æ Vis")).toBe("vis-ae-vis");
    expect(toAddress("  Più Forza!")).toBe("piu-forza-");
    expect(isTestEmail(" Nave@TEST.it ")).toBe(true);
    expect(isTestEmail("nave@latest.it")).toBe(false);
  });
});

describe("link delle e-mail", () => {
  it("accetta solo i tipi previsti e tiene l'invito", () => {
    expect(readEmailLink("?invito=abc&token_hash=h&type=signup")).toEqual({ token_hash: "h", type: "signup", invite: "abc" });
    expect(readEmailLink("?token_hash=h&type=magiclink")).toBe(null);
    expect(readEmailLink("?type=recovery")).toBe(null);
  });
});

describe("configurazione dell'accesso", () => {
  const now = { site_url: "https://vecchio.it/", uri_allow_list: "https://vecchio.it/**" };
  const env = { APP_URL: "https://coaching.navelab.it", STUDIO_DOMAIN: "navelab.it", STUDIO_ADDRESSES: "visaevis, nova" };
  it("aggiunge gli indirizzi senza togliere i vecchi e senza cambiare il principale", () => {
    expect(wanted(env, now)).toEqual({ uri_allow_list: "https://vecchio.it/**,https://coaching.navelab.it/**,https://visaevis.navelab.it/**,https://nova.navelab.it/**" });
    expect(wanted({ ...env, PRINCIPALE: "true" }, now).site_url).toBe("https://coaching.navelab.it/");
    expect(() => wanted({ APP_URL: "http://coaching.navelab.it" }, now)).toThrow(/https/);
  });
  it("si torna indietro a un indirizzo con la cartella", () => {
    const old = "https://andreanave.github.io/via-ae-vis";
    for (const APP_URL of [old, `${old}/`]) {
      expect(wanted({ APP_URL, PRINCIPALE: "true" }, { uri_allow_list: `${old}/**` })).toEqual({ site_url: `${old}/` });
    }
  });
  it("finché ci sono account su test.it gli avvisi automatici restano spenti", () => {
    const mail = { SMTP_USER: "u", SMTP_PASS: "p" };
    for (const k of ["password_changed", "email_changed"]) {
      expect(wanted(mail, {}, 3)[`mailer_notifications_${k}_enabled`]).toBe(false);
      expect(wanted(mail, {}, 0)[`mailer_notifications_${k}_enabled`]).toBe(true);
    }
  });
  it("con la posta carica i testi in italiano e non mostra mai i segreti", () => {
    const next = wanted({ ...env, SMTP_USER: "utente-segreto", SMTP_PASS: "chiave-segreta" }, now);
    expect(next.smtp_admin_email).toBe("noreply@navelab.it");
    expect(next.mailer_secure_email_change_enabled).toBe(true);
    // L'invito ha già un parametro nell'indirizzo, gli altri no.
    expect(next.mailer_templates_confirmation_content).toContain("{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=signup");
    expect(next.mailer_templates_recovery_content).toContain("{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery");
    expect(next.mailer_templates_email_change_content).toContain("type=email_change");
    // Le due conferme possono finire nella stessa casella: ognuna dice per quale indirizzo è.
    expect(next.mailer_subjects_email_change).toContain("{{ .SendingTo }}");
    expect(next.mailer_templates_email_change_content).toContain("{{ .SendingTo }}");
    expect(changes(next, now).map(k => say(k, next, now)).join("\n")).not.toMatch(/segret/);
  });
});

describe("file serviti da Cloudflare", () => {
  it("il service worker e ciò che importa si ricontrollano sempre, e un file che manca non diventa l'app", () => {
    const headers = readFileSync("public/_headers", "utf8");
    for (const f of ["/sw.js", "/sw-notifiche.js"]) expect(headers).toContain(`${f}\n  Cache-Control: no-cache`);
    expect(readFileSync("public/404.html", "utf8")).toContain("Pagina non trovata");
  });
});

describe("indirizzo dello studio nel database", () => {
  const id = s => `00000000-0000-0000-0000-${s.padStart(12, "0")}`;
  const ids = { master: id("ff"), coach: id("c1") };
  const studio = id("5");
  let db;
  const as = async (who, sql, params) => {
    await db.exec(`set role ${who ? "authenticated" : "anon"}; select set_config('request.jwt.claim.sub', '${ids[who] || ""}', false);`);
    try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false);"); }
  };
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
    for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
    for (const [k, uid] of Object.entries(ids)) await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, '{}')", [uid, `${k}@test.local`]);
    await db.exec(`update profiles set role = 'professional' where id = '${ids.coach}'; update profiles set is_master = true where id = '${ids.master}';
      insert into studios (id, name, tagline, created_by) values ('${studio}', 'Studio Uno', 'Ciao', '${ids.coach}');
      insert into studio_members (studio_id, profile_id, role) values ('${studio}', '${ids.coach}', 'owner');`);
  });
  it("i loghi del vecchio github.io passano al dominio, quelli caricati dallo studio restano dove sono", async () => {
    const old = "https://andreanave.github.io/via-ae-vis/brand", own = "https://esempio.test/logo.png";
    const move = readFileSync("supabase/migrations/20261227110000_loghi_studio_dominio.sql", "utf8");
    const logos = async () => Object.values((await db.query("select logo_light_url, logo_dark_url, icon_url from studios")).rows[0]);
    await db.query("update studios set logo_light_url = $1, logo_dark_url = $2, icon_url = null", [`${old}/logo-scuro.png`, own]);
    await db.exec(move);
    expect(await logos()).toEqual(["https://visaevis.navelab.it/brand/logo-scuro.png", own, null]);
    await db.exec("update studios set logo_light_url = null, logo_dark_url = null");
  });

  it("lo sceglie solo il master; il titolare continua a cambiare il resto", async () => {
    await expect(as("coach", `update studios set address = 'uno' where id = '${studio}'`)).rejects.toThrow(/studio_address_locked/);
    await as("master", `update studios set address = 'uno' where id = '${studio}'`);
    await as("coach", `update studios set tagline = 'Nuova', address = address where id = '${studio}'`);
    expect((await db.query("select address, tagline from studios")).rows).toEqual([{ address: "uno", tagline: "Nuova" }]);
  });
  it("rifiuta nomi riservati, scritti male o già presi", async () => {
    for (const a of ["physiograph", "coaching", "www", "Uno", "a.b", "-uno", "uno-", "x"]) await expect(as("master", `update studios set address = '${a}' where id = '${studio}'`)).rejects.toThrow();
    await expect(as("master", `insert into studios (name, address, created_by) values ('Due', 'uno', '${ids.master}')`)).rejects.toThrow(/unique/);
  });
  it("prima di entrare si legge solo il marchio, e solo di uno studio attivo", async () => {
    const [row] = await as(null, "select * from studio_by_address('UNO')");
    expect(row).toMatchObject({ brand_name: "Studio Uno", tagline: "Nuova" });
    expect(await as(null, "select * from studio_by_address('due')")).toEqual([]);
    expect(await as(null, "select * from studios").catch(() => [])).toEqual([]);
    // Vecchio indirizzo: ognuno al suo studio, da entrato o con un link d'invito o di attivazione.
    const code = id("77"), claim = id("78");
    await db.exec(`insert into invites (token, email, invited_by, expires_at) values ('${code}', 'nuovo@test.local', '${ids.coach}', now() + interval '1 day');
      insert into account_claims (profile_id, token_hash, email, created_by) values ('${ids.coach}', claim_hash('${claim}'), 'x@test.local', '${ids.master}');`);
    const home = async (who, link) => (await as(who, `select moved_address(${link ? `'${link}'` : ""}) a`))[0].a;
    expect(await home("coach")).toBe("uno");
    for (const none of [await home("master"), await home(null), await home(null, id("79"))]) expect(none).toBe(null);
    expect(await home(null, code)).toBe("uno");
    expect(await home(null, claim)).toBe("uno");
    await db.exec("update studios set suspended_at = now()");
    expect(await home("coach")).toBe(null);
    expect(await as(null, "select * from studio_by_address('uno')")).toEqual([]);
  });
});

describe("Dati rimasti sul vecchio indirizzo", () => {
  const storage = data => ({ length: Object.keys(data).length, key: i => Object.keys(data)[i], getItem: k => data[k] ?? null });
  it("senza accesso conta le sedute da inviare di tutti gli atleti del dispositivo", () => {
    const seduta = dirty => JSON.stringify({ w1: { dirty, workout: { id: "w1" }, sets: {} } });
    expect(pendingOnDevice(storage({ "app.training.outbox.a": seduta(true), "app.training.outbox.b": seduta(true), "app.training.outbox.c": seduta(false), "app.theme": "dark" }))).toBe(2);
    expect(pendingOnDevice(storage({ "app.theme": "dark" }))).toBe(0);
  });
});
