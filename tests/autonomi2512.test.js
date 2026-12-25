import { afterEach, describe, expect, it } from "vitest";
import { sectionsFor } from "../src/app/sections.js";
import { isAlone, isLinkPage, isSolo, ownsModule, parseSolo, setSoloState } from "../src/lib/soloState.js";
import { coachSees, keepsOwn } from "../src/lib/soloConsent.js";
import { judgeSwap } from "../src/lib/foodRules.js";
import { rpcErrorMessage } from "../src/lib/rpcErrors.js";
import { attentionItems, filterPeople, inviteAddress } from "../src/lib/masterConsole.js";

const alone = { solo: true, followed: false, modules: ["training", "nutrition", "checkin"], can_leave: true, can_start: false, support_until: null };
afterEach(() => setSoloState(null));

describe("stato dell'atleta autonomo", () => {
  it("le pagine aperte da un link non si ricostruiscono quando si entra", () => {
    for (const p of ["/attiva/x", "/invito/x", "/conferma"]) expect(isLinkPage(p)).toBe(true);
    for (const p of ["/", "/accesso", "/attiva", undefined]) expect(isLinkPage(p)).toBe(false);
  });
  it("senza risposta dal database resta un atleta seguito, com'è sempre stato", () => {
    for (const raw of [null, undefined, {}, []]) { setSoloState(parseSolo(raw)); expect([isSolo(), isAlone(), ownsModule("training")]).toEqual([false, false, false]); }
  });
  it("con un coach per una parte resta autonomo sul resto e ritrova la chat", () => {
    setSoloState(parseSolo({ ...alone, followed: true, modules: ["nutrition"] }));
    expect([isSolo(), isAlone(), ownsModule("nutrition"), ownsModule("training")]).toEqual([true, false, true, false]);
    expect(sectionsFor(null).map(s => s.tab)).toContain("/messaggi");
  });
});

describe("menu", () => {
  const all = s => s.flatMap(x => x.pages.map(p => p.to));
  it("da solo: niente chat, ci sono la propria scheda e la propria dieta", () => {
    setSoloState(parseSolo(alone));
    expect(sectionsFor(null).map(s => s.tab)).toEqual(["/", "/dashboard", "/allenamento", "/alimentazione"]);
    expect(all(sectionsFor(null))).toEqual(expect.arrayContaining(["/allenamento/scheda", "/alimentazione/piano"]));
  });
  it("seguito: tutto come prima", () => {
    expect(all(sectionsFor(null))).toContain("/messaggi");
    expect(all(sectionsFor(null)).some(to => ["/allenamento/scheda", "/alimentazione/piano"].includes(to))).toBe(false);
  });
});

it("prima di accettare un coach si legge cosa vedrà e cosa resta proprio", () => {
  expect(coachSees(["checkin", "training"]).map(x => x.module)).toEqual(["training", "checkin"]);
  expect(keepsOwn(["training", "nutrition", "checkin"], ["training", "checkin"])).toEqual(["nutrition"]);
});

it("le regole sugli alimenti non nominano un coach che non c'è", () => {
  setSoloState(parseSolo(alone));
  const r = judgeSwap({ original: {}, replacement: {}, grams: 10, newGrams: 10, ctx: { candidateName: "farro soffiato zuccherato" } });
  expect(r.reason || "").not.toMatch(/coach/);
});

it("gli errori nuovi si leggono in italiano", () => {
  for (const k of ["solo_consent_required", "adult_required", "solo_closed", "files_left", "solo_private"]) expect(rpcErrorMessage({ message: k })).not.toMatch(/buon fine/);
});

it("nella Gestione chi usa l'app da solo non risulta un atleta senza coach da sistemare", () => {
  const seen = { last_seen: new Date().toISOString(), last_sign_in_at: new Date().toISOString(), role: "athlete" };
  const people = [{ ...seen, id: "a", full_name: "Sola Prova", solo: true }, { ...seen, id: "b", full_name: "Perso" }];
  expect(filterPeople(people, { filter: "unlinked" }).map(p => p.id)).toEqual(["b"]);
  expect(attentionItems({ people }).filter(i => i.filter === "unlinked").map(i => i.text)).toEqual(["Perso non ha un coach"]);
  expect(inviteAddress({ kind: "solo", invited_by: "m" }, { studios: [{ id: "s", address: "visaevis" }], members: [{ profile_id: "m", studio_id: "s" }], links: [] })).toBe(null);
});
