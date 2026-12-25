// Notifiche, installazione, guida e configurazione dello studio (24/12): la logica che non passa dal database.
import { describe, expect, it, vi } from "vitest";
vi.mock("../src/lib/supabase.js", () => ({ supabase: {} }));
import { hashLink, latestPushes, pushMessage } from "../supabase/functions/_shared/pushMessages.js";
import { ATHLETE_CATEGORIES, CATEGORY_ICONS, COACH_CATEGORIES, groupByDay } from "../src/lib/notificationKinds.js";
import { closeAsked, closeMoved, deviceSteps, guideFor, movedSeen, readAsked, wasMoved, writeAsked } from "../src/lib/guide.js";
import { installPlace, safariHasLines } from "../src/lib/install.js";
import { pushWanted } from "../src/lib/push.js";
import { doneSteps, nextStep, resumeStep } from "../src/lib/studioSetup.js";

const mem = (init = {}) => { const m = { ...init }; return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
const phone = { push: "off", standalone: true, phone: true, canPrompt: false };

describe("guida", () => {
  it("prima volta: tutto; su iPhone fuori dalla Home si installa e le notifiche vengono dopo", () => {
    expect(guideFor({ done: new Set(), device: phone })).toEqual({ kind: "benvenuto", steps: ["benvenuto", "giornata", "notifiche", "personale"] });
    expect(deviceSteps({ push: "install", standalone: false, phone: true })).toEqual(["installa"]);
    expect(deviceSteps({ push: "off", standalone: false, phone: true })).toEqual(["installa", "notifiche"]);
  });
  it("chi usava già l'app vede solo le novità; poi più niente", () => {
    expect(guideFor({ done: new Set(["benvenuto"]), device: phone })?.kind).toBe("novita");
    expect(guideFor({ done: new Set(["benvenuto", "notifiche"]), device: { ...phone, push: "on" } })).toBeNull();
  });
  it("il super amministratore non fa il benvenuto; senza dati letti nessuna finestra", () => {
    expect(guideFor({ done: new Set(), master: true, device: phone })?.kind).toBe("novita");
    expect(guideFor({ done: null, device: phone })).toBeNull();
  });
  it("chiusa con la X torna al massimo una seconda volta; finita, il telefono nuovo si richiede dopo una settimana", () => {
    const s = mem();
    writeAsked("u", s); expect(guideFor({ done: new Set(), device: phone, asked: readAsked("u", s) })).not.toBeNull();
    writeAsked("u", s); expect(guideFor({ done: new Set(), device: phone, asked: readAsked("u", s) })).toBeNull();
    const all = new Set(["benvenuto", "notifiche"]);
    closeAsked("u", s, 0);
    expect(guideFor({ done: all, device: phone, asked: readAsked("u", s), now: 86400000 })).toBeNull();
    expect(guideFor({ done: all, device: phone, asked: readAsked("u", s), now: 8 * 86400000 })?.kind).toBe("dispositivo");
  });
});

describe("dopo il link di attivazione", () => {
  const all = new Set(["benvenuto", "notifiche"]);
  const safari = { push: "install", standalone: false, phone: true, canPrompt: false };
  it("prima si toglie la vecchia icona, poi si installa; anche dentro il benvenuto", () => {
    expect(guideFor({ done: all, device: safari, moved: true })).toEqual({ kind: "trasloco", steps: ["vecchia", "installa"] });
    expect(guideFor({ done: new Set(), device: safari, moved: true }).steps).toEqual(["benvenuto", "giornata", "vecchia", "installa", "personale"]);
    expect(guideFor({ done: all, device: { ...phone, push: "on" }, moved: true }).steps).toEqual(["vecchia", "notifiche"]);
    expect(guideFor({ done: all, device: safari, moved: true, asked: { n: 2, at: 0 } })).toBeNull();
  });
  it("solo per chi ha attivato il link, sul dominio, e una volta per dispositivo", () => {
    const user = { app_metadata: { claimed_at: "2026-12-25T15:47:00Z" } };
    expect(wasMoved(user, "visaevis.navelab.it", "navelab.it")).toBe(true);
    expect(wasMoved(user, "andreanave.github.io", "navelab.it")).toBe(false);
    expect(wasMoved({ app_metadata: {} }, "visaevis.navelab.it", "navelab.it")).toBe(false);
    const s = mem();
    expect(movedSeen("u", s)).toBe(false); closeMoved("u", s); expect(movedSeen("u", s)).toBe(true);
  });
});

describe("installazione", () => {
  const at = (ua, ios = false) => installPlace(ua, ios);
  it("riconosce dove siamo", () => {
    expect(at("Mozilla/5.0 (iPhone) Version/18.0 Mobile Safari/604.1", true)).toBe("ios-safari");
    expect(at("Mozilla/5.0 (iPhone) CriOS/130 Mobile Safari/604.1", true)).toBe("ios-altro");
    expect(at("Mozilla/5.0 (iPhone) Instagram 300", true)).toBe("inapp");
    expect(at("Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile Safari/537.36")).toBe("android");
    expect(at("Mozilla/5.0 (Linux; Android 14) SamsungBrowser/25 Chrome/120")).toBe("samsung");
    expect(at("Mozilla/5.0 (Macintosh) Version/18 Safari/605")).toBe("mac-safari");
    expect(at("Mozilla/5.0 (Windows NT 10.0) Chrome/130 Safari/537")).toBe("computer");
  });
  it("da iOS 27 Condividi sta dietro alle tre righe", () => {
    expect(safariHasLines("Mozilla/5.0 (iPhone) Version/27.0 Mobile/15E148 Safari/604.1")).toBe(true);
    expect(safariHasLines("Mozilla/5.0 (iPhone) Version/26.2 Mobile/15E148 Safari/604.1")).toBe(false);
  });
});

describe("iscrizione alle notifiche", () => {
  it("è per persona; il segno vecchio passa a chi è dentro adesso", () => {
    const s = mem({ "app.push.on": "1" });
    expect(pushWanted("a", s)).toBe(true);
    expect(pushWanted("b", s)).toBe(false);
    expect(pushWanted("a", s)).toBe(true);
  });
});

describe("messaggio", () => {
  const row = (id, over = {}) => ({ id, recipient: "u", kind: "message", title: "Nuovo messaggio", link: "/messaggi/l1", created_at: `2026-12-24T10:0${id}:00Z`, ...over });
  it("una sola notifica per conversazione, con lo stesso tag", () => {
    const out = latestPushes([row(1), row(2), row(3, { link: "/messaggi/l2" })]);
    expect(out).toHaveLength(2);
    expect(pushMessage(row(1)).tag).toBe(pushMessage(row(2)).tag);
  });
  it("porta alla pagina giusta e non contiene mai il testo dei dati", () => {
    expect(hashLink("/messaggi/l1")).toContain("/messaggi/l1");
    expect(JSON.stringify(pushMessage(row(1, { body: "peso 71,4 kg" })))).not.toContain("71,4");
  });
});

describe("centro notifiche", () => {
  it("ogni categoria ha la sua icona", () => {
    for (const c of [...ATHLETE_CATEGORIES, ...COACH_CATEGORIES]) expect(CATEGORY_ICONS[c.key]).toBeTruthy();
  });
  it("divide per giorno", () => {
    const now = new Date(2026, 11, 24, 12);
    const at = (d, h) => ({ created_at: new Date(2026, 11, d, h).toISOString() });
    expect(groupByDay([at(24, 9), at(24, 8), at(23, 20), at(20, 9)], now).map(g => [g.label, g.items.length])).toEqual([["Oggi", 2], ["Ieri", 1], ["domenica 20 dicembre", 1]]);
  });
});

describe("configurazione dello studio", () => {
  it("riprende dal primo passo non visto e ignora i passi che non esistono più", () => {
    expect(resumeStep([])).toBe("aspetto");
    expect(resumeStep(["aspetto", "allenamento"])).toBe("alimentazione");
    expect(doneSteps(["vecchio", "aspetto"])).toEqual(["aspetto"]);
    expect(nextStep("atleta")).toBeNull();
  });
});
