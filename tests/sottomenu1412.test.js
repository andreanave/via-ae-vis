import { describe, expect, it } from "vitest";
import { inTriangle } from "../src/ui/hover.js";

// Mira verso il sottomenu (Nave 14/12): un punto tra il mouse e il bordo del sottomenu conta come «sta andando lì».
describe("inTriangle", () => {
  const a = { x: 0, y: 50 }, b = { x: 100, y: 0 }, c = { x: 100, y: 200 };
  it("riconosce un movimento in diagonale verso il sottomenu", () => {
    expect(inTriangle({ x: 40, y: 80 }, a, b, c)).toBe(true);
  });
  it("esclude un movimento all'indietro o in verticale", () => {
    expect(inTriangle({ x: -10, y: 60 }, a, b, c)).toBe(false);
    expect(inTriangle({ x: 2, y: 150 }, a, b, c)).toBe(false);
  });
});
