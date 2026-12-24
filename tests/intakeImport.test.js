// Editor del questionario e importazione da file (24/12): solo domande finte, mai anamnesi vere.
import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { BASE_FORM, isShown, questionsOf } from "../src/lib/intake.js";
import { addQuestion, cleanForm, conditionText, duplicateQuestion, mapsFor, moveToSection, removeQuestion, updateQuestion } from "../src/lib/intakeEdit.js";
import { buildForm, formSheet, guessType, lostLinks, markKnown, parseSheets, parseText, pdfLines, parseLines, questionFrom, readIntakeFile } from "../src/lib/intakeImport.js";
import { csvRows, docxLines, unzip, xlsxSheets } from "../src/lib/officeText.js";
import { buildXlsx, crc32, zip } from "../src/lib/xlsx.js";

const get = (form, key) => questionsOf(form).find(q => q.key === key);
const brief = r => r.items.map(x => (x.kind === "section" ? `# ${x.title}` : `${x.label} [${x.type}${x.unit ? ` ${x.unit}` : ""}${x.options ? `: ${x.options.join("|")}` : ""}]`));

describe("editor del questionario", () => {
  it("cambiando tipo restano solo i dati che servono", () => {
    let f = updateQuestion(BASE_FORM, "weight", { type: "text" });
    expect(get(f, "weight")).not.toHaveProperty("unit");
    expect(get(f, "weight")).not.toHaveProperty("maps_to");
    f = updateQuestion(BASE_FORM, "city", { type: "choice" });
    expect(get(f, "city").options).toEqual(["", ""]);
    expect(cleanForm(f).problem).toMatchObject({ key: "city" });
  });
  it("tolta la domanda da cui dipendono, le altre si vedono sempre", () => {
    const f = removeQuestion(BASE_FORM, "smoke");
    expect(isShown(get(f, "smoke_what"), {})).toBe(true);
    expect(get(f, "alcohol_what").show_if).toEqual({ key: "teetotal", is: "no" });
  });
  it("una scelta riscritta porta con sé le domande che dipendono da lei", () => {
    const f = updateQuestion(BASE_FORM, "occupation", { options: ["Studio", "Lavoro", "Altro ancora"] });
    expect(get(f, "occupation_other").show_if.is).toBe("Altro ancora");
    expect(conditionText(f, get(f, "smoke_what"))).toBe("Solo se «Fumi?»: Sì");
  });
  it("una copia non porta il collegamento all'app; ogni collegamento si usa una volta", () => {
    const { form, key } = duplicateQuestion(BASE_FORM, "weight");
    expect(get(form, key)).not.toHaveProperty("maps_to");
    expect(mapsFor(form, get(form, key))).not.toContain("weight");
  });
  it("sposta in un'altra sezione e pulisce prima di salvare, senza toccare il resto", () => {
    const f = moveToSection(BASE_FORM, "city", 1);
    expect(f.sections[1].questions.at(-1).key).toBe("city");
    expect(cleanForm(addQuestion(BASE_FORM, 0).form).form).toEqual(BASE_FORM);
  });
});

describe("domande da un testo", () => {
  it("riconosce il tipo di risposta", () => {
    expect(guessType("Peso")).toEqual({ type: "number", unit: "kg" });
    expect(guessType("Data di nascita").type).toBe("date");
    expect(guessType("A che ora pranzi?").type).toBe("time");
    expect(guessType("Quante ore dormi?")).toEqual({ type: "number", unit: "ore" });
    expect(guessType("Fumi?").type).toBe("yesno");
    expect(guessType("Hai avuto infortuni? Quali?").type).toBe("long");
    expect(questionFrom("3) Altezza (cm): ____").q).toEqual({ label: "Altezza", type: "number", unit: "cm" });
    expect(questionFrom("Sesso: Maschio / Femmina").q).toMatchObject({ label: "Sesso", type: "choice", options: ["Maschio", "Femmina"] });
    expect(questionFrom("Fumi? ☐ Sì ☐ No").q).toMatchObject({ label: "Fumi?", type: "yesno" });
  });
  it("una risposta già scritta non entra nel questionario", () => {
    expect(questionFrom("Nome e cognome: Tizio Prova")).toMatchObject({ dropped: true, q: { label: "Nome e cognome" } });
    expect(questionFrom("Data di nascita: 12/03/1990")).toMatchObject({ dropped: true, q: { label: "Data di nascita", type: "date" } });
    expect(questionFrom("Fumi? Dieci al giorno")).toMatchObject({ dropped: true, q: { label: "Fumi?" } });
  });
  it("appunti con sezioni, elenchi e «se sì»", () => {
    const r = parseText(`Dati personali
Nome e cognome
Peso (kg)

Abitudini
Fumi?
Se sì, quante sigarette?
Dove ti alleni? (anche più di una)
- Palestra
- Casa
Come dormi?
______________`);
    expect(brief(r)).toEqual(["# Dati personali", "Nome e cognome [text]", "Peso [number kg]", "# Abitudini", "Fumi? [yesno]", "Se sì, quante sigarette? [number]",
      "Dove ti alleni? (anche più di una) [multi: Palestra|Casa]", "Come dormi? [long]"]);
    const { form } = buildForm({ name: "X", sections: [] }, markKnown(r.items, { sections: [] }), { mode: "replace" });
    expect(get(form, "se_si_quante_sigarette").show_if).toEqual({ key: "fumi", is: "yes" });
  });
  it("spazi vuoti per una data non sono una risposta; elenchi dentro domande numerate sono le scelte", () => {
    expect(questionFrom("Data di nascita: ___/___/____").dropped).toBe(false);
    expect(brief(parseText("1. Come ti sposti di solito?\n• Auto\n• Bici\n2. Hai un'auto?"))).toEqual(["Come ti sposti di solito? [choice: Auto|Bici]", "Hai un'auto? [yesno]"]);
    expect(parseText("# Scheda\nCompila con calma, serve a preparare il percorso.\n# Dati\nCittà")).toMatchObject({ name: "Scheda", items: [{ title: "Dati", intro: "Compila con calma, serve a preparare il percorso." }, { label: "Città" }] });
  });
  it("un elenco di sole etichette non perde la prima", () => {
    expect(brief(parseText("Nome\nCognome\nCittà"))).toEqual(["Nome [text]", "Cognome [text]", "Città [text]"]);
  });
  it("PDF: titoli dal corpo più grande, righe a capo ricucite, numeri di pagina via", () => {
    const line = (str, y, size = 10, right = 200) => ({ str, x: 50, y, size, right });
    const r = parseLines(pdfLines([[line("Anamnesi", 800, 20), line("Salute", 760, 14), line("Hai patologie o disturbi che il coach dovrebbe conoscere prima di", 740, 10, 500),
      line("iniziare il percorso?", 727), line("Altezza (cm)", 705), line("1", 30)]]));
    expect(r.name).toBe("Anamnesi");
    expect(brief(r)).toEqual(["# Salute", "Hai patologie o disturbi che il coach dovrebbe conoscere prima di iniziare il percorso? [long]", "Altezza [number cm]"]);
  });
});

describe("tabelle ed Excel", () => {
  it("il questionario scaricato in Excel e ricaricato torna uguale", async () => {
    const sheets = await xlsxSheets(buildXlsx([formSheet(BASE_FORM)]));
    const { items } = parseSheets(sheets);
    const { form } = buildForm(BASE_FORM, markKnown(items, BASE_FORM), { mode: "replace" });
    expect(questionsOf(form)).toEqual(questionsOf(BASE_FORM));
    expect(form.sections.map(s => s.title)).toEqual(BASE_FORM.sections.map(s => s.title));
    expect(lostLinks(BASE_FORM, form)).toEqual([]);
  });
  it("senza intestazioni: scelte, unità e risposte accanto", () => {
    const r = parseSheets([{ name: "Foglio1", rows: [["Generali"], ["Peso", "kg"], ["Sesso", "Maschio/Femmina"], ["Città", "Paperopoli"], [], ["Lavoro", "Sedentario", "In piedi", "Pesante"]] }]);
    expect(brief(r)).toEqual(["# Generali", "Peso [number kg]", "Sesso [choice: Maschio|Femmina]", "Città [text]", "Lavoro [choice: Sedentario|In piedi|Pesante]"]);
    expect(r.dropped).toBe(1);
  });
  it("CSV italiano con virgolette", () => {
    expect(csvRows("Domanda;Tipo\r\n\"Dormi; bene?\";Sì o no\r\n")).toEqual([["Domanda", "Tipo"], ["Dormi; bene?", "Sì o no"], []]);
  });
});

describe("aggiungere o sostituire", () => {
  const items = markKnown(parseText("Sfera personale\nFumi?\nHai animali?\n\nAltro da sapere\nPassioni\nViaggi").items, BASE_FORM);
  it("aggiunge in coda senza cambiare quello che c'è; segnala i doppioni", () => {
    expect(items.filter(x => x.exists).map(x => x.label)).toEqual(["Fumi?"]);
    const { form, added } = buildForm(BASE_FORM, items.map(x => ({ ...x, keep: !x.exists })), { mode: "add" });
    expect(added).toBe(3);
    expect(form.sections[1].questions.at(-1)).toMatchObject({ label: "Hai animali?", type: "yesno" });
    expect(questionsOf(form).filter(q => get(BASE_FORM, q.key))).toEqual(questionsOf(BASE_FORM));
  });
  it("«Se sì» si lega alla domanda che c'è già", () => {
    const found = markKnown(parseText("Fumi?\nSe sì, quante sigarette?").items, BASE_FORM).map(x => ({ ...x, keep: !x.exists }));
    expect(questionsOf(buildForm(BASE_FORM, found).form).at(-1).show_if).toEqual({ key: "smoke", is: "yes" });
  });
  it("sostituendo, la domanda uguale tiene la chiave e si dice quali collegamenti si perdono", () => {
    const { form } = buildForm(BASE_FORM, items, { mode: "replace" });
    expect(questionsOf(form)[0].key).toBe("smoke");
    expect(lostLinks(BASE_FORM, form)).toContain("Peso");
  });
});

// Un .docx compresso come lo scrive Word.
const deflated = files => {
  const stored = zip(files), v = new DataView(stored.buffer);
  expect(v.getUint32(0, true)).toBe(0x04034b50);
  const enc = new TextEncoder(), parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), raw = enc.encode(f.data), data = deflateRawSync(raw);
    const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(8, 8, true); h.setUint32(14, crc32(raw), true); h.setUint32(18, data.length, true); h.setUint32(22, raw.length, true); h.setUint16(26, name.length, true);
    const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(10, 8, true); c.setUint32(20, data.length, true); c.setUint32(24, raw.length, true); c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
    parts.push(new Uint8Array(h.buffer), name, data); central.push(new Uint8Array(c.buffer), name); offset += 30 + name.length + data.length;
  }
  const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(10, files.length, true); e.setUint32(16, offset, true);
  return new Uint8Array(Buffer.concat([...parts, ...central, new Uint8Array(e.buffer)]));
};
const DOC = [{ name: "word/styles.xml", data: `<w:styles><w:style w:styleId="Titolo1"><w:name w:val="heading 1"/></w:style></w:styles>` },
  { name: "word/document.xml", data: `<?xml version="1.0"?><w:document><w:body>
<w:p><w:pPr><w:pStyle w:val="Titolo1"/></w:pPr><w:r><w:t>Salute &amp; sport</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">Prendi </w:t></w:r><w:r><w:t>farmaci?</w:t></w:r></w:p>
<w:p><w:r><w:sym w:font="Wingdings" w:char="F0A8"/><w:t> Sì </w:t><w:sym w:font="Wingdings" w:char="F0A8"/><w:t> No</w:t></w:r></w:p>
<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Altezza</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>cm</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
</w:body></w:document>` }];

describe("file", () => {
  it("Word: titoli, caselle e tabelle", async () => {
    expect(brief(parseLines(await docxLines(deflated(DOC))))).toEqual(["# Salute & sport", "Prendi farmaci? [yesno]", "Altezza [number cm]"]);
  });
  it("formati che non si leggono e file rovinati: un messaggio che dice cosa fare", async () => {
    await expect(readIntakeFile(new File(["x"], "a.doc"))).rejects.toThrow(/salvalo come \.docx/);
    await expect(readIntakeFile(new File(["x"], "a.png"))).rejects.toThrow(/non si legge/);
    await expect(readIntakeFile(new File(["x"], "a.xlsx"))).rejects.toThrow(/rovinato/);
    await expect(unzip(new Uint8Array(5), () => true)).rejects.toThrow();
  });
});
