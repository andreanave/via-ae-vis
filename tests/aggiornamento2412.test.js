import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { canReload, reloadWhenFree } from "../src/lib/appUpdate.js";

const doc = ({ active = null, dialog = false, texts = [] } = {}) => ({
  activeElement: active && { matches: () => active === "campo" },
  querySelector: () => (dialog ? {} : null),
  querySelectorAll: () => texts.map(value => ({ value })),
});

describe("aggiornamento dell'app", () => {
  it("la versione nuova non resta in attesa delle schede aperte", () => {
    const config = readFileSync(new URL("../vite.config.js", import.meta.url), "utf8");
    expect(config).toMatch(/skipWaiting: true/);
    expect(config).toMatch(/clientsClaim: true/);
  });

  it("non ricarica mentre si scrive, con una finestra aperta o durante la seduta", () => {
    expect(canReload(doc(), "#/")).toBe(true);
    expect(canReload(doc({ active: "campo" }), "#/")).toBe(false);
    expect(canReload(doc({ dialog: true }), "#/")).toBe(false);
    expect(canReload(doc({ texts: ["ciao coach"] }), "#/messaggi/1")).toBe(false);
    expect(canReload(doc({ texts: [" "] }), "#/messaggi/1")).toBe(true);
    expect(canReload(doc(), "#/allenamento/seduta/1")).toBe(false);
    expect(canReload(doc(), "#/allenamento")).toBe(true);
  });

  it("aspetta il momento buono e ricarica una volta sola", () => {
    vi.useFakeTimers();
    const target = () => { const l = {}; return { l, addEventListener: (e, f) => { l[e] = f; }, removeEventListener: () => {} }; };
    const win = { ...target(), setInterval, clearInterval, setTimeout }, d = target();
    let free = false; const reload = vi.fn();
    reloadWhenFree({ can: () => free, reload, win, doc: d });
    vi.advanceTimersByTime(60_000);
    expect(reload).not.toHaveBeenCalled();
    free = true;
    d.l.visibilitychange();
    vi.advanceTimersByTime(90_000);
    expect(reload).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
