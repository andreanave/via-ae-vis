import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { hintsFor, noContacts } from "../src/lib/fieldHints.js";
import { cleanNumber, numberText, parseNumber } from "../src/lib/numberText.js";
import { isTypingField } from "../src/lib/keyboard.js";

describe("tastiera e suggerimenti per tipo di campo (23/12)", () => {
  it("ricerche: niente correttore né maiuscola, tasto Cerca", () => {
    expect(hintsFor({ type: "search" })).toEqual({ autocapitalize: "none", autocorrect: "off", spellcheck: "false", autocomplete: "off", enterkeyhint: "search" });
  });
  it("numeri, link, e-mail e sigle non hanno suggerimenti di testo", () => {
    for (const f of [{ inputMode: "decimal" }, { inputMode: "numeric" }, { placeholder: "https://…" }, { placeholder: "#1C3D32" }, { placeholder: "3-1-1" }, { placeholder: "2 o 1-0" }]) {
      expect(hintsFor(f)).toMatchObject({ autocorrect: "off", autocapitalize: "none", autocomplete: "off" });
    }
    expect(hintsFor({ placeholder: "https://t.me/…" }).inputmode).toBe("url");
    expect(hintsFor({ type: "email" })).toMatchObject({ inputmode: "email", autocorrect: "off" });
    expect(hintsFor({ type: "email" }).autocomplete).toBeUndefined();
  });
  it("testo libero: correttore e maiuscola, ma mai i contatti del telefono", () => {
    expect(hintsFor({ tag: "textarea", placeholder: "Es. febbre" })).toEqual({ autocomplete: "off", autocapitalize: "sentences", spellcheck: "true" });
    expect(hintsFor({ placeholder: "Es. Gara di marzo" })).toMatchObject({ autocomplete: "off", autocapitalize: "sentences" });
    expect(hintsFor({ autoComplete: "name" })).toEqual({ autocapitalize: "words", spellcheck: "false" });
    expect(hintsFor({ type: "checkbox" })).toEqual({});
  });
  it("iPhone non propone i contatti: nome «search» a tutti i campi liberi, mai a quelli con i dati della persona", () => {
    expect(noContacts({ autocomplete: "off", type: "text" })).toBe(true);
    expect(noContacts({ autocomplete: "off", type: "search" })).toBe(true);
    for (const f of [{ autocomplete: "name" }, { autocomplete: "off", name: "keep", type: "radio" }, { autocomplete: "off", type: "date" }, { autocomplete: "current-password", type: "password" }, { type: "email" }]) expect(noContacts(f)).toBe(false);
  });
});

describe("numeri scritti a mano", () => {
  it("accetta virgola e punto, scarta il resto", () => {
    expect(cleanNumber("12.5", true)).toBe("12,5");
    expect(cleanNumber("12,5,3 g", true)).toBe("12,53");
    expect(cleanNumber("120 g")).toBe("120");
    expect(cleanNumber("12,5")).toBe("12");
    expect(parseNumber("12,5")).toBe(12.5);
    expect(parseNumber("")).toBe(null);
    expect(parseNumber(",")).toBe(null);
    expect(numberText(2.5)).toBe("2,5");
    expect(numberText(null)).toBe("");
  });
  it("nell'app non resta nessun type=\"number\": su iPhone scarta la virgola", () => {
    const files = readdirSync("src", { recursive: true }).filter(f => String(f).endsWith(".jsx"));
    expect(files.filter(f => /<input[^>]*type="number"/.test(readFileSync(`src/${f}`, "utf8")))).toEqual([]);
  });
});

describe("tastiera del telefono", () => {
  it("date, orari e tendine aprono una rotella: non contano come tastiera aperta", () => {
    for (const type of ["date", "time", "datetime-local", "checkbox"]) expect(isTypingField({ tagName: "INPUT", type })).toBe(false);
    expect(isTypingField({ tagName: "SELECT", type: "select-one" })).toBe(false);
    expect(isTypingField({ tagName: "INPUT", type: "search" })).toBe(true);
    expect(isTypingField({ tagName: "TEXTAREA", type: "textarea" })).toBe(true);
  });
});
