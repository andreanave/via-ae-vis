import { describe, it, expect, vi } from "vitest";
import { badgeCount, badgeEnabled, setBadgeEnabled, BADGE_OFF_KEY, BADGE_OFF_URL } from "../src/lib/appBadge.js";

const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const caches = () => { const c = new Map(); return { store: c, open: async () => ({ put: async (u, r) => c.set(u, r), delete: async u => c.delete(u) }) }; };

describe("numero sull'icona", () => {
  it("è acceso di serie", () => { expect(badgeEnabled(mem())).toBe(true); });
  it("si spegne e si riaccende, anche per il service worker", async () => {
    const storage = mem(); const cacheStorage = caches(); const nav = { clearAppBadge: vi.fn(async () => {}) };
    await setBadgeEnabled(false, { storage, cacheStorage, nav });
    expect(storage.getItem(BADGE_OFF_KEY)).toBe("1");
    expect(badgeEnabled(storage)).toBe(false);
    expect(cacheStorage.store.has(BADGE_OFF_URL)).toBe(true);
    expect(nav.clearAppBadge).toHaveBeenCalled();
    await setBadgeEnabled(true, { storage, cacheStorage, nav });
    expect(badgeEnabled(storage)).toBe(true);
    expect(cacheStorage.store.has(BADGE_OFF_URL)).toBe(false);
  });
  it("mostra il numero solo se acceso e c'è qualcosa da leggere", () => {
    expect(badgeCount(3, true)).toBe(3);
    expect(badgeCount(3, false)).toBe(null);
    expect(badgeCount(0, true)).toBe(null);
  });
});
