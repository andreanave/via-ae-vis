// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Sessione audio di iPhone: la musica si ferma solo mentre suona la fine del recupero (Nave 7/12).
function fakeAudio() {
  const types = [];
  const session = { _t: "auto", get type() { return this._t; }, set type(v) { this._t = v; types.push(v); } };
  const node = () => ({ connect: n => n || node(), start() {}, stop() {}, type: "", frequency: { value: 0 }, gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} } });
  class AC {
    constructor() { this.state = "suspended"; this.currentTime = 0; this.destination = {}; AC.last = this; }
    resume() { this.state = "running"; return Promise.resolve(); }
    suspend() { this.state = "suspended"; return Promise.resolve(); }
    createOscillator() { return node(); }
    createGain() { return node(); }
  }
  vi.stubGlobal("navigator", { audioSession: session, userAgent: "iPhone" });
  vi.stubGlobal("window", { AudioContext: AC });
  return { types, session, AC };
}

describe("gymSignals: timer e musica", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.resetModules(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("con il timer fermo l'audio si mescola con la musica e viene rilasciato", async () => {
    const { session, AC } = fakeAudio();
    const { unlockAudio } = await import("../src/lib/gymSignals.js");
    unlockAudio();
    expect(session.type).toBe("ambient");
    await vi.advanceTimersByTimeAsync(500);
    expect(AC.last.state).toBe("suspended");
    expect(session.type).toBe("ambient");
  });

  it("mentre suona ferma la musica, poi torna come prima", async () => {
    const { session, types, AC } = fakeAudio();
    const { unlockAudio, playSound } = await import("../src/lib/gymSignals.js");
    unlockAudio();
    await vi.advanceTimersByTimeAsync(500);
    playSound("campana", { long: false, volume: 0.8, pauseMusic: true });
    expect(session.type).toBe("playback");
    await vi.advanceTimersByTimeAsync(100);
    expect(AC.last.state).toBe("running");
    await vi.advanceTimersByTimeAsync(3000);
    expect(AC.last.state).toBe("suspended");
    expect(types.at(-1)).toBe("ambient");
  });

  it("senza fermare la musica usa un suono breve sopra", async () => {
    const { session } = fakeAudio();
    const { playSound } = await import("../src/lib/gymSignals.js");
    playSound("bip", { pauseMusic: false });
    expect(session.type).toBe("transient");
  });

  it("notifica del recupero in corso: tempo che manca e orario di fine", async () => {
    fakeAudio();
    const { restProgressNotice } = await import("../src/lib/gymSignals.js");
    const now = Date.UTC(2026, 11, 7, 13, 0, 0);
    const n = restProgressNotice(now + 85_000, "Panca 3 × 8", now);
    expect(n.title).toBe("Recupero · mancano 1:25");
    expect(n.body).toMatch(/^Finisce alle \d{2}:\d{2}:\d{2} · Dopo: Panca 3 × 8$/);
  });
});
