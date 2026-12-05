// Dati delle app salute: i tre formati accettati diventano gli stessi campioni.
import { describe, expect, it } from "vitest";
import { dayOf, normalizeHealth, toIso } from "../supabase/functions/_shared/health.js";

describe("date", () => {
  it("legge il formato di Health Auto Export e tiene il giorno locale", () => {
    expect(toIso("2026-12-05 07:10:00 +0100")).toBe("2026-12-05T07:10:00+01:00");
    expect(dayOf("2026-12-05T00:30:00+01:00")).toBe("2026-12-05");
    // In UTC la mezzanotte e mezza di Roma è ancora il giorno prima: conta il giorno a Roma.
    expect(dayOf("2026-12-04T23:30:00.000Z")).toBe("2026-12-05");
    expect(toIso("2026-07-05")).toBe("2026-07-05T00:00:00+02:00");
  });
});

describe("formati", () => {
  it("semplice, da Comandi rapidi", () => {
    expect(normalizeHealth({ steps: "8123", weight: "81,2", date: "2026-12-05" })).toEqual([
      { metric: "steps", value: 8123, at: "2026-12-05T00:00:00+01:00", day: "2026-12-05", source: "comandi" },
      { metric: "weight", value: 81.2, at: "2026-12-05T00:00:00+01:00", day: "2026-12-05", source: "comandi" },
    ]);
  });

  it("Health Auto Export: passi, peso in libbre, sonno al risveglio, metriche ignote scartate", () => {
    const out = normalizeHealth({ data: { metrics: [
      { name: "step_count", units: "count", data: [{ date: "2026-12-05 00:00:00 +0100", qty: 9000 }] },
      { name: "weight_body_mass", units: "lb", data: [{ date: "2026-12-05 07:00:00 +0100", qty: 180 }] },
      { name: "sleep_analysis", units: "hr", data: [{ date: "2026-12-04 00:00:00 +0100", totalSleep: 7.4, sleepEnd: "2026-12-05 06:50:00 +0100" }] },
      { name: "blood_glucose", units: "mg/dL", data: [{ date: "2026-12-05 07:00:00 +0100", qty: 90 }] },
    ], workouts: [] } });
    expect(out).toEqual([
      { metric: "steps", value: 9000, at: "2026-12-05T00:00:00+01:00", day: "2026-12-05", source: "apple_health" },
      { metric: "weight", value: 81.6, at: "2026-12-05T07:00:00+01:00", day: "2026-12-05", source: "apple_health" },
      { metric: "sleep_hours", value: 7.4, at: "2026-12-05T06:50:00+01:00", day: "2026-12-05", source: "apple_health" },
    ]);
  });

  it("Health Connect Webhook (Android)", () => {
    const out = normalizeHealth({
      timestamp: "2026-12-05T21:00:00+01:00", timezone: "Europe/Rome",
      steps: [{ count: 812, start_time: "2026-12-05T09:00:00+01:00", end_time: "2026-12-05T09:15:00+01:00" }],
      weight: [{ kilograms: 80.9, time: "2026-12-05T07:05:00+01:00" }],
      sleep: [{ session_end_time: "2026-12-05T06:40:00+01:00", duration_seconds: 25200, stages: [] }],
      resting_heart_rate: [{ bpm: 54, time: "2026-12-05T06:40:00+01:00" }],
      heart_rate_variability: [{ rmssd_millis: 48, time: "2026-12-05T06:40:00+01:00" }],
      active_calories: [{ calories: 420, start_time: "2026-12-05T00:00:00+01:00", end_time: "2026-12-05T21:00:00+01:00" }],
    });
    expect(out.map(s => [s.metric, s.value, s.day])).toEqual([
      ["steps", 812, "2026-12-05"], ["weight", 80.9, "2026-12-05"], ["sleep_hours", 7, "2026-12-05"],
      ["resting_hr", 54, "2026-12-05"], ["hrv", 48, "2026-12-05"], ["active_kcal", 420, "2026-12-05"],
    ]);
    expect(out.every(s => s.source === "health_connect")).toBe(true);
  });

  it("dati non validi diventano un elenco vuoto", () => {
    expect(normalizeHealth(null)).toEqual([]);
    expect(normalizeHealth({ steps: "tanti" })).toEqual([]);
  });
});

describe("Comandi rapidi: valori come testo", () => {
  it("legge unità, virgola decimale e separatore delle migliaia", async () => {
    const { looseNumber } = await import("../supabase/functions/_shared/health.js");
    expect(looseNumber("weight", "81,2 kg")).toBe(81.2);
    expect(looseNumber("steps", "8.123 passi")).toBe(8123);
    expect(looseNumber("steps", "8123")).toBe(8123);
    expect(looseNumber("steps", 9500)).toBe(9500);
    expect(looseNumber("sleep_hours", "7.5")).toBe(7.5);
    expect(looseNumber("weight", "kg")).toBeNull();
  });
});
