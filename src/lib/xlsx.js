// File Excel (.xlsx) scritto a mano, senza librerie (Nave 11/12: "esportazioni in Excel").
// Un .xlsx è uno zip di pochi file XML: qui li scrivo e li impacchetto senza compressione.
// Basta per tabelle con intestazione in grassetto, date vere (filtrabili e ordinabili in Excel),
// numeri, prima riga ferma e filtri automatici. Niente formule né grafici.

// ---------------------------------------------------------------- zip (solo "stored", nessuna compressione)
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// files: [{ name, data: string | Uint8Array }] → Uint8Array dello zip.
export function zip(files, when = new Date()) {
  const enc = new TextEncoder();
  const dosTime = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
  const dosDate = ((Math.max(1980, when.getFullYear()) - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  const parts = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = typeof f.data === "string" ? enc.encode(f.data) : f.data;
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);       // versione necessaria
    local.setUint16(6, 0x0800, true);   // nomi in UTF-8
    local.setUint16(8, 0, true);        // stored
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    parts.push(new Uint8Array(local.buffer), name, data);

    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint16(10, 0, true);
    cd.setUint16(12, dosTime, true);
    cd.setUint16(14, dosDate, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, data.length, true);
    cd.setUint32(24, data.length, true);
    cd.setUint16(28, name.length, true);
    cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((s, p) => s + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of all) { out.set(p, at); at += p.length; }
  return out;
}

// ---------------------------------------------------------------- celle
// Caratteri che l'XML non ammette (resti di copia-incolla) spariscono; il resto viene protetto.
const esc = s => String(s)
  .replace(/[^\x09\x0A\x0D\x20-퟿-�\u{10000}-\u{10FFFF}]/gu, "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Colonna 0 → A, 26 → AA.
export const colName = i => {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

// Numero di serie di Excel per un giorno "AAAA-MM-GG" o una data con ora (ora locale del telefono).
const EPOCH = Date.UTC(1899, 11, 30);
export function excelSerial(value, withTime = false) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split("-").map(Number);
    return (Date.UTC(y, m - 1, d) - EPOCH) / 86400000;
  }
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const day = (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - EPOCH) / 86400000;
  if (!withTime) return day;
  return day + (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400;
}

// Stili: 0 normale, 1 intestazione, 2 data, 3 data e ora, 4 testo a capo, 5 numero con decimali.
const STYLE = { text: 0, header: 1, date: 2, datetime: 3, long: 4, number: 0, decimal: 5 };
const MAX_TEXT = 32767; // limite di Excel per una cella

function cell(ref, value, type) {
  if (value === null || value === undefined || value === "") return "";
  if (type === "date" || type === "datetime") {
    const n = excelSerial(value, type === "datetime");
    if (n === null) return cell(ref, String(value), "text");
    return `<c r="${ref}" s="${STYLE[type]}"><v>${n}</v></c>`;
  }
  if ((type === "number" || type === "decimal") || (type === undefined && typeof value === "number")) {
    const n = Number(value);
    if (Number.isFinite(n)) return `<c r="${ref}"${type === "decimal" ? ` s="${STYLE.decimal}"` : ""}><v>${n}</v></c>`;
  }
  if (typeof value === "boolean") return cell(ref, value ? "Sì" : "No", "text");
  const text = String(value).slice(0, MAX_TEXT);
  const style = type === "long" ? ` s="${STYLE.long}"` : "";
  return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${esc(text)}</t></is></c>`;
}

// Larghezza della colonna: quella scelta, altrimenti stimata sul testo più lungo (tra 8 e 60).
function widthOf(col, i, rows) {
  if (col.width) return col.width;
  if (col.type === "date") return 11;
  if (col.type === "datetime") return 16;
  let w = String(col.header || "").length;
  for (const r of rows.slice(0, 300)) {
    const v = r[i];
    if (v !== null && v !== undefined) w = Math.max(w, ...String(v).split("\n").map(x => x.length));
  }
  return Math.min(60, Math.max(8, w + 2));
}

// sheet: { name, columns: [{ header, type?: text|number|decimal|date|datetime|long, width? }], rows: [[...]], note? }
// note: righe di testo sopra la tabella (titolo, atleta, periodo).
// plain: niente intestazione né filtri, la prima riga in grassetto (foglio «Leggimi»).
function plainXml(sheet) {
  const cols = sheet.columns || [];
  const rows = (sheet.rows || []).map((r, k) => {
    const n = k + 1;
    const bold = k === 0 || (r[0] && !r[1] && k > 0);
    return `<row r="${n}">${r.map((v, i) => {
      const c = cell(`${colName(i)}${n}`, v, i === 0 ? "text" : cols[i]?.type);
      return bold || i === 0 ? c.replace(/<c (r="[^"]+")(?: s="\d+")?/, `<c $1 s="${bold ? STYLE.header : STYLE.long}"`) : c;
    }).join("")}</row>`;
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width || 20}" customWidth="1"/>`).join("")}</cols><sheetData>${rows.join("")}</sheetData></worksheet>`;
}

function sheetXml(sheet) {
  if (sheet.plain) return plainXml(sheet);
  const cols = sheet.columns || [];
  const rows = sheet.rows || [];
  const note = (sheet.note || []).filter(Boolean);
  const head = note.length ? note.length + 1 : 0; // una riga vuota tra note e tabella
  const headerRow = head + 1;
  const out = [];
  note.forEach((line, i) => out.push(`<row r="${i + 1}">${cell(`A${i + 1}`, line, "text").replace("<c ", i === 0 ? `<c s="${STYLE.header}" ` : "<c ")}</row>`));
  if (cols.length) {
    out.push(`<row r="${headerRow}">${cols.map((c, i) => cell(`${colName(i)}${headerRow}`, c.header, "text").replace("<c ", `<c s="${STYLE.header}" `)).join("")}</row>`);
  }
  rows.forEach((r, k) => {
    const n = headerRow + 1 + k;
    out.push(`<row r="${n}">${cols.map((c, i) => cell(`${colName(i)}${n}`, r[i], c.type)).join("")}</row>`);
  });
  const last = `${colName(Math.max(0, cols.length - 1))}${headerRow + Math.max(rows.length, 1)}`;
  const pane = cols.length
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    : `<sheetViews><sheetView workbookViewId="0"/></sheetViews>`;
  const widths = cols.length
    ? `<cols>${cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${widthOf(c, i, rows)}" customWidth="1"/>`).join("")}</cols>`
    : `<cols><col min="1" max="1" width="90" customWidth="1"/></cols>`;
  const filter = cols.length && rows.length ? `<autoFilter ref="A${headerRow}:${last}"/>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${pane}<sheetFormatPr defaultRowHeight="15"/>${widths}<sheetData>${out.join("")}</sheetData>${filter}</worksheet>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy hh:mm"/><numFmt numFmtId="166" formatCode="0.0#"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EFEB"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

// Nomi dei fogli: al massimo 31 caratteri, niente : \ / ? * [ ], tutti diversi.
export function sheetNames(names) {
  const used = new Set();
  return names.map((raw, i) => {
    const base = (String(raw || "").replace(/[:\\/?*[\]]/g, " ").replace(/^'+|'+$/g, "").trim() || `Foglio ${i + 1}`).slice(0, 31);
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base.slice(0, 31 - String(n).length - 1)} ${n}`;
    used.add(name.toLowerCase());
    return name;
  });
}

// sheets → Uint8Array del file .xlsx.
export function buildXlsx(sheets, { title = "", when = new Date() } = {}) {
  const list = sheets.length ? sheets : [{ name: "Vuoto", columns: [], rows: [], note: ["Nessun dato"] }];
  const names = sheetNames(list.map(s => s.name));
  const files = [
    { name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${list.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>` },
    { name: "_rels/.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>` },
    { name: "docProps/core.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(title)}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${when.toISOString().replace(/\.\d+Z$/, "Z")}</dcterms:created></cp:coreProperties>` },
    { name: "xl/workbook.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>${list.some(s => !s.plain && (s.columns || []).length && (s.rows || []).length) ? `<definedNames>${list.map((s, i) => {
      if (s.plain || !(s.columns || []).length || !(s.rows || []).length) return "";
      const h = (s.note || []).filter(Boolean).length ? (s.note || []).filter(Boolean).length + 2 : 1;
      return `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${esc(names[i].replace(/'/g, "''"))}'!$A$${h}:$${colName(s.columns.length - 1)}$${h + s.rows.length}</definedName>`;
    }).join("")}</definedNames>` : ""}</workbook>` },
    { name: "xl/_rels/workbook.xml.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${list.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: "xl/styles.xml", data: STYLES },
    ...list.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) })),
  ];
  return zip(files, when);
}

export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

// Scarica (o, su iPhone, apre il foglio di condivisione quando il download diretto non c'è).
export async function saveFile(bytes, filename, type = XLSX_TYPE) {
  const blob = new Blob([bytes], { type });
  const file = typeof File === "function" ? new File([blob], filename, { type }) : null;
  // Su iPhone (PWA aggiunta alla Home) il link di download non funziona: uso Condividi → Salva su File.
  const standalone = typeof window !== "undefined" && (window.navigator.standalone || window.matchMedia?.("(display-mode: standalone)").matches);
  if (standalone && file && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return "shared"; }
    catch (e) { if (e?.name === "AbortError") return "cancelled"; }
  }
  return downloadFile(blob, filename);
}

// Scarica e basta, senza passare dal menu Condividi.
export function downloadFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.rel = "noopener";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return "downloaded";
}
