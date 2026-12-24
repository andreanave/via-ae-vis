import { describe, expect, it } from "vitest";
import { SETTINGS_PAGES, settingsGroups } from "../src/app/sections.js";

describe("impostazioni a gruppi", () => {
  it("nessuna voce si perde e nessuna si ripete", () => {
    const to = settingsGroups({ athlete: true, training: true }).flatMap(g => g.pages.map(p => p.to));
    expect([...to].sort()).toEqual(SETTINGS_PAGES.map(p => p.to).sort());
  });
  it("il coach non vede le voci della giornata dell'atleta", () => {
    const groups = settingsGroups({ athlete: false });
    expect(groups.map(g => g.id)).toEqual(["avvisi", "account"]);
  });
  it("senza allenamento non ci sono i giorni di allenamento", () => {
    expect(settingsGroups({ athlete: true }).flatMap(g => g.pages.map(p => p.to))).not.toContain("/allenamento/giorni");
  });
});
