import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { COACH_NAV, COACH_PHONE_NAV, MASTER_NAV, flatNav, flatPages, navActive, pageTabs, phoneNavFor } from "../src/app/proNav.js";

// Le quattordici schermate che il coach aveva nel menu prima del 24/12: nessuna deve sparire.
const ALL = ["/", "/agenda", "/settimana-atleti", "/riepilogo", "/quote", "/chiedi", "/messaggi", "/comunicati", "/community", "/esercizi", "/catalogo", "/ricettario", "/esporta", "/metodo"];

describe("menu del coach più corto (24/12)", () => {
  it("sei voci su computer, e tutte le schermate restano raggiungibili ovunque", () => {
    expect(flatNav(COACH_NAV).map(i => i.label)).toEqual(["Atleti", "Agenda", "Messaggi", "Quote", "Archivio", "Studio"]);
    expect(flatPages(COACH_NAV).map(i => i.to).sort()).toEqual([...ALL].sort());
    expect(flatNav(COACH_PHONE_NAV).map(i => i.to).sort()).toEqual([...ALL].sort());
  });
  it("ogni schermata tiene accesa una voce sola", () => {
    for (const to of [...ALL, "/atleti/1", "/messaggi/1"]) expect(flatNav(COACH_NAV).filter(i => navActive(i, to))).toHaveLength(1);
  });
  it("linguette: le schermate della voce, non nella scheda dell'atleta né dove la voce è una sola", () => {
    expect(pageTabs(COACH_NAV, "/riepilogo").tabs.map(t => t.label)).toEqual(["Elenco atleti", "Settimana", "Riepilogo", "Chiedi ai dati"]);
    expect(pageTabs(COACH_NAV, "/messaggi/1").tabs.map(t => t.label)).toEqual(["Chat", "Comunicati", "Community"]);
    for (const p of ["/atleti/1", "/agenda", "/quote", "/notifiche"]) expect(pageTabs(COACH_NAV, p)).toBe(null);
    for (const to of ALL) {
      const strip = pageTabs(COACH_NAV, to);
      if (strip) expect(strip.tabs.filter(t => navActive(t, to))).toHaveLength(1);
    }
  });
  it("la ricerca trova le schermate col loro nome", () => {
    expect(flatPages(COACH_NAV).find(i => i.to === "/esercizi").label).toBe("Esercizi");
    expect(flatPages(COACH_NAV).find(i => i.to === "/messaggi").label).toBe("Chat");
  });
  it("il telefono ha la barra di prima, il master il suo menu", () => {
    expect(flatNav(phoneNavFor({})).filter(i => i.tab).map(i => i.to)).toEqual(["/", "/agenda", "/settimana-atleti", "/messaggi"]);
    expect(phoneNavFor({ isMaster: true })).toBe(MASTER_NAV);
    expect(pageTabs(MASTER_NAV, "/gestione")).toBe(null);
  });
  it("stile: niente colori scritti a mano", () => {
    const css = readFileSync(new URL("../src/styles/coach-2412.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css.match(/#[0-9a-f]{3,8}(?=[\s;,)])/gi) || []).toEqual([]);
  });
});
