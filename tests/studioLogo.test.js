// Lettura del logo di uno studio: margini vuoti e tema sbagliato (la conversione vera si prova nel browser).
import { describe, expect, it } from "vitest";
import { logoAdvice, measureLogo } from "../src/lib/studioLogo.js";

const image = (width, height, paint) => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(paint(x, y), (y * width + x) * 4);
  return { data, width, height };
};
const ink = (c, clear = true) => image(20, 10, (x, y) => (x >= 4 && x < 14 && y >= 3 && y < 7 ? [c, c, c, 255] : clear ? [0, 0, 0, 0] : [120, 120, 120, 255]));

describe("logo dello studio", () => {
  it("trova il disegno dentro i margini trasparenti", () => {
    expect(measureLogo(ink(0)).box).toEqual({ x: 4, y: 3, width: 10, height: 4 });
    expect(measureLogo(image(4, 4, () => [0, 0, 0, 0]))).toBeNull();
  });
  it("avvisa quando il logo sparirebbe sul fondo, non quando ha uno sfondo suo", () => {
    expect(logoAdvice("logo_light_url", measureLogo(ink(255)))).toMatch(/tema scuro/);
    expect(logoAdvice("logo_dark_url", measureLogo(ink(10)))).toMatch(/versione chiara/);
    expect(logoAdvice("logo_light_url", measureLogo(ink(10)))).toBeNull();
    expect(logoAdvice("logo_light_url", measureLogo(ink(255, false)))).toBeNull();
    expect(logoAdvice("icon_url", measureLogo(ink(255)))).toBeNull();
  });
});
