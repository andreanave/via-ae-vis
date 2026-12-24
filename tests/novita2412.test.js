// Novità dell'app (Nave 24/12): formato dei file in src/novita e scelta di cosa mostrare a ognuno.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AUDIENCES, RELEASES, audienceOf, pendingReleases, readLocalSeen, releasesFor, seenAfter, writeLocalSeen } from "../src/lib/appNews.js";
import { flatPages, MASTER_NAV } from "../src/app/proNav.js";

// Pagine che esistono in App.jsx, con chi le vede.
const app = readFileSync("src/app/App.jsx", "utf8").split("\n").filter(l => l.includes("<Route path=") && !l.includes("Navigate to"));
const opens = (to, who) => {
  const path = to.split("?")[0];
  if (path === "/") return who !== "master";
  if (path.startsWith("/gestione")) return who === "master" && flatPages(MASTER_NAV).some(i => i.to === path);
  const line = app.find(l => l.includes(`path="${path}"`)) || "";
  if (!line) return false;
  if (line.includes("{!isProfessional &&")) return who === "atleta";
  if (line.includes("!actor.isMaster")) return who === "coach";
  return !line.includes("{isProfessional &&") || who !== "atleta";
};

describe("file delle novità", () => {
  it("ce n'è almeno uno", () => expect(RELEASES.length).toBeGreaterThan(0));
  it.each(RELEASES.map(r => [r.id, r]))("%s", (id, r) => {
    expect(id).toMatch(/^\d{4}-\d{2}-\d{2}-[a-z0-9-]+$/);
    expect(id.slice(0, 10)).toBe(r.date);
    expect(r.items.length).toBeGreaterThan(0);
    for (const i of r.items) {
      expect(i.icon, `icona di «${i.title}»`).toBeTruthy();
      expect(i.for.length > 0 && i.for.every(a => AUDIENCES.includes(a)), `for di «${i.title}»`).toBe(true);
      expect(i.title.length, i.title).toBeLessThanOrEqual(40);
      expect(i.text.length, i.text).toBeLessThanOrEqual(120);
      expect(`${i.title} ${i.text}`).not.toMatch(/\bPR\b|#\d|database|migrazion|\bbug\b|\bRLS\b/i);
      if (i.module) expect(["training", "nutrition", "checkin"]).toContain(i.module);
      if (i.to) for (const who of i.for) expect(opens(i.to, who), `«${i.title}»: ${i.to} non si apre per ${who}`).toBe(true);
    }
    for (const who of AUDIENCES) {
      const titles = r.items.filter(i => i.for.includes(who)).map(i => i.title);
      expect(new Set(titles).size, `titoli doppi per ${who}`).toBe(titles.length);
    }
  });
});

const item = (title, extra = {}) => ({ for: ["atleta"], title, text: "", ...extra });
const releases = [
  { id: "c", date: "2026-12-26", items: [item("Dieta", { module: "nutrition" }), item("Coach", { for: ["coach"] })] },
  { id: "b", date: "2026-12-24", items: [item("Tutti", { for: ["atleta", "coach"] })] },
  { id: "a", date: "2026-10-01", items: [item("Vecchia")] },
];
const pending = o => pendingReleases({ audience: "atleta", modules: new Set(["nutrition"]), seen: new Set(), joined: "2026-01-01T10:00:00Z", today: "2026-12-27", releases, ...o }).map(r => r.id);

describe("cosa mostrare", () => {
  it("solo quelle non viste e recenti", () => {
    expect(pending()).toEqual(["c", "b"]);
    expect(pending({ seen: new Set(["c"]) })).toEqual(["b"]);
    expect(pending({ seen: new Set(["c", "b"]) })).toEqual([]);
  });
  it("chi si è iscritto dopo non le vede", () => {
    expect(pending({ joined: "2026-12-24T08:00:00Z" })).toEqual(["c"]);
    expect(pending({ joined: "2026-12-27T08:00:00Z" })).toEqual([]);
  });
  it("ognuno le sue, e solo dei moduli attivi", () => {
    expect(pending({ modules: new Set(["training"]) })).toEqual(["b"]);
    expect(pending({ audience: "master" })).toEqual([]);
    expect(releasesFor("coach", null, releases).map(r => r.items.map(i => i.title))).toEqual([["Coach"], ["Tutti"]]);
    expect([{ isMaster: true, role: "professional" }, { role: "professional" }, { role: "athlete" }].map(audienceOf)).toEqual(["master", "coach", "atleta"]);
  });
  it("quello che si salva non cresce per sempre", () => {
    expect(seenAfter(new Set(["a", "b", "sparita"]), ["c"], "2026-12-27", releases)).toEqual(["c", "b"]);
  });
  it("copia sul dispositivo, una per persona", () => {
    const m = new Map(), s = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
    writeLocalSeen("u1", ["b"], s);
    expect(readLocalSeen("u1", s)).toEqual(["b"]);
    expect(readLocalSeen("u2", s)).toEqual([]);
  });
});
