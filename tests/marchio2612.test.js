// PhysioGraph è l'app di base, Vis Æ Vis resta uno studio: da ogni indirizzo il marchio giusto, e i file ci sono davvero.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NEUTRAL_BRAND, PLATFORM, STUDIO, brandFor } from "../src/config/brand.js";

const read = f => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

describe("marchio per indirizzo", () => {
  it("solo l'indirizzo di Vis Æ Vis mostra Vis Æ Vis", () => {
    expect(brandFor("visaevis.navelab.it", "navelab.it")).toBe(STUDIO);
    for (const h of ["physiograph.navelab.it", "coaching.navelab.it", "nova.navelab.it", undefined]) expect(brandFor(h, "navelab.it")).toBe(PLATFORM);
    expect(brandFor("andreanave.github.io", "")).toBe(STUDIO);
  });

  it("chi si allena da solo vede PhysioGraph", () => expect(NEUTRAL_BRAND.brand_name).toBe("PhysioGraph"));

  it("ogni logo e icona esiste", () => {
    for (const b of [PLATFORM, STUDIO]) {
      for (const f of [...Object.values(b.icons), b.logo.onLight, b.logo.onDark, b.screenshotWide]) expect(existsSync(new URL(`../public/${f}`, import.meta.url)), f).toBe(true);
    }
  });

  it("index.html porta PhysioGraph", () => {
    const html = read("index.html");
    for (const s of [`<title>${PLATFORM.name}</title>`, PLATFORM.icons.favicon, PLATFORM.icons.touch, PLATFORM.tagline]) expect(html).toContain(s);
  });

  it("le notifiche a app chiusa usano la stessa icona di quelle a app aperta", () => {
    const line = read("public/sw-notifiche.js").match(/const NOTIFY_DIR = .*/)[0];
    const dir = hostname => new Function("self", `${line} return NOTIFY_DIR;`)({ location: { hostname } });
    for (const h of ["visaevis.navelab.it", "coaching.navelab.it", "nova.navelab.it"]) {
      const { icons } = brandFor(h, "navelab.it");
      expect([`${dir(h)}/icona-192.png`, `${dir(h)}/notifica-96.png`]).toEqual([icons.any192, icons.badge]);
    }
  });
});
