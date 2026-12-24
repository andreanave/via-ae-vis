import { describe, expect, it } from "vitest";
import { expandUpcE, readableCode, sameCode, scaleCode, validGtin } from "../src/lib/barcodeScan.js";

describe("codici a barre letti dalla fotocamera", () => {
  it("accetta EAN-13, EAN-8 e UPC-A con la cifra di controllo giusta", () => {
    expect(validGtin("8001505005707")).toBe(true);
    expect(validGtin("96385074")).toBe(true);
    expect(validGtin("036000291452")).toBe(true);
  });
  it("scarta letture parziali o con la cifra di controllo sbagliata", () => {
    expect(validGtin("8001505005708")).toBe(false);
    expect(validGtin("800150500570")).toBe(false);
    expect(validGtin("abc")).toBe(false);
    expect(validGtin("")).toBe(false);
  });
});

describe("lo stesso codice scritto in modi diversi (24/12)", () => {
  it("UPC a 12 cifre e EAN a 13 con lo zero davanti sono lo stesso prodotto", () => {
    expect(sameCode("036000291452", "0036000291452")).toBe(true);
    expect(sameCode("8001505005707", "8001505005708")).toBe(false);
    expect(sameCode("", null)).toBe(false);
    expect(sameCode("a012345676", "A012345676")).toBe(true);
  });
  it("UPC-E si legge nella forma lunga", () => {
    expect(expandUpcE("04252614")).toBe("042100005264");
    expect(readableCode("04252614", "upc_e")).toBe("042100005264");
    expect(expandUpcE("04252615")).toBeNull();
  });
  it("etichetta della bilancia: 13 cifre che iniziano per 2, non i codici corti dei supermercati", () => {
    expect(scaleCode("2123456012347")).toBe(true);
    expect(scaleCode("20692285")).toBe(false);
    expect(scaleCode("8001505005707")).toBe(false);
  });
});
