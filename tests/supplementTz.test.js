// Revisione 5/12 sera: gli avvisi integratori usano il fuso del piano (Roma) per orario e giorno, ovunque sia il telefono.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseFiberPlan } from "../src/lib/fiber/parseFiber.js";
import { supplementSchedule, zonedInstant } from "../src/lib/push.js";

const content = parseFiberPlan(readFileSync("tests/fixtures/fiber-finto.txt", "utf8"), { fileName: "3-Prova-Alimentazione-da-2-Marzo-27.pdf" });

describe("integratori nel fuso del piano", () => {
  it("converte l'ora di Roma in istante, con ora solare e legale", () => {
    expect(zonedInstant(2026, 12, 5, 20, 30).toISOString()).toBe("2026-12-05T19:30:00.000Z");
    expect(zonedInstant(2027, 7, 1, 20, 30).toISOString()).toBe("2027-07-01T18:30:00.000Z");
    expect(zonedInstant(2027, 3, 28, 3, 0).toISOString()).toBe("2027-03-28T01:00:00.000Z");
  });

  it("ogni avviso cade all'ora indicata a Roma nel giorno indicato", () => {
    const items = supplementSchedule({ content, times: {} }, new Date("2027-03-01T08:00:00Z"));
    expect(items.length).toBeGreaterThan(0);
    for (const it of items) {
      const rome = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome", dateStyle: "short" }).format(new Date(it.due));
      expect(rome).toBe(it.day);
    }
  });
});
