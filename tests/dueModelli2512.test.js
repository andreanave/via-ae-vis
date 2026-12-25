// Due IA gratuite (Nave 25/12): l'app sceglie il modello, il leggero è la riserva, i consumi si contano ai prezzi giusti.
import { describe, expect, it } from "vitest";
import { ADVANCED_UNTIL, isHardMeal, neurons, roomForAdvanced } from "../supabase/functions/_shared/aiQuota.js";
import { CLOUDFLARE_ADVANCED, CLOUDFLARE_MODEL, aiFromEnv } from "../supabase/functions/_shared/aiProviders.js";
import { estimateWith } from "../supabase/functions/_shared/mealRun.js";
import { usageByDay } from "../src/lib/aiUsage.js";

const CF = { AI_MEAL_ENABLED: "true", CLOUDFLARE_ACCOUNT_ID: "acc", CLOUDFLARE_AI_TOKEN: "t" };
const env = o => k => o[k];
const model = (name, result) => { const m = { model: name, calls: 0, complete: async () => { m.calls++; if (result instanceof Error) throw result; return { tokensIn: 100, tokensOut: 50, finish: "stop", text: result }; } }; return m; };
const read = raw => (raw === "buona" ? { readable: true, items: [1] } : { error: "malformed" });

describe("quale modello", () => {
  it("avanzato per foto e pasti con più cose, leggero per i pasti semplici o tutti pesati", () => {
    expect(isHardMeal({ text: "due peperoni in bagna cauda, un pugnetto di funghi, due piatti di agnolotti in brodo e mezzo piatto di brasato" })).toBe(true);
    expect(isHardMeal({ photos: 1 })).toBe(true);
    expect(isHardMeal({ text: "una pizza margherita e una birra" })).toBe(false);
    expect(isHardMeal({ text: "150 g di pollo, 80 g di riso, 10 g di olio" })).toBe(false);
    expect(isHardMeal({ text: "1,5 litri di acqua" })).toBe(false);
  });

  it("si ferma quando la quota gratuita è quasi finita o non si riesce a leggerla", () => {
    const row = { provider: `cloudflare:${CLOUDFLARE_ADVANCED}`, tokens_in: 1200, tokens_out: 800 };
    const max = Math.ceil(ADVANCED_UNTIL / neurons(1200, 800, row.provider));
    expect(roomForAdvanced([])).toBe(true);
    expect(roomForAdvanced(Array(max - 1).fill(row))).toBe(true);
    expect(roomForAdvanced(Array(max).fill(row))).toBe(false);
    expect(roomForAdvanced(null)).toBe(false);
  });

  it("dai segreti: avanzato predefinito, un altro, o spento; con un altro fornitore non c'è", () => {
    const ai = aiFromEnv(env(CF));
    expect([ai.model, ai.advanced.model]).toEqual([CLOUDFLARE_MODEL, CLOUDFLARE_ADVANCED]);
    expect(aiFromEnv(env({ ...CF, AI_ADVANCED_MODEL: "@cf/x/y" })).advanced.model).toBe("@cf/x/y");
    expect(aiFromEnv(env({ ...CF, AI_ADVANCED_MODEL: "off" })).advanced).toBeUndefined();
    expect(aiFromEnv(env({ ...CF, AI_PROVIDER: "openai", AI_API_URL: "https://x.it", AI_API_KEY: "k", AI_MODEL: "m" })).advanced).toBeUndefined();
    // Il nome salvato in ai_usage è lungo al massimo 40 caratteri: deve restare riconoscibile per i prezzi.
    expect(neurons(0, 1e6, `cloudflare:${CLOUDFLARE_ADVANCED}`.slice(0, 40))).toBeCloseTo(290909);
  });
});

describe("il leggero fa da riserva", () => {
  it("se l'avanzato risponde bene il leggero non parte", async () => {
    const light = model("L", "buona"), advanced = model("A", "buona");
    expect(await estimateWith({ light, advanced, messages: [], read })).toMatchObject({ model: "A", tokensIn: 100, fallback: "" });
    expect(light.calls).toBe(0);
  });
  it("errore o risposta non valida: una stima arriva lo stesso, e i consumi dell'avanzato restano contati", async () => {
    const down = await estimateWith({ light: model("L", "buona"), advanced: model("A", Object.assign(new Error(), { status: 503 })), messages: [], read });
    expect(down).toMatchObject({ model: "L", tokensIn: 100, fallback: "503", estimate: { readable: true } });
    const bad = await estimateWith({ light: model("L", "buona"), advanced: model("A", "boh"), messages: [], read });
    expect(bad).toMatchObject({ model: "A", tokensIn: 200, fallback: "malformed stop", estimate: { readable: true } });
  });
  it("senza avanzato lavora il leggero, e il suo errore si vede", async () => {
    expect((await estimateWith({ light: model("L", "buona"), messages: [], read })).model).toBe("L");
    await expect(estimateWith({ light: model("L", Object.assign(new Error("x"), { status: 429 })), messages: [], read })).rejects.toMatchObject({ status: 429 });
  });
});

it("Gestione: neuroni del giorno ai prezzi di ciascun modello", () => {
  const a = `cloudflare:${CLOUDFLARE_ADVANCED}`, l = `cloudflare:${CLOUDFLARE_MODEL}`;
  const [d] = usageByDay([
    { day: "2026-12-26", kind: "text", status: "ok", provider: a, analyses: 1, tokens_in: 1000, tokens_out: 1000 },
    { day: "2026-12-26", kind: "query", status: "ok", provider: l, analyses: 1, tokens_in: 1000, tokens_out: 1000 },
  ]);
  expect(d.neurons).toBe(Math.round(332 + 36.4));
  expect(d.providers).toEqual([a, l]);
});
