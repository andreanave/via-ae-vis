// E-mail di accesso a nome dello studio (Nave 26/12): chi scrive, a chi, con quali codici, e l'accensione senza restare senza posta.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { changes, describe as say, functionSecrets, hookSecret, wanted } from "../scripts/configura-accesso.mjs";
import { accessMails, inviteIn, mailSettings } from "../supabase/functions/_shared/accessMail.js";
import { buildMessage, encodeHeader, sendAll } from "../supabase/functions/_shared/smtp.js";
import { sign, verify } from "../supabase/functions/_shared/webhook.js";

const VIS = { name: "Vis Æ Vis", accent: "#33333a", logo: "https://visaevis.navelab.it/brand/logo-scuro.png" };
const data = (type, more) => ({ user: { id: "u", email: "vecchia@prova.test", new_email: "nuova@prova.test" },
  email_data: { email_action_type: type, token_hash: "H1", token_hash_new: "", redirect_to: "https://visaevis.navelab.it/", site_url: "https://coaching.navelab.it/", ...more } });

describe("testi", () => {
  it("nome, logo e colore dello studio; senza logo resta il nome", () => {
    const [m] = accessMails(data("recovery"), VIS);
    expect(m.html).toContain(`src="${VIS.logo}" alt="Vis Æ Vis"`);
    expect(m.html).toContain("background:#33333a;color:#ffffff");
    // Tema scuro di Gmail (Nave 26/12): il logo nero sta su una targhetta bianca che Gmail non scurisce.
    expect(m.html).toMatch(/background-image:linear-gradient\(#ffffff,#ffffff\)"><img /);
    expect(m.html).toContain('href="https://visaevis.navelab.it/?token_hash=H1&amp;type=recovery"'.replace("&amp;", "&"));
    expect(m.html).not.toContain("{{");
    const [plain] = accessMails(data("recovery"), { name: "Studio <Nova>", accent: "#f5e6a0", logo: "https://x.it/logo.svg" });
    expect(plain.html).not.toContain("<img");
    expect(plain.html).toContain("Studio &lt;Nova&gt;");
    expect(plain.html).toContain("background:#f5e6a0;color:#141413");
  });
  it("il cambio di e-mail manda a ogni indirizzo il suo codice", () => {
    const [now, next] = accessMails(data("email_change", { token_hash: "PER-NUOVA", token_hash_new: "PER-ATTUALE" }), VIS);
    expect([now.to, next.to]).toEqual(["vecchia@prova.test", "nuova@prova.test"]);
    expect(now.html).toContain("token_hash=PER-ATTUALE&");
    expect(next.html).toContain("token_hash=PER-NUOVA&");
    expect(now.subject).not.toBe(next.subject);
  });
  it("chi si iscrive tiene l'invito, gli avvisi vanno alla casella giusta, un tipo sconosciuto non passa per mandato", () => {
    const token = "0f8fad5b-d9cb-469f-a165-70867728950e";
    const url = `https://visaevis.navelab.it/?invito=${token}`;
    expect(inviteIn(url)).toBe(token);
    expect(inviteIn("https://visaevis.navelab.it/?invito=abc")).toBe(null);
    expect(accessMails(data("signup", { redirect_to: url }), VIS)[0].html).toContain(`${url}&token_hash=H1&type=signup`);
    expect(accessMails(data("password_changed_notification"), VIS)[0].to).toBe("vecchia@prova.test");
    expect(accessMails({ ...data("email_changed_notification", { old_email: "prima@prova.test" }) }, VIS)[0].to).toBe("prima@prova.test");
    expect(() => accessMails(data("magiclink"), VIS)).toThrow(/non previsto/);
  });
  it("i modelli di Supabase restano pronti per tornare indietro", () => {
    expect(mailSettings("PhysioGraph").mailer_templates_recovery_content).toContain("{{ .TokenHash }}");
  });
});

describe("posta", () => {
  const decode = h => h.split("\r\n ").map(p => Buffer.from(/^=\?UTF-8\?B\?(.*)\?=$/.exec(p)[1], "base64").toString()).join("");
  const msg = { from: "noreply@navelab.it", name: "Vis Æ Vis", to: "a@prova.test", subject: "Conferma il cambio di e-mail per nome.molto.lungo.èàù@prova.test", html: "<p>perché</p>".repeat(20) };
  it("accenti nel mittente e nell'oggetto, senza a capo che aggiungano intestazioni", () => {
    const raw = buildMessage(msg, { id: "1", date: new Date(0) });
    const head = raw.split("\r\n\r\n")[0];
    expect(decode(/^From: (.*) <noreply@navelab.it>$/m.exec(head)[1])).toBe("Vis Æ Vis");
    expect(decode(/^Subject: ((?:.*\r\n )*.*)\r\nDate/m.exec(head)[1])).toBe(msg.subject);
    expect(raw.split("\r\n").every(l => l.length <= 78)).toBe(true);
    expect(Buffer.from(raw.split("\r\n\r\n")[1], "base64").toString()).toBe(msg.html);
    expect(encodeHeader("a\r\nBcc: x@y.it")).not.toMatch(/[\r\n]/);
    expect(() => buildMessage({ ...msg, to: "a@b.it>\r\nRCPT TO:<c@d.it" }, { id: "1", date: new Date(0) })).toThrow(/indirizzo/);
  });
  // Server finto: risponde a pezzi e su più righe, e può rifiutare un comando.
  const server = refuse => {
    const got = [], out = [Buffer.from("220 ciao\r\n")];
    let inBody = false;
    return { got, read: async b => { const c = out.shift(); if (!c) return null; b.set(c); return c.length; },
      write: async b => {
        const line = Buffer.from(b).toString(); got.push(line);
        if (inBody) { inBody = false; out.push(Buffer.from("250 ok\r\n")); }
        else if (refuse && line.startsWith(refuse)) out.push(Buffer.from("550 a@prova.test rifiutato\r\n"));
        else if (line.startsWith("EHLO")) out.push(Buffer.from("250-uno\r\n250-A"), Buffer.from("UTH LOGIN\r\n250 fine\r\n"));
        else if (line.startsWith("DATA")) { inBody = true; out.push(Buffer.from("354 vai\r\n")); }
        else if (line.startsWith("AUTH") || line === "dQ==\r\n") out.push(Buffer.from("334 x\r\n"));
        else out.push(Buffer.from("235 ok\r\n"));
        return b.length;
      } };
  };
  it("manda tutti i messaggi con una sola connessione; senza messaggi prova solo l'accesso", async () => {
    const s = server();
    await sendAll(s, { user: "u", pass: "p" }, [msg, { ...msg, to: "b@prova.test" }]);
    expect(s.got.filter(l => l.startsWith("RCPT"))).toEqual(["RCPT TO:<a@prova.test>\r\n", "RCPT TO:<b@prova.test>\r\n"]);
    const probe = server();
    await sendAll(probe, { user: "u", pass: "p" }, []);
    expect(probe.got.some(l => l.startsWith("MAIL"))).toBe(false);
  });
  it("un rifiuto si vede, senza ripetere l'indirizzo", async () => {
    await expect(sendAll(server("RCPT"), { user: "u", pass: "p" }, [msg])).rejects.toThrow(/^posta: destinatario 550$/);
  });
});

describe("firma", () => {
  it("accetta solo chiamate firmate, intere e recenti", async () => {
    const secret = hookSecret("chiave"), now = 1_800_000_000_000, t = String(now / 1000);
    const h = async (body, time = t, s = secret) => new Headers({ "webhook-id": "m1", "webhook-timestamp": time, "webhook-signature": await sign(s, "m1", time, body) });
    expect(await verify(secret, await h("{}"), "{}", now)).toBe(true);
    expect(await verify(secret, await h("{}"), '{"x":1}', now)).toBe(false);
    expect(await verify(secret, await h("{}", t, hookSecret("altra")), "{}", now)).toBe(false);
    expect(await verify(secret, await h("{}", String(now / 1000 - 400)), "{}", now)).toBe(false);
    expect(await verify("", await h("{}"), "{}", now)).toBe(false);
    expect(await verify(secret, new Headers(), "{}", now)).toBe(false);
  });
  it("combacia con l'esempio dello standard", async () => {
    expect(await sign("whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw", "msg_p5jXN8AQM9LWM0D4loKWxJek", "1614265330", '{"test": 2432232314}')).toBe("v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=");
  });
});

describe("accensione", () => {
  const env = { SMTP_USER: "utente-segreto", SMTP_PASS: "chiave-segreta", PROJECT_REF: "abc" };
  it("si accende con la posta, si spegne con la casella e non mostra i segreti", () => {
    const on = wanted(env, {});
    expect(on).toMatchObject({ hook_send_email_enabled: true, hook_send_email_uri: "https://abc.supabase.co/functions/v1/posta", hook_send_email_secrets: hookSecret("chiave-segreta") });
    expect(on.hook_send_email_secrets).toMatch(/^v1,whsec_[A-Za-z0-9+/]{43}=$/);
    const text = changes(on, {}).map(k => say(k, on, {})).join("\n");
    expect(text).not.toMatch(/whsec|segret[ao]/);
    expect(wanted({ ...env, EMAIL_STUDI: "false" }, {})).toMatchObject({ hook_send_email_enabled: false });
    expect(wanted({}, {})).not.toHaveProperty("hook_send_email_enabled");
    expect(functionSecrets(env).find(s => s.name === "MAIL_NAME").value).toBe("PhysioGraph");
  });
  it("la function è tra quelle pubblicate", () => {
    expect(readFileSync(".github/workflows/functions.yml", "utf8")).toMatch(/for f in [^\n]*\bposta\b/);
    expect(readFileSync("supabase/config.toml", "utf8")).toContain("[functions.posta]\nverify_jwt = false");
  });
});

describe("a nome di chi", () => {
  const id = n => `00000000-0000-0000-0000-0000000000${n}`;
  const P = { master: id("f1"), owner: id("c1"), free: id("c4"), ann: id("a1"), solo: id("a2"), nuovo: id("a3"), aperto: id("a4"), alone: id("a5"), titolare: id("a6"), collega: id("a7") };
  const S = id("d1"), VUOTO = id("d2");
  let db;
  const name = async (who, invite = null) => (await db.query("select brand_name from mail_brand($1, $2)", [P[who], invite])).rows[0]?.brand_name ?? null;
  const invite = async (email, more = {}) => {
    const v = { invited_by: P.owner, studio_id: S, kind: "athlete", ...more };
    return (await db.query("insert into invites (email, invited_by, studio_id, kind, open) values ($1, $2, $3, $4, $1 = '') returning token", [email, v.invited_by, v.studio_id, v.kind])).rows[0].token;
  };
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
    for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
    for (const [k, x] of Object.entries(P)) await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, '{}')", [x, `${k}@prova.test`]);
    await db.exec(`update profiles set role = 'professional' where id in ('${P.master}', '${P.owner}', '${P.free}');
      update profiles set is_master = true where id = '${P.master}';
      insert into studios (id, name, accent, created_by) values ('${S}', 'Studio Uno', '#5b3a8c', '${P.master}'), ('${VUOTO}', 'Studio Nuovo', null, '${P.master}');
      insert into studio_members (studio_id, profile_id, role) values ('${S}', '${P.owner}', 'owner');
      insert into care_links (athlete_id, professional_id, modules) values ('${P.ann}', '${P.owner}', array['training']);
      insert into solo_athletes (athlete_id, consent_version) values ('${P.solo}', 'v1');`);
  }, 120_000);

  it("atleti e coach: il loro studio; master, autonomi e coach senza studio: PhysioGraph", async () => {
    expect([await name("ann"), await name("owner")]).toEqual(["Studio Uno", "Studio Uno"]);
    expect([await name("master"), await name("solo"), await name("free")]).toEqual([null, null, null]);
    await db.exec(`update care_links set status = 'ended' where athlete_id = '${P.ann}'`);
    expect(await name("ann")).toBe(null);
  });
  it("chi si iscrive: lo studio che l'ha invitato, per e-mail o con il link aperto", async () => {
    expect(await name("nuovo")).toBe(null);
    await invite("Nuovo@prova.test");
    expect(await name("nuovo")).toBe("Studio Uno");
    const open = await invite("");
    expect(await name("aperto")).toBe(null);
    expect(await name("aperto", open)).toBe("Studio Uno");
    await db.query("update invites set expires_at = now() - interval '1 day' where token = $1", [open]);
    expect(await name("aperto", open)).toBe(null);
    expect(await name("alone", await invite("alone@prova.test", { invited_by: P.master, studio_id: null, kind: "solo" }))).toBe(null);
  });
  it("chi apre uno studio nuovo lo invita PhysioGraph, un collega che arriva dopo lo studio", async () => {
    expect(await name("titolare", await invite("titolare@prova.test", { invited_by: P.master, studio_id: VUOTO, kind: "professional" }))).toBe(null);
    expect(await name("collega", await invite("collega@prova.test", { invited_by: P.master, studio_id: S, kind: "professional" }))).toBe("Studio Uno");
  });
  it("dal browser non si può chiedere: direbbe a quale studio appartiene una persona", async () => {
    for (const role of ["anon", "authenticated"]) {
      for (const sql of [`select * from mail_brand('${P.owner}')`, `select person_studio('${P.owner}')`]) {
        await db.exec(`set role ${role}`);
        await expect(db.query(sql)).rejects.toThrow(/permission denied/);
        await db.exec("reset role");
      }
    }
  });
});
