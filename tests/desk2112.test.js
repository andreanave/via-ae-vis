import { describe, expect, it } from "vitest";
import { nextSort, sortRows } from "../src/ui/desk/sortRows.js";
import { searchPalette } from "../src/ui/desk/paletteSearch.js";
import { sizeFor } from "../src/ui/desk/useDesk.js";
import { COACH_NAV, MASTER_NAV, flatNav, flatPages, isProRoot, navActive, proNavFor } from "../src/app/proNav.js";

const cols = [{ key: "n", sort: r => r.n }, { key: "w", sort: r => r.w, first: "desc" }];
const rows = [{ n: "Éric", w: 2 }, { n: "anna", w: null }, { n: "Bea", w: 9 }];
import { agendaLanes } from "../src/lib/agenda.js";

describe("tabella della console", () => {
  it("ordina con l'alfabeto italiano e lascia i vuoti in fondo in entrambi i versi", () => {
    expect(sortRows(rows, cols, { key: "n", dir: "asc" }).map(r => r.n)).toEqual(["anna", "Bea", "Éric"]);
    expect(sortRows(rows, cols, { key: "w", dir: "asc" }).map(r => r.w)).toEqual([2, 9, null]);
    expect(sortRows(rows, cols, { key: "w", dir: "desc" }).map(r => r.w)).toEqual([9, 2, null]);
  });
  it("il primo clic usa il verso della colonna, il secondo inverte", () => {
    const a = nextSort(null, cols[1]);
    expect(a).toEqual({ key: "w", dir: "desc" });
    expect(nextSort(a, cols[1]).dir).toBe("asc");
  });
});

describe("ricerca rapida", () => {
  const people = [{ id: "1", full_name: "Giulia Rossi", nickname: "Giuli", modules: ["training"] }, { id: "2", full_name: "Niccolò Rossi", modules: ["training", "nutrition"] }];
  const pages = flatPages(COACH_NAV);
  const to = q => searchPalette(q, { people, pages }).map(x => x.to);
  it("trova per nome e cognome senza accenti", () => {
    expect(to("rossi")).toEqual(["/atleti/1", "/atleti/2"]);
    expect(to("niccolo ro")[0]).toBe("/atleti/2");
  });
  it("nome più sezione porta alla sezione, solo se il modulo è attivo", () => {
    expect(to("giulia chat")).toEqual(["/atleti/1?sezione=chat"]);
    expect(to("giulia dieta")).toEqual([]);
    expect(to("niccolò dieta")).toEqual(["/atleti/2?sezione=nutrizione"]);
  });
  it("trova le pagine anche con parole vicine", () => {
    expect(to("appunt")).toContain("/agenda");
    expect(to("")).toEqual([]);
  });
});

describe("menu della console", () => {
  it("Gestione solo per il master che non sta guardando come un altro", () => {
    const has = o => flatNav(proNavFor(o)).some(i => i.to === "/gestione");
    expect(has({ isMaster: true })).toBe(true);
    expect(has({ isMaster: true, viewAs: { id: "x" } })).toBe(false);
    expect(has({})).toBe(false);
  });
  it("la barra in basso c'è solo nelle schermate principali", () => {
    expect(isProRoot(COACH_NAV, "/agenda")).toBe(true);
    expect(isProRoot(COACH_NAV, "/atleti/1")).toBe(false);
    expect(isProRoot(COACH_NAV, "/messaggi/1")).toBe(false);
  });
  it("le schermate sotto una voce la tengono accesa, si cercano e nel menu non si vedono", () => {
    const item = { to: "/altro", label: "Altro", pages: [{ to: "/registro", label: "Registro" }] };
    const nav = [{ label: "A", items: [{ to: "/", label: "Casa", end: true }, item] }];
    expect(["/altro", "/altro/1", "/registro", "/registro/3", "/registrone", "/"].map(p => navActive(item, p))).toEqual([true, true, true, true, false, false]);
    expect(navActive(nav[0].items[0], "/registro")).toBe(false);
    expect(flatNav(nav).map(i => i.to)).toEqual(["/", "/altro"]);
    expect(flatPages(nav).map(i => i.to)).toEqual(["/", "/altro", "/registro"]);
    expect(isProRoot(nav, "/registro")).toBe(true);
  });
  it("soglie telefono, tablet, computer", () => {
    expect([390, 699, 700, 1199, 1200].map(sizeFor)).toEqual(["phone", "phone", "tablet", "tablet", "desk"]);
  });
});

describe("agenda a ore", () => {
  const at = (h, m = 0, duration_min = 60) => ({ start: new Date(2026, 11, 22, h, m).toISOString(), duration_min });
  it("affianca solo gli appuntamenti che si sovrappongono", () => {
    const r = agendaLanes([at(11, 30), at(10), at(10, 30), at(15)]);
    expect(r.map(x => [x.from, x.lane, x.lanes])).toEqual([[600, 0, 2], [630, 1, 2], [690, 0, 1], [900, 0, 1]]);
  });
  it("riusa la colonna che si libera e dà almeno 15 minuti a ogni voce", () => {
    const r = agendaLanes([at(9, 0, 120), at(9, 0, 30), at(9, 30, 30), at(23, 50, 5)]);
    expect(r.map(x => [x.lane, x.lanes])).toEqual([[0, 2], [1, 2], [1, 2], [0, 1]]);
    expect(r[3].to).toBe(1440);
  });
});

describe("menu del super amministratore", () => {
  it("ha solo la Gestione; con «Vedi come» torna il menu del coach", () => {
    expect(proNavFor({ isMaster: true })).toBe(MASTER_NAV);
    expect(flatNav(MASTER_NAV).every(i => i.to.startsWith("/gestione"))).toBe(true);
    expect(proNavFor({ isMaster: true, viewAs: { id: "1" } })).toBe(COACH_NAV);
  });
  it("cinque voci, tutte nella barra del telefono; il resto si trova sotto Piattaforma e con la ricerca", () => {
    expect(flatNav(MASTER_NAV).map(i => i.label)).toEqual(["Panoramica", "Persone", "Studi", "Quote", "Piattaforma"]);
    expect(flatNav(MASTER_NAV).every(i => i.tab)).toBe(true);
    const on = p => flatNav(MASTER_NAV).filter(i => navActive(i, p)).map(i => i.label);
    expect(on("/gestione/inviti/coach")).toEqual(["Persone"]);
    for (const p of ["controlli", "avvisi", "ia", "contenuti", "sistema", "registro"]) expect(on(`/gestione/${p}`)).toEqual(["Piattaforma"]);
    expect(searchPalette("doppioni", { people: [], pages: flatPages(MASTER_NAV) }).map(x => x.to)).toContain("/gestione/controlli");
  });
  it("la ricerca apre la scheda di gestione della persona, senza le sezioni del coach", () => {
    const people = [{ id: "1", full_name: "Giulia Rossi", to: "/gestione/persone/1" }];
    expect(searchPalette("giulia", { people, pages: [] }).map(x => x.to)).toEqual(["/gestione/persone/1"]);
    expect(searchPalette("giulia chat", { people, pages: [] })).toEqual([]);
  });
});
