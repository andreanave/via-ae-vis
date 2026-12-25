// Dal file alla dieta (Nave 24/12: «deve capire tutto in generale»). Excel, Word, CSV, PDF con testo e appunti si leggono qui,
// sul dispositivo. Foto, scansioni e file che le regole non capiscono li legge l'IA, se è attiva (readWithAi "diet").
import { redactProgramText } from "../programImport.js";
import { checkAgainst, dietToPlan } from "./dietPlan.js";
import { documentRows, foodsOf, isClear, readDiet, rowsToText, sheetRows, tableToRows, textRows } from "./readDiet.js";

export const DIET_ACCEPT = ".pdf,.xlsx,.xlsm,.docx,.csv,.tsv,.txt,.md,.doc,.xls,image/*";
export const AI_PAGES = 4;
const AI_TEXT = 12000;
const MAX = 20e6;
const extOf = f => (/\.([a-z0-9]+)$/i.exec(f?.name || "")?.[1] || "").toLowerCase();
const isImage = f => /^image\//.test(f?.type || "") || ["jpg", "jpeg", "png", "webp", "heic", "heif"].includes(extOf(f));

// Prima che il testo esca dall'app: via intestazioni con nomi, contatti e righe sulla salute.
const HEALTH = /^\W*(?:patologi|diagnos|anamnesi|farmac|terapia|allergi|intolleran|gravidanza|allattamento|esami del sangue|et[àa]\b|sesso\b|altezza\b|bmi\b|peso (?:attuale|corporeo|iniziale)|paziente\b|assistit|cliente\b|nome\b|cognome\b|dott|dr\.|nutrizionista\b|dietista\b|p\.? ?iva|c\.?f\.?\s|codice fiscale|via\s|indirizzo|tel\b|cell\b|nat[oa] )/i;
export const redactDietText = (text, fullName = "") => redactProgramText(String(text || "").split("\n")
  .filter(l => !HEALTH.test(l))
  .map(l => l.replace(/^(\W*(?:piano|dieta|schema|programma|menu)\b[^:\d]*?)\s+(?:di|per)\s+(?:il sig\.?|la sig\.?(?:ra)?\s+)?\p{Lu}.*$/u, "$1")).join("\n"), fullName);

// Righe di un PDF generico: due pezzi lontani sulla stessa riga sono celle di una tabella.
export function pdfRows(pages) {
  const out = [];
  for (const items of pages) {
    const rows = [];
    for (const it of items) {
      if (!it.str.trim()) continue;
      const row = rows.find(r => Math.abs(r.y - it.y) <= 2.5);
      if (row) row.parts.push(it); else rows.push({ y: it.y, parts: [it] });
    }
    for (const r of rows.sort((a, b) => b.y - a.y)) {
      r.parts.sort((a, b) => a.x - b.x);
      const cells = [{ x: r.parts[0].x, text: "" }];
      r.parts.forEach((p, i) => {
        const gap = i ? p.x - r.parts[i - 1].right : 0;
        if (gap > p.size * 1.8) cells.push({ x: p.x, text: "" });
        cells.at(-1).text += `${i && gap > p.size * 0.15 ? " " : ""}${p.str}`;
      });
      out.push({ y: r.y, cells: cells.map(c => ({ ...c, text: c.text.replace(/\s+/g, " ").trim() })).filter(c => c.text) });
    }
  }
  return out;
}
// Le colonne si riallineano alla riga d'intestazione, perché una cella vuota nel PDF semplicemente non c'è.
const nearest = (xs, x) => xs.reduce((best, v, i) => (Math.abs(v - x) < Math.abs(xs[best] - x) ? i : best), 0);
const DAYS = /\b(?:lun|mar|mer|gio|ven|sab|dom)[a-zì']*/gi;
export function pdfToRows(lines) {
  const week = lines.some(l => l.cells.filter(c => new RegExp(`^${DAYS.source}$`, "i").test(c.text)).length >= 3);
  const text = lines.map(l => l.cells.map(c => c.text).join("  ")).join("\n");
  const head = lines.findIndex(l => l.cells.length >= 2 && l.cells.some(c => /^(?:aliment[oi]|descrizione|cib[oi])\b/i.test(c.text)));
  if (week || head < 0) return { rows: lines.map(l => ({ text: l.cells.map(c => c.text).join(" ") })), text, week };
  const xs = lines[head].cells.map(c => c.x);
  const table = lines.slice(head).map(l => { const cells = Array(xs.length).fill(""); for (const c of l.cells) { const i = nearest(xs, c.x); cells[i] = `${cells[i]} ${c.text}`.trim(); } return cells; });
  return { rows: [...lines.slice(0, head).map(l => ({ text: l.cells.map(c => c.text).join(" ") })), ...tableToRows(table)], text, week };
}

async function openPdf(file) {
  const [{ getDocument, GlobalWorkerOptions }, worker] = await Promise.all([import("pdfjs-dist/build/pdf.mjs"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
  GlobalWorkerOptions.workerSrc = worker.default;
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  return { task, doc: await task.promise };
}
async function readPdf(file) {
  const { task, doc } = await openPdf(file);
  try {
    const pages = [];
    for (let n = 1; n <= Math.min(doc.numPages, 30); n += 1) {
      const page = await doc.getPage(n);
      const { items } = await page.getTextContent();
      pages.push(items.filter(i => i.str).map(i => ({ str: i.str, x: i.transform[4], y: i.transform[5], size: Math.hypot(i.transform[2], i.transform[3]) || i.height || 10, right: i.transform[4] + (i.width || 0) })));
      page.cleanup();
    }
    return { lines: pdfRows(pages), total: doc.numPages };
  } finally { await task.destroy(); }
}
// Le pagine come immagini, per le scansioni e per le settimane in orizzontale, dove il testo da solo perde le colonne.
async function pdfImages(file) {
  const { task, doc } = await openPdf(file);
  try {
    const out = [];
    for (let n = 1; n <= Math.min(doc.numPages, AI_PAGES); n += 1) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 1600 / Math.max(base.width, base.height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
      await page.render({ canvasContext: canvas.getContext("2d"), canvas, viewport }).promise;
      const blob = await new Promise(ok => canvas.toBlob(ok, "image/jpeg", 0.9));
      out.push(new File([blob], `pagina-${n}.jpg`, { type: "image/jpeg" }));
      page.cleanup();
    }
    return out;
  } finally { await task.destroy(); }
}
const decodeText = raw => { try { return new TextDecoder("utf-8", { fatal: true }).decode(raw); } catch { return new TextDecoder("windows-1252").decode(raw); } };

const AI_OFF = "Per le foto e le schede scritte a mano serve la lettura con l'IA, che per ora non è attiva. Prova con un file Excel, Word o PDF, o incolla il testo.";
const NOTHING = "Non trovo pasti e alimenti in questo file.";

/**
 * Legge file o testo. ai = null (spenta) oppure async (images, text) => { diet } | { error, message }.
 * Restituisce { plan, file, images, text, by: "fiber" | "dispositivo" | "ia" }. Se non ci riesce lancia un errore da mostrare.
 */
export async function readDietSource({ files = [], text = "", ai = null, fullName = "", force = false }) {
  const list = [...files];
  if (list.length > 1 && !list.every(isImage)) throw new Error("Scegli un file alla volta, oppure più foto della stessa dieta.");
  if (list.some(f => f.size > MAX)) throw new Error("Il file è troppo grande: fino a 20 MB.");
  const file = list[0];
  if (file && isImage(file)) {
    if (!ai) throw new Error(AI_OFF);
    const warnings = list.length > AI_PAGES ? [`Ho letto le prime ${AI_PAGES} foto su ${list.length}. Aggiungi a mano quello che manca.`] : [];
    return withAi(ai, { images: list.slice(0, AI_PAGES), shown: list.slice(0, AI_PAGES), warnings });
  }

  let rows, source = "", week = false, pages = 0;
  const pdf = file && (extOf(file) === "pdf" || file.type === "application/pdf");
  try {
    if (!file) { rows = textRows(text); source = text; } else if (pdf) {
      const { extractPdfPages } = await import("../fiber/pdfLines.js");
      const extracted = await extractPdfPages(file);
      if (extracted.pages.some(p => p.lines.some(l => /^carb\s+prot\s+grassi\s+calorie$/i.test(l)))) {
        const { parseFiberPlan } = await import("../fiber/parseFiber.js");
        const plan = parseFiberPlan(extracted, { fileName: extracted.fileName });
        if (plan.dayTypes.some(d => d.meals.length)) return { plan, file, images: [], text: "", by: "fiber" };
      }
      const read = await readPdf(file);
      ({ rows, text: source, week } = pdfToRows(read.lines));
      pages = read.total;
    } else {
      const ext = extOf(file);
      if (ext === "doc" || ext === "xls") throw new Error(`formato:È un formato vecchio: aprilo e salvalo come .${ext}x, poi caricalo di nuovo.`);
      const office = ["docx", "xlsx", "xlsm"].includes(ext);
      if (!office && !["csv", "tsv", "txt", "md"].includes(ext)) throw new Error("formato:Questo tipo di file non si legge. Vanno bene Excel, Word, PDF, foto e testo.");
      if (office && typeof DecompressionStream === "undefined") throw new Error("formato:Questo browser è troppo vecchio per aprire Word ed Excel: aggiornalo, o incolla il testo.");
      const { csvRows, docxLines, xlsxSheets } = await import("../officeText.js");
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (ext === "docx") rows = documentRows(await docxLines(bytes));
      else if (office) rows = sheetRows(await xlsxSheets(bytes));
      else rows = ext === "csv" || ext === "tsv" ? tableToRows(csvRows(decodeText(bytes))) : textRows(decodeText(bytes));
      source = rowsToText(rows);
    }
  } catch (e) {
    if (String(e.message).startsWith("formato:")) throw new Error(e.message.slice(8));
    throw new Error("Non riesco a leggere il file: potrebbe essere rovinato o protetto da password.");
  }

  const scan = pdf && source.replace(/\s/g, "").length < 40;
  const diet = scan ? null : readDiet(rows);
  const found = diet ? foodsOf(diet).length : 0;
  if (!force && diet && !week && isClear(diet)) return { plan: dietToPlan(diet), file: file || null, images: [], text: source, by: "dispositivo" };
  if (ai) {
    const warnings = pages > AI_PAGES && (scan || week) ? [`Ho letto le prime ${AI_PAGES} pagine su ${pages}. Aggiungi a mano quello che manca.`] : [];
    const clean = redactDietText(source, fullName);
    if (!scan && !week && clean.length > AI_TEXT) throw new Error("Il testo è lungo: incolla solo la parte con i pasti.");
    try {
      return await withAi(ai, scan || week ? { images: await pdfImages(file), file, warnings } : { text: clean, file, warnings, source });
    } catch (e) { if (!found) throw e; } // l'IA non ce la fa: resta la lettura del dispositivo, con i suoi dubbi
  }
  if (scan) throw new Error(ai ? NOTHING : "Questo PDF è una scansione, senza testo. " + AI_OFF);
  if (!found) throw new Error(`${NOTHING} Prova a incollare il testo, un pasto per riga e sotto gli alimenti con le quantità.`);
  const warnings = [week ? "È una tabella con i giorni in orizzontale: nel PDF le colonne si mescolano. Se puoi, carica il file Excel o Word di partenza."
    : "Ho capito solo una parte del file: controlla ogni pasto."];
  return { plan: dietToPlan(diet, { warnings }), file: file || null, images: [], text: source, by: "dispositivo" };
}

async function withAi(ai, { images = [], shown = images, text = "", file = null, warnings = [], source = "" }) {
  const res = await ai(images, text);
  if (res?.error || !res?.diet) throw new Error(res?.message || "La lettura non è riuscita. Riprova tra poco.");
  if (!res.diet.readable || !foodsOf(res.diet).length) throw new Error("Non trovo una dieta in quello che hai caricato. Prova con una foto più nitida, dritta e con buona luce.");
  return { plan: dietToPlan(checkAgainst(res.diet, source), { warnings }), file, images: file ? [] : shown, text: source, by: "ia" };
}
