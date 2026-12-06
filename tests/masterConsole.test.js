// Console del master: filtri persone, stato collegamenti, cose da sistemare.
import { describe, expect, it } from "vitest";
import { attentionItems, connectionRows, filterPeople, linksOf, since } from "../src/lib/masterConsole.js";

const NOW = new Date("2026-12-05T20:00:00Z").getTime();
const ago = d => new Date(NOW - d * 864e5).toISOString();
const people = [
  { id: "m", full_name: "DuxNave", role: "professional", is_master: true, email: "m@x.it", last_sign_in_at: ago(0) },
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
    expect(rows.health.state).toBe("off");
    expect(connectionRows(null)).toEqual([]);
  });

  it("elenca cosa sistemare, prima l'urgente", () => {
    const items = attentionItems({
      people: people.filter(p => p.id !== "m"), links,
      invites: [{ accepted_at: null, expires_at: ago(1) }, { accepted_at: null, expires_at: ago(-3) }],
      members: [{ profile_id: "c", studio_id: "s" }],
      system: { cron: { active: true, last_status: "succeeded" }, alerts_late: 2, supplements_late: 1, rest_late: 0 },
      now: NOW,
    });
    expect(items.map(i => i.text)).toEqual([
      "3 avvisi in ritardo nella coda",
      "Bianca non ha un coach",
      "1 invito scaduto da rinnovare o togliere",
      "Nuovo coach non è in nessuno studio",
      "1 account mai entrato",
    ]);
    expect(attentionItems({ system: { cron: null } })[0].text).toMatch(/non è attivo/);
  });
});
