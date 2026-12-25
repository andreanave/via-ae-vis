import { describe, expect, it } from "vitest";
import { SETTINGS_PAGES, settingsGroups } from "../src/app/sections.js";

describe("impostazioni a gruppi", () => {
  it("nessuna voce si perde e nessuna si ripete", () => {
    const to = settingsGroups({ athlete: true, training: true }).flatMap(g => g.pages.map(p => p.to));
    expect([...to].sort()).toEqual(SETTINGS_PAGES.filter(p => !p.coachOnly && !p.solo && !p.owns).map(p => p.to).sort());
  });
  it("l'atleta autonomo ha le sue domande e «Chi mi segue», non il consenso per il coach", () => {
    const to = settingsGroups({ athlete: true, solo: true, alone: true, owns: () => true }).flatMap(g => g.pages.map(p => p.to));
    expect(to).toEqual(expect.arrayContaining(["/report/domande", "/autonomia"]));
    expect(to).not.toContain("/ia");
  });
  it("«Configura lo studio» la vede il coach, non l'atleta né il master", () => {
    const has = who => settingsGroups(who).some(g => g.pages.some(p => p.to === "/configura"));
    expect([has({ athlete: false }), has({ athlete: true, training: true }), has({ athlete: false, master: true })]).toEqual([true, false, false]);
  });
  it("il coach non vede le voci della giornata dell'atleta", () => {
    const groups = settingsGroups({ athlete: false });
    expect(groups.map(g => g.id)).toEqual(["avvisi", "studio", "account"]);
  });
  it("senza allenamento non ci sono i giorni di allenamento", () => {
    expect(settingsGroups({ athlete: true }).flatMap(g => g.pages.map(p => p.to))).not.toContain("/allenamento/giorni");
  });
});
