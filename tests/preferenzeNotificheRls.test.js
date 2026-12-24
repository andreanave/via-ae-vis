// Preferenze delle notifiche (24/12): chi può leggerle, categorie spente, fascia «Non disturbare», avvisi raggruppati.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-00000000000a",
  coach: "00000000-0000-0000-0000-00000000000c",
  stranger: "00000000-0000-0000-0000-00000000000b",
};
let db;
const rows = async (key, sql, params) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role;"); }
};
const service = async (sql, params) => {
  await db.exec("set role service_role; select set_config('request.jwt.claim.sub', '', false);");
  try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role;"); }
};
const fails = async (key, sql) => expect(rows(key, sql)).rejects.toThrow();
const release = async (kind, link, created) =>
  (await service("select to_char(notify_release($1, $2, $3, $4) at time zone 'Europe/Rome', 'DD HH24:MI') t", [ids.athlete, kind, link, created]))[0].t;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) {
    // Un utente che usava già l'app prima dell'aggiornamento e uno creato ma mai entrato.
    if (f.startsWith("20261224100000")) for (const [key, id] of Object.entries(ids)) {
      await db.query("insert into auth.users (id, email, raw_user_meta_data, last_sign_in_at) values ($1, $2, $3, $4)",
        [id, `${key}@test.local`, JSON.stringify({ full_name: key }), key === "athlete" ? "2026-12-20T10:00:00Z" : null]);
    }
    await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  }
}, 120000);
beforeEach(async () => { await db.exec("delete from notification_prefs; delete from notifications;"); });

describe("chi vede cosa", () => {
  it("ognuno legge e scrive solo le proprie preferenze", async () => {
    await rows("athlete", `insert into notification_prefs (user_id, muted) values ('${ids.athlete}', '{bacheca}')`);
    expect(await rows("athlete", "select muted from notification_prefs")).toEqual([{ muted: ["bacheca"] }]);
    expect(await rows("coach", "select * from notification_prefs")).toHaveLength(0);
    await fails("coach", `insert into notification_prefs (user_id) values ('${ids.stranger}')`);
    expect(await rows("coach", "update notification_prefs set quiet_on = true returning user_id")).toHaveLength(0);
    await fails("athlete", "update notification_prefs set muted = '{inventata}'");
    await fails("athlete", "delete from notification_prefs");
  });
  it("le guide viste sono personali; chi usava già l'app non rifà il benvenuto", async () => {
    expect(await rows("athlete", "select guide from app_guides")).toEqual([{ guide: "benvenuto" }]);
    expect(await rows("coach", "select guide from app_guides")).toHaveLength(0);
    await rows("coach", `insert into app_guides (user_id, guide) values ('${ids.coach}', 'benvenuto')`);
    expect(await rows("athlete", "select user_id from app_guides")).toHaveLength(1);
    await fails("coach", `insert into app_guides (user_id, guide) values ('${ids.stranger}', 'benvenuto')`);
  });
  it("le funzioni di invio non si chiamano dal browser", async () => {
    await fails("athlete", "select * from notify_due()");
    await fails("athlete", `select notify_release('${ids.athlete}', 'message', '/', now())`);
    await fails("athlete", "select notify_category('message', '/')");
  });
});

describe("quando esce un avviso", () => {
  it("senza preferenze subito; categoria spenta mai; gli avvisi della piattaforma sempre", async () => {
    expect(await release("message", "/messaggi/x", "2026-12-24T12:00:00Z")).toBe("24 13:00");
    await db.query("insert into notification_prefs (user_id, muted) values ($1, '{messaggi,quote}')", [ids.athlete]);
    expect(await release("message", "/messaggi/x", "2026-12-24T12:00:00Z")).toBeNull();
    expect(await release("reminder", "/quote", "2026-12-24T12:00:00Z")).toBeNull();
    expect(await release("reminder", "/report?flusso=sera", "2026-12-24T12:00:00Z")).toBe("24 13:00");
    expect(await release("notice", "/notifiche", "2026-12-24T12:00:00Z")).toBe("24 13:00");
  });
  it("di notte aspetta la fine della fascia, anche a cavallo della mezzanotte; appuntamenti e promemoria no", async () => {
    await db.query("insert into notification_prefs (user_id, quiet_on, quiet_from, quiet_to) values ($1, true, '22:30', '07:00')", [ids.athlete]);
    expect(await release("message", "/m", "2026-12-24T21:29:00Z")).toBe("24 22:29");
    expect(await release("message", "/m", "2026-12-24T21:30:00Z")).toBe("25 07:00");
    expect(await release("message", "/m", "2026-12-25T02:00:00Z")).toBe("25 07:00");
    expect(await release("message", "/m", "2026-12-25T06:00:00Z")).toBe("25 07:00");
    expect(await release("message", "/m", "2026-12-25T06:01:00Z")).toBe("25 07:01");
    expect(await release("appointment", "/", "2026-12-25T02:00:00Z")).toBe("25 03:00");
    expect(await release("reminder", "/report?flusso=mattino", "2026-12-25T05:30:00Z")).toBe("25 06:30");
    await db.exec("update notification_prefs set quiet_from = '13:00', quiet_to = '15:00'");
    expect(await release("message", "/m", "2026-12-25T12:30:00Z")).toBe("25 15:00");
    expect(await release("message", "/m", "2026-12-25T14:00:00Z")).toBe("25 15:00");
    expect(await release("message", "/m", "2026-12-25T10:00:00Z")).toBe("25 11:00");
  });
});

describe("coda degli avvisi", () => {
  const add = (kind, link, ago = "1 minute") => db.query(
    `insert into notifications (recipient_id, kind, title, link, created_at) values ($1, $2, 'Titolo', $3, now() - $4::interval)`, [ids.athlete, kind, link, ago]);
  it("salta le categorie spente e dice quanti restano da leggere nella stessa chat", async () => {
    await rows("athlete", `select push_subscribe('https://web.push.apple.com/uno', '${"B".repeat(87)}', '${"a".repeat(22)}', 'iPhone')`);
    await db.exec("update push_subscriptions set created_at = now() - interval '2 days'");
    await add("message", "/messaggi/x?m=1", "3 hours");
    await add("message", "/messaggi/x?m=2");
    await add("message", "/messaggi/y?m=3");
    await add("community", "/community");
    await db.query("insert into notification_prefs (user_id, muted) values ($1, '{bacheca}')", [ids.athlete]);
    const due = await service("select * from notify_due()");
    expect(due.map(d => [d.link, d.kind, d.unread, d.badge])).toEqual([["/messaggi/x?m=2", "message", 2, 4], ["/messaggi/y?m=3", "message", 1, 4]]);
    expect(due[0].subs).toHaveLength(1);
    await service("select telegram_mark_sent($1)", [due.map(d => d.id)]);
    expect((await service("select avvisi_pending() p"))[0].p).toBe(false);
  });
  it("un messaggio trattenuto dalla fascia esce appena finisce", async () => {
    // Fascia finita da 5 minuti, messaggio arrivato un'ora fa.
    await db.query(`insert into notification_prefs (user_id, quiet_on, quiet_from, quiet_to)
      values ($1, true, ((now() - interval '3 hours') at time zone 'Europe/Rome')::time, ((now() - interval '5 minutes') at time zone 'Europe/Rome')::time)`, [ids.athlete]);
    await add("message", "/messaggi/x", "1 hour");
    expect((await service("select avvisi_pending() p"))[0].p).toBe(true);
    expect(await service("select id from notify_due()")).toHaveLength(1);
    // Fascia ancora aperta: aspetta.
    await db.exec("update notification_prefs set quiet_to = ((now() + interval '1 hour') at time zone 'Europe/Rome')::time");
    expect(await service("select id from notify_due()")).toHaveLength(0);
    expect((await service("select avvisi_pending() p"))[0].p).toBe(false);
  });
});

// La copia nell'app (icone e interruttori) deve dire le stesse cose del database.
describe("categorie", () => {
  it("app e database usano le stesse", async () => {
    const { categoryOf } = await import("../src/lib/notificationKinds.js");
    const list = [["message", "/messaggi/1"], ["weekly_confirmed", "/"], ["checkin_comment", "/report"], ["meal_note", "/"], ["program_active", "/allenamento"],
      ["appointment", "/"], ["community", "/community"], ["reminder", "/quote"], ["reminder", "/report"], ["digest", "/riepilogo"], ["notice", "/notifiche"]];
    for (const [kind, link] of list) {
      const [{ c }] = await service("select notify_category($1, $2) c", [kind, link]);
      expect([kind, link, categoryOf({ kind, link })]).toEqual([kind, link, c]);
    }
  });
});

describe("configurazione dello studio", () => {
  it("il punto a cui si è arrivati si salva e si aggiorna, solo il proprio", async () => {
    await rows("coach", `insert into app_guides (user_id, guide, done_at, progress) values ('${ids.coach}', 'studio', null, '{aspetto}')`);
    expect(await rows("coach", `update app_guides set progress = '{aspetto,allenamento}', done_at = now() where guide = 'studio' returning progress`)).toEqual([{ progress: ["aspetto", "allenamento"] }]);
    expect(await rows("athlete", "update app_guides set progress = '{x}' where guide = 'studio' returning guide")).toHaveLength(0);
    expect(await rows("athlete", "select * from app_guides where guide = 'studio'")).toHaveLength(0);
    await fails("coach", `update app_guides set user_id = '${ids.stranger}'`);
  });
  it("le novità dell'app già viste sono personali e possono essere tante", async () => {
    const many = Array.from({ length: 60 }, (_, i) => `2026-12-24-${i}`);
    await rows("athlete", "insert into app_guides (user_id, guide, progress) values ($1, 'novita', $2)", [ids.athlete, many]);
    expect(await rows("athlete", "update app_guides set progress = '{a}' where guide = 'novita' returning progress")).toEqual([{ progress: ["a"] }]);
    expect(await rows("coach", "select * from app_guides where guide = 'novita'")).toHaveLength(0);
    expect(await rows("coach", "update app_guides set progress = '{}' where guide = 'novita' returning guide")).toHaveLength(0);
    await fails("coach", `insert into app_guides (user_id, guide) values ('${ids.stranger}', 'novita')`);
    await expect(rows("coach", "update app_guides set progress = $1 where guide = 'studio'", [many])).rejects.toThrow();
    await db.exec("delete from app_guides where guide = 'novita'");
  });
  it("il super amministratore vede solo le guide dello studio", async () => {
    await db.query("update profiles set is_master = true where id = $1", [ids.stranger]);
    const seen = await rows("stranger", "select guide from app_guides");
    await db.query("update profiles set is_master = false where id = $1", [ids.stranger]);
    expect(seen).toEqual([{ guide: "studio" }]);
  });
});
