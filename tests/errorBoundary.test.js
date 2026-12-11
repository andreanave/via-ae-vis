// Errori di caricamento dopo un aggiornamento: riconosciuti per ricaricare l'app una volta sola.
import { describe, expect, it } from "vitest";
import { isChunkError } from "../src/app/ErrorBoundary.jsx";

describe("errori dei pezzi dell'app", () => {
  it("riconosce i messaggi di Chrome, Safari e Firefox", () => {
    expect(isChunkError(new TypeError("Failed to fetch dynamically imported module: https://x/assets/Agenda-1.js"))).toBe(true);
    expect(isChunkError(new TypeError("Importing a module script failed."))).toBe(true);
    expect(isChunkError(new Error("error loading dynamically imported module"))).toBe(true);
  });
  it("non scambia un errore qualunque per un aggiornamento", () => {
    expect(isChunkError(new Error("Cannot read properties of undefined"))).toBe(false);
    expect(isChunkError(null)).toBe(false);
  });
});
