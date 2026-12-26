// Centro di controllo (Nave 26/12): un solo master apre le console di tutti gli studi, e PhysioGraph ha i suoi colori.
import { afterEach, describe, expect, it, vi } from "vitest";
import { PLATFORM, STUDIO } from "../src/config/brand.js";
import { studioConsoles } from "../src/lib/masterConsole.js";
import { contrastRatio, onAccentFor } from "../src/ui/theme.js";

const person = (id, more = {}) => ({ id, full_name: id, role: "professional", ...more });
const data = {
  people: [person("m", { is_master: true }), person("titolare"), person("coach"), person("fermo", { suspended_at: "2026-12-01" }), person("sola"), person("a1", { role: "athlete" })],
  studios: [{ id: "s2", name: "Zeta" }, { id: "s1", name: "Alfa srl", brand_name: "Alfa" }, { id: "s3", name: "Beta" }, { id: "s4", name: "Gamma", suspended_at: "2026-12-01" }],
  members: [
    { studio_id: "s1", profile_id: "coach", role: "member" }, { studio_id: "s1", profile_id: "titolare", role: "owner" }, { studio_id: "s1", profile_id: "a1", role: "member" },
    { studio_id: "s2", profile_id: "fermo", role: "owner" }, { studio_id: "s2", profile_id: "sola", role: "member" },
    { studio_id: "s3", profile_id: "m", role: "owner" }, { studio_id: "s4", profile_id: "coach", role: "owner" },
  ],
  links: [{ athlete_id: "a1", professional_id: "coach", status: "active" }],
};

describe("Console degli studi", () => {
  const all = Object.fromEntries(studioConsoles(data).map(c => [c.name, c]));
  it("in ordine di nome, con il nome mostrato nell'app", () => expect(Object.keys(all)).toEqual(["Alfa", "Beta", "Gamma", "Zeta"]));
  it("si apre dal titolare o, se è sospeso, dal primo coach che può entrare", () => {
    expect(all.Alfa.person.id).toBe("titolare");
    expect(all.Alfa).toMatchObject({ coaches: 2, athletes: 1 });
    expect(all.Zeta.person.id).toBe("sola");
  });
  it("mai dal master, e niente console per uno studio sospeso", () => {
    expect(all.Beta.person).toBeNull();
    expect(all.Gamma.person).toBeNull();
  });
});

describe("Colori di PhysioGraph", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });
  const themeAt = async hostname => {
    vi.resetModules();
    vi.stubEnv("VITE_STUDIO_DOMAIN", "navelab.it");
    vi.stubGlobal("location", { hostname });
    return import("../src/ui/theme.js");
  };
  it("nero e grigio all'indirizzo della piattaforma, il colore scelto dentro gli studi", async () => {
    const t = await themeAt("physiograph.navelab.it");
    expect(t.accentFor("light", null)).toBe("#141413");
    expect(t.brandTints(null)["--brand-deep"]).toBe(PLATFORM.tints.deep);
    expect(t.accentFor("light", "#1c3d32")).toBe("#1c3d32");
    expect(t.brandTints("#1c3d32")).toEqual({}); // il verde ha i suoi toni nei CSS, da qualunque indirizzo
  });
  it("Vis Æ Vis resta com'era", async () => {
    const t = await themeAt("visaevis.navelab.it");
    expect(t.accentFor("light", null)).toBe(STUDIO.accent.light);
    expect(STUDIO.accent.light).toBe("#1c3d32");
    expect(t.brandTints(null)).toEqual({});
  });
  it("il testo sui pulsanti si legge", () => {
    for (const c of Object.values(PLATFORM.accent)) expect(contrastRatio(c, onAccentFor(c))).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(PLATFORM.tints.deep, "#eef1ec")).toBeGreaterThanOrEqual(8);
    expect(contrastRatio(PLATFORM.tints.mid, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(PLATFORM.tints.soft, "#1c1c1b")).toBeGreaterThanOrEqual(9);
  });
});
