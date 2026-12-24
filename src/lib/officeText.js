// Testo di Word (.docx) ed Excel (.xlsx) letto nel browser, senza librerie e senza mandare il file a nessuno (Nave 24/12).
// Sono zip di file XML: qui si apre lo zip e si leggono solo i pezzi che servono. Per scrivere Excel c'è lib/xlsx.js.
const MAX_FILES = 2000;
const MAX_BYTES = 30e6; // un file decompresso più grande di così non è un questionario

export async function unzip(bytes, wanted) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error("zip");
  const count = Math.min(v.getUint16(end + 10, true), MAX_FILES);
  let at = v.getUint32(end + 16, true);
  const out = {};
  for (let n = 0; n < count && v.getUint32(at, true) === 0x02014b50; n++) {
    const method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), offset = v.getUint32(at + 42, true);
    const nameLen = v.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
    at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    if (!wanted(name)) continue;
    const start = offset + 30 + v.getUint16(offset + 26, true) + v.getUint16(offset + 28, true);
    out[name] = new TextDecoder().decode(await inflate(bytes.subarray(start, start + size), method));
  }
  return out;
}
async function inflate(data, method) {
  if (method === 0) return data;
  if (method !== 8) throw new Error("zip");
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const parts = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_BYTES) { await reader.cancel(); throw new Error("grande"); }
    parts.push(value);
  }
  const all = new Uint8Array(total);
  let p = 0;
  for (const x of parts) { all.set(x, p); p += x.length; }
  return all;
}

// XML in albero: { name, attrs, children } con i testi come stringhe. I prefissi (w:, x:) si tolgono.
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };
const decode = s => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, e) => {
  if (e[0] !== "#") return ENTITIES[e] ?? all;
  const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
});
const local = s => s.slice(s.indexOf(":") + 1);
export function parseXml(text) {
  const root = { name: "", attrs: {}, children: [] };
  const stack = [root];
  for (const m of text.matchAll(/<!--[\s\S]*?-->|<[?!][^>]*>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g)) {
    const top = stack[stack.length - 1];
    if (m[5] !== undefined) { top.children.push(decode(m[5])); continue; }
    if (!m[2]) continue;
    if (m[1]) { if (stack.length > 1) stack.pop(); continue; }
    const attrs = {};
    for (const a of m[3].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[local(a[1])] = decode(a[2] ?? a[3]);
    const node = { name: local(m[2]), attrs, children: [] };
    top.children.push(node);
    if (!m[4]) stack.push(node);
  }
  return root;
}
const find = (node, name) => node?.children?.find(c => c.name === name);
const all = (node, name, out = []) => { for (const c of node?.children || []) { if (c.name === name) out.push(c); else if (c.children) all(c, name, out); } return out; };

// ---------------------------------------------------------------- Word
const BOX = "☐";
// Le caselle dei vecchi moduli sono caratteri di Wingdings.
const WINGDINGS = { f0a8: BOX, f06f: BOX, f0a3: BOX, f071: BOX, f0a1: "○", f0fe: "☑", f0fd: "☑" };
function runText(node) {
  let out = "";
  for (const c of node.children) {
    if (typeof c === "string") continue;
    if (c.name === "t") out += c.children.join("");
    else if (c.name === "tab") out += "\t";
    else if (c.name === "br" || c.name === "cr") out += "\n";
    else if (c.name === "sym") out += WINGDINGS[(c.attrs.char || "").toLowerCase()] || "";
    else if (c.name === "checkBox") out += BOX;
    else if (["del", "pPr", "rPr", "instrText", "Fallback", "tab"].includes(c.name)) continue;
    else out += runText(c);
  }
  return out;
}
// Righe del documento: { text, heading, list, gap } oppure { cells } per le righe di una tabella.
export async function docxLines(bytes) {
  const files = await unzip(bytes, n => n === "word/document.xml" || n === "word/styles.xml");
  const body = find(find(parseXml(files["word/document.xml"] || ""), "document"), "body");
  if (!body) throw new Error("docx");
  const headings = new Set(all(parseXml(files["word/styles.xml"] || ""), "style")
    .filter(s => /^(heading|titolo|title)\b/i.test(find(s, "name")?.attrs.val || "")).map(s => s.attrs.styleId));
  // Gli elenchi si riconoscono dalla numerazione o dallo stile: qui serve solo sapere se due righe stanno nello stesso.
  const listStyles = new Set(all(parseXml(files["word/styles.xml"] || ""), "style")
    .filter(s => /^(list|elenco|puntato|numerat)/i.test(find(s, "name")?.attrs.val || "") && !/paragra/i.test(find(s, "name").attrs.val) || find(find(s, "pPr"), "numPr")).map(s => s.attrs.styleId));
  const listId = pr => { const n = find(pr, "numPr"), style = find(pr, "pStyle")?.attrs.val; return n ? `${find(n, "numId")?.attrs.val}/${find(n, "ilvl")?.attrs.val || 0}` : listStyles.has(style) ? style : ""; };
  const lines = [];
  let gap = true;
  const walk = node => {
    for (const c of node.children) {
      if (c.name === "p") {
        const pr = find(c, "pPr");
        const runs = all(c, "r").filter(r => runText(r).trim());
        const bold = runs.length > 0 && runs.every(r => { const b = find(find(r, "rPr"), "b"); return b && !["0", "false"].includes(b.attrs.val); });
        const heading = headings.has(find(pr, "pStyle")?.attrs.val) || Boolean(find(pr, "outlineLvl"));
        for (const text of runText(c).split("\n")) {
          if (!text.trim()) { gap = true; continue; }
          lines.push({ text, heading, bold, list: listId(pr), gap });
          gap = false;
        }
      } else if (c.name === "tbl") {
        for (const row of all(c, "tr")) lines.push({ cells: all(row, "tc").map(cell => all(cell, "p").map(runText).join("\n").trim()) });
        gap = true;
      } else if (c.name === "sdt") { const inner = find(c, "sdtContent"); if (inner) walk(inner); }
    }
  };
  walk(body);
  return lines;
}

// ---------------------------------------------------------------- Excel
const column = ref => [...(ref || "").replace(/\d+/g, "")].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
// I fogli visibili, in ordine: [{ name, rows: [[testo, ...]] }]. Le righe vuote restano (separano i gruppi).
export async function xlsxSheets(bytes) {
  const files = await unzip(bytes, n => /^xl\/(workbook\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(n));
  if (!files["xl/workbook.xml"]) throw new Error("xlsx");
  const text = node => all(node, "t").map(t => t.children.join("")).join("");
  const shared = all(parseXml(files["xl/sharedStrings.xml"] || ""), "si").map(text);
  const target = Object.fromEntries(all(parseXml(files["xl/_rels/workbook.xml.rels"] || ""), "Relationship").map(r => [r.attrs.Id, r.attrs.Target]));
  return all(parseXml(files["xl/workbook.xml"]), "sheet").filter(s => !s.attrs.state || s.attrs.state === "visible").map(s => {
    const path = (target[s.attrs.id] || "").replace(/^\//, "").replace(/^(?!xl\/)/, "xl/");
    const rows = [];
    for (const row of all(parseXml(files[path] || ""), "row")) {
      const at = Number(row.attrs.r) || rows.length + 1;
      while (rows.length < at - 1 && rows.length < 5000) rows.push([]);
      const cells = [];
      all(row, "c").forEach((c, i) => {
        const x = c.attrs.r ? column(c.attrs.r) : i;
        if (x < 0 || x > 60) return;
        const value = find(c, "v")?.children.join("") ?? "";
        cells[x] = (c.attrs.t === "s" ? shared[Number(value)] || "" : c.attrs.t === "inlineStr" ? text(c) : value).trim();
      });
      rows.push(Array.from(cells, x => x || ""));
    }
    return { name: s.attrs.name || "", rows };
  });
}

// CSV: il separatore è quello più usato nella prima riga (Excel italiano scrive il punto e virgola).
export function csvRows(text) {
  const first = text.split(/\r?\n/).find(l => l.trim()) || "";
  const sep = [";", "\t", ","].map(s => [s, first.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [[""]];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], row = rows[rows.length - 1];
    if (quoted) {
      if (ch === "\"" && text[i + 1] === "\"") { row[row.length - 1] += "\""; i++; }
      else if (ch === "\"") quoted = false;
      else row[row.length - 1] += ch;
    } else if (ch === "\"" && row[row.length - 1] === "") quoted = true;
    else if (ch === sep) row.push("");
    else if (ch === "\n") rows.push([""]);
    else if (ch !== "\r") row[row.length - 1] += ch;
  }
  return rows.map(r => (r.some(c => c.trim()) ? r.map(c => c.trim()) : []));
}
