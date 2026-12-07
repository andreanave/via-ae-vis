import { describe, expect, it } from "vitest";
import { hasNote, linkLabel, noteLinks, noteText } from "../src/ui/NoteText.jsx";

describe("note del nutrizionista", () => {
  const nota = "Esempio di prodotto tipo da acquistare: https://www.carrefour.it/p/carrefour-bio-drink-riso-e-cocco-1-l/8012666049684.html - Gli ingredienti devono essere ridotti a acqua, sale marino.";

  it("tira fuori il link", () => {
    expect(noteLinks(nota)).toEqual(["https://www.carrefour.it/p/carrefour-bio-drink-riso-e-cocco-1-l/8012666049684.html"]);
  });

  it("toglie il link dal testo senza lasciare trattini appesi", () => {
    expect(noteText(nota)).toBe("Esempio di prodotto tipo da acquistare. Gli ingredienti devono essere ridotti a acqua, sale marino.");
  });

  it("tiene intero un testo senza link", () => {
    expect(noteText("Millefiori o acacia.")).toBe("Millefiori o acacia.");
  });

  it("non lascia briciole quando la nota è solo un link", () => {
    expect(noteText("https://esempio.it/prodotto")).toBe("");
    expect(hasNote("https://esempio.it/prodotto")).toBe(true);
    expect(hasNote("")).toBe(false);
  });

  it("non ripete lo stesso link due volte", () => {
    expect(noteLinks("a https://x.it/p e ancora https://x.it/p")).toEqual(["https://x.it/p"]);
  });

  it("scrive il link in corto: sito e, se si capisce, il prodotto", () => {
    expect(linkLabel("https://www.fage.it/prodotti/fage-total-0")).toBe("fage.it · fage total 0");
    expect(linkLabel("https://www.carrefour.it/p/x/8012666049684.html")).toBe("carrefour.it");
  });

  it("non si porta dietro la punteggiatura finale nel link", () => {
    expect(noteLinks("vedi https://esempio.it/scheda.html, poi pesa")).toEqual(["https://esempio.it/scheda.html"]);
  });
});
