// Domande del questionario lette da un file o da appunti (Nave 24/12). Tutto nel browser e senza IA: un file di anamnesi può
// essere già compilato, e dati di salute non devono uscire da qui. Le regole sono semplici apposta: il coach controlla e
// corregge ogni riga prima di usarla. Risultato: elenco piatto { kind: "section" | "question", ... }, nell'ordine del file.
import { FULL_FORM, QUESTION_TYPES, newQuestionKey, questionsOf } from "./intake.js";
import { cleanForm, hasOptions, mapFits } from "./intakeEdit.js";

export const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const tidy = s => String(s || "").replace(/[\u200b\ufeff]/g, "").replace(/\s+/g, " ").trim();
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

const BLANK = /(?:[_.…]{3,}|_{2,}|…)+/g;                             // puntini e righe da riempire
const BOXES = /[☐☑☒□■◻◼❏❑▢○◯●◉]|\[\s?[xX]?\s?\]|\(\s\)/g;
const BLANK_LINE = /_{2,}|[.…]{3,}/;
const HAS_BOX = new RegExp(BOXES.source);
const BOX_ONE = /^\s*(?:[☐☑☒□■◻◼❏❑▢○◯●◉]|\[\s?[xX]?\s?\]|\(\s\))/;
const RADIO = /[○◯●◉]|\(\s\)/;
const BULLET = /^\s*[-–—•·▪‣*➢►✓✔]\s+/;
const NUMBER = /^\s*(?:(?:domanda|q)\s*)?(?:\d{1,3}(?:\.\d{1,3})*[.)\-:]|\d{1,3}(?:\.\d{1,3})+|[a-zA-Z][.)])\s+/i;
const FIELD = /^(nome|cognome|sesso|genere|eta|peso|altezza|statura|citta|residenza|indirizzo|telefono|cellulare|e ?mail|professione|occupazione|data|luogo|codice fiscale|bmi|circonferenza|farmaci|allergie|intolleranze|patologie|infortuni|sport|obiettivo)\b/;
const INSTRUCTION = /^(\(|se s[iì]|se no|indica|specifica|descrivi|quali|quale|quant|elenca|anche|es\.|ad es|per es|scegli|segna|barra|racconta|perch|da quanto|con che|puoi|massimo)/i;
const MULTI = /pi[uù] (di una|risposte|scelte|opzioni)|anche pi[uù]|risposta multipla|scelta multipla|tutt[ei] quell[ei]/i;
const YES = /^(s[iì]|yes|vero)$/i, NO = /^(no|falso)$/i;
const isYesNo = o => o.length === 2 && YES.test(o[0]) && NO.test(o[1]);

const UNITS = [[/^kg|chili/i, "kg"], [/^cm|centimetri/i, "cm"], [/^ore|^h$/i, "ore"], [/^min/i, "min"], [/^anni/i, "anni"], [/^g$|grammi/i, "g"], [/^l$|litri/i, "l"],
  [/^passi/i, "passi"], [/^giorni/i, "giorni"], [/^bpm/i, "bpm"], [/^%$/, "%"], [/^kcal/i, "kcal"], [/^pasti/i, "pasti"], [/^volte/i, "volte"], [/^mm$/i, "mm"]];
const unitOf = s => UNITS.find(([re]) => re.test(tidy(s)))?.[1] || null;

// Tipo di risposta dal testo della domanda. In dubbio "Risposta breve": la cambia il coach.
export function guessType(label) {
  const n = norm(label), first = n.replace(/^(se si|se no) /, "");
  if (/\bda 1 a 5\b/.test(n)) return { type: "scale" };
  if (/\bda 1 a 10\b/.test(n)) return { type: "choice", options: Array.from({ length: 10 }, (_, i) => String(i + 1)) };
  if (/\bdata\b|\bnat[oa] il\b|quando sei nat/.test(n) && !/evento|obiettivo/.test(n)) return { type: "date" };
  if (/^(a che ora|che ora|orario (di|del|della)|ora (di|del|della)) /.test(first)) return { type: "time" };
  if (/^peso( corporeo| attuale)*$/.test(n)) return { type: "number", unit: "kg" };
  if (/^(altezza|statura)$/.test(n)) return { type: "number", unit: "cm" };
  if (/^eta$/.test(n)) return { type: "number", unit: "anni" };
  if (/^circonferenza/.test(n)) return { type: "number", unit: "cm" };
  const many = /^quant[ie] (\w+)/.exec(first);
  if (many) { const unit = unitOf(many[1]); return { type: "number", ...(unit ? { unit } : {}) }; }
  if (/\b(quali|descriv\w*|raccont\w*|specific\w*|elenc\w*|perche|come|indica\w*|patologi\w+|farmac\w+|infortun\w+|intervent\w+|operazion\w+|note|abitudini)\b/.test(n)) return { type: "long" };
  if (/^(hai|sei|fumi|bevi|soffri|prendi|assumi|fai|usi|segui|pratichi|lavori|dormi|mangi|ti|e|ci sono|c e|sono|vivi|riesci|vuoi|preferisci|svolgi|utilizzi)\b/.test(n) && /\?\s*$/.test(label.trim())) return { type: "yesno" };
  return { type: "text" };
}

const TYPE_WORDS = [[/si.*no|yes/, "yesno"], [/multipl|piu (scelte|risposte)|caselle|checkbox/, "multi"], [/una scelta|scelta|elenco|tendina|radio|singola/, "choice"], [/lung|paragraf|aperta|libera/, "long"],
  [/numer/, "number"], [/^data|calendario/, "date"], [/ora|orario/, "time"], [/scala|1 a 5|punteggio/, "scale"], [/brev|testo/, "text"]];
export const typeFromWord = s => { const n = norm(s); return n ? TYPE_WORDS.find(([re]) => re.test(n))?.[1] || null : null; };

const splitOptions = s => {
  const parts = s.split(/\s*[/|;]\s*|\s*\n\s*/).map(tidy).filter(Boolean);
  // Una data o una pressione scritte nella risposta (12/03, 120/80) non sono scelte.
  return parts.length >= 2 && parts.every(p => p.length <= 60) && !parts.every(p => /^[\d.,]+$/.test(p)) ? parts : null;
};
const withOptions = (q, options, multi) => {
  const list = [...new Set(options.map(o => tidy(o.replace(BLANK, "").replace(/[;,]$/, ""))).filter(Boolean))];
  if (isYesNo(list)) return { ...q, type: "yesno", options: undefined };
  return list.length ? { ...q, type: multi ? "multi" : "choice", options: list, unit: undefined } : q;
};

// Una riga di testo → domanda. dropped: c'era una risposta già scritta, che non si porta dentro.
export function questionFrom(raw) {
  let text = raw.replace(NUMBER, "").replace(BULLET, "");
  const multi = MULTI.test(text);
  if (HAS_BOX.test(text)) {
    const radio = RADIO.test(text);
    const [head, ...options] = text.split(BOXES).map(tidy);
    if (head) {
      const label = tidy(head.replace(BLANK, "")).replace(/:$/, "");
      return { q: withOptions({ label: cap(label), ...guessType(label) }, options, multi || (!radio && options.filter(Boolean).length > 2)) };
    }
  }
  text = tidy(text.replace(BLANK, " "));
  let dropped = false, options = null, unit = null;
  // Tra parentesi in fondo: unità di misura o scelte, altrimenti restano nella domanda.
  const paren = /^(.*?)\s*\(([^()]+)\)\s*:?\s*$/.exec(text);
  if (paren && paren[1]) {
    unit = unitOf(paren[2]);
    options = unit ? null : splitOptions(paren[2]) || (paren[2].split(",").length > 2 && !INSTRUCTION.test(paren[2]) ? paren[2].split(",").map(tidy) : null);
    if (unit || options) text = paren[1];
  }
  // «Etichetta: resto» oppure «Domanda? resto». Il resto può essere scelte, un'altra domanda, un'unità, o una risposta già data.
  const cut = /^(.{2,140}?)(?:(\?)\s+|:\s*(?!\d{2}\b))(.*)$/.exec(text);
  if (cut && !/\?\s*$/.test(cut[3])) {
    const rest = /[\p{L}\d]/u.test(cut[3]) ? tidy(cut[3]) : "", head = cut[1] + (cut[2] || "");
    const found = rest ? splitOptions(rest) : null;
    if (!rest) text = head;
    else if (found) { options = found; text = head; }
    else if (unitOf(rest) && rest.length <= 12) { unit = unitOf(rest); text = head; }
    else if (!INSTRUCTION.test(rest)) { text = head; dropped = true; }
  }
  const label = cap(tidy(text).replace(/\s*[:\-–]$/, ""));
  let q = { label, ...guessType(label) };
  if (unit) q = { label, type: "number", unit };
  if (options) q = withOptions(q, options, multi);
  return { q, dropped };
}

// A quale elenco appartiene una riga: le scelte stanno in un elenco diverso da quello delle domande.
const listOf = l => l.list || (BULLET.test(l.text) ? "•" : NUMBER.test(l.text) ? "1" : "");

const isCaps = s => s === s.toUpperCase() && /[A-ZÀ-Ý]{3}/.test(s);

// Righe ({ text, heading, bold, list, gap } o { cells }) → elenco da controllare.
export function parseLines(lines, { title = "" } = {}) {
  const items = [], skipped = [];
  let dropped = 0, name = title, prose = false;
  const list = lines.filter(l => l.cells || tidy(l.text));
  const last = () => items[items.length - 1];
  const section = text => { items.push({ kind: "section", title: tidy(text.replace(NUMBER, "").replace(/^#+\s*/, "").replace(/^sezione\s*[\dIVX]*\s*[:.\-–]\s*/i, "").replace(/:$/, "")), intro: "" }); };
  const push = raw => { const { q, dropped: d } = questionFrom(raw); if (!/[\p{L}]{2}/u.test(q.label)) return; if (d) dropped += 1; items.push({ kind: "question", ...q }); };

  list.forEach((l, i) => {
    if (l.cells) { prose = false; const r = fromRow(l.cells); if (r) { if (r.dropped) dropped += 1; items.push(r.item); } return; }
    const text = tidy(l.text), next = list[i + 1];
    const bare = tidy(text.replace(BLANK, "").replace(BOXES, ""));
    const prev = last();
    // Riga di soli puntini: spazio per scrivere, quindi risposta lunga.
    if (!bare) { if (prev?.kind === "question" && prev.type === "text") prev.type = "long"; return; }
    const plain = norm(text.replace(NUMBER, ""));
    const short = bare.length <= 70 && !/[?]/.test(text) && bare === text;
    const marked = l.heading || /^#{1,4}\s/.test(text) || /^sezione\b/i.test(text);
    if ((marked && !/\?$/.test(text)) || (short && !FIELD.test(plain) && !/:\s*\S/.test(text) && !BOX_ONE.test(text) && (
      (isCaps(text) && !/:$/.test(text))
      || (l.bold && next && !next.bold && !l.list)
      || (l.gap && next && !next.gap && !next.cells && !l.list && !BULLET.test(text) && !BOX_ONE.test(next.text || ""))))) {
      section(text); prose = false; return;
    }
    // Scelte sotto la domanda: caselle, oppure trattini dopo una domanda che finisce con ? o :.
    if (prev?.kind === "question" && BOX_ONE.test(text)) {
      const options = text.split(BOXES).map(tidy).filter(Boolean);
      const now = prev.type === "yesno" ? ["Sì", "No"] : prev.fromBoxes ? prev.options || [] : [];
      const all = [...now.filter(o => !options.some(x => norm(x) === norm(o))), ...options];
      const radio = RADIO.test(text);
      Object.assign(prev, withOptions({ ...prev }, prev.fromBoxes ? all : options, MULTI.test(prev.label) || (!radio && all.length > 2)), { fromBoxes: true });
      return;
    }
    const listed = listOf(l);
    if (prev?.kind === "question" && listed && listed !== prev.listed && prev.opens && !/[?:]\s*$/.test(text)) {
      prev.bullets = [...(prev.bullets || []), text.replace(BULLET, "")];
      Object.assign(prev, withOptions({ ...prev }, prev.bullets, MULTI.test(prev.label)));
      return;
    }
    // Testo lungo che non chiede niente: introduzione della sezione, altrimenti resta fuori e lo si dice.
    const sentence = /[.!]$/.test(text) && text.split(" ").length >= (prose && !l.gap ? 2 : 6);
    if ((bare.length > 160 && !/\?$/.test(text)) || sentence) {
      if (!prev) section("");
      if (last().kind === "section") { last().intro = tidy(`${last().intro} ${text}`); prose = true; } else skipped.push(text);
      return;
    }
    prose = false;
    push(text);
    if (last()?.kind === "question") Object.assign(last(), { opens: /[?:]\s*(\([^)]*\))?$/.test(text), listed });
  });

  // Il primo titolo senza domande sotto è il nome del documento; l'introduzione passa alla prima sezione.
  if (items[0]?.kind === "section" && items[1]?.kind === "section" && !(items[0].intro && items[1].intro)) {
    const doc = items.shift();
    name = doc.title || name;
    items[0].intro ||= doc.intro;
  }
  // «Se sì, quali?» compare solo dopo un sì.
  const questions = items.filter(x => x.kind === "question");
  questions.forEach((q, i) => { if (/^se s[iì](?=[\s,:]|$)/i.test(q.label) && questions[i - 1]?.type === "yesno") q.after = "yes"; });
  return { name: tidy(name), dropped, skipped, items: items
    .filter((x, i) => x.kind === "question" || x.intro || items[i + 1]?.kind === "question")
    .map(({ opens, listed, bullets, fromBoxes, ...x }) => x) }; // eslint-disable-line no-unused-vars
}

// ---------------------------------------------------------------- tabelle (Excel, CSV, tabelle di Word)
const HEAD = [["section", /^(sezione|categoria|area|gruppo|blocco|argomento)\b/], ["options", /^(scelte|opzioni|risposte possibili|alternative|valori)\b/], ["type", /^(tipo|formato)\b/],
  ["unit", /^unita\b/], ["required", /^obbligator/], ["hint", /^(suggeriment|aiuto|spiegazione|descrizione)/], ["label", /^(domand|question|voce|voci|campo|testo)/]];
const headerOf = row => {
  const cols = {};
  row.forEach((c, i) => { const hit = HEAD.find(([k, re]) => cols[k] === undefined && re.test(norm(c))); if (hit && c.length <= 40) cols[hit[0]] = i; });
  return cols.label !== undefined ? cols : null;
};
// Riga senza intestazioni: la prima cella è la domanda; le altre valgono solo se dicono il tipo o le scelte.
function fromRow(cells) {
  const filled = cells.map(c => (c || "").trim()).filter(Boolean);
  if (!filled.length || !/[\p{L}]{2}/u.test(filled[0])) { if (filled.length < 2) return null; filled.shift(); }
  const { q, dropped } = questionFrom(filled[0].replace(/\s*\n\s*/g, " "));
  const rest = filled.slice(1);
  if (!rest.length) return { item: { kind: "question", ...q }, dropped };
  const type = rest.length <= 2 && rest[0].length <= 20 ? typeFromWord(rest[0]) : null;
  if (type) { const options = rest[1] && (splitOptions(rest[1]) || rest[1].split(",").map(tidy)); return { item: { kind: "question", ...applyType(q, type, options) }, dropped }; }
  if (rest.length === 1 && unitOf(rest[0]) && rest[0].length <= 8) return { item: { kind: "question", ...q, type: "number", unit: unitOf(rest[0]) }, dropped };
  const marks = rest.join(" ").match(BOXES);
  const options = marks ? rest.join(" ").split(BOXES).map(tidy).filter(Boolean) : rest.length === 1 ? splitOptions(rest[0]) : rest.length > 2 || isYesNo(rest) ? rest.map(tidy) : null;
  if (options) return { item: { kind: "question", ...withOptions(q, options, MULTI.test(q.label) || Boolean(marks && options.length > 2)) }, dropped };
  return { item: { kind: "question", ...q }, dropped: true };
}
const applyType = (q, type, options) => {
  const { unit, options: old, ...rest } = q;
  const list = (options || old || []).filter(Boolean);
  return { ...rest, type, ...(hasOptions(type) ? { options: list } : {}), ...(type === "number" && unit ? { unit } : {}) };
};

export function parseSheets(sheets) {
  const used = sheets.filter(s => s.rows.some(r => r.length));
  const parts = used.map(s => {
    const at = s.rows.slice(0, 15).findIndex(r => headerOf(r));
    const named = used.length > 1 && !/^(foglio|sheet)\s*\d*$/i.test(s.name) ? [{ kind: "section", title: tidy(s.name), intro: "" }] : [];
    if (at < 0) {
      // Senza intestazioni: una riga con una sola cella può essere un titolo, come negli appunti.
      const wide = s.rows.some(r => r.filter(Boolean).length > 1);
      const lines = s.rows.flatMap((r, i) => {
        const filled = r.filter(Boolean);
        if (!filled.length) return [];
        if (filled.length > 1) return [{ cells: r }];
        const next = s.rows[i + 1]?.filter(Boolean) || [];
        return filled[0].split("\n").map((text, k) => ({ text, gap: k === 0 && !(s.rows[i - 1]?.filter(Boolean).length), heading: wide && next.length > 1 && !/[?:]\s*$/.test(filled[0]) && !FIELD.test(norm(filled[0])) }));
      });
      const p = parseLines(lines);
      return { ...p, items: [...(p.items[0]?.kind === "section" ? [] : named), ...p.items] };
    }
    const cols = headerOf(s.rows[at]), get = (r, k) => (cols[k] === undefined ? "" : tidy(k === "options" ? "" : r[cols[k]]));
    const items = [...(cols.section === undefined ? named : [])];
    let current = null;
    for (const r of s.rows.slice(at + 1)) {
      const title = get(r, "section");
      if (title && title !== current) { items.push({ kind: "section", title, intro: "" }); current = title; }
      const label = get(r, "label");
      if (!label) continue;
      const raw = cols.options === undefined ? "" : (r[cols.options] || "").trim();
      const options = raw ? (splitOptions(raw) || raw.split(",").map(tidy).filter(Boolean)) : null;
      const word = typeFromWord(get(r, "type"));
      let q = cols.type === undefined && !options ? questionFrom(label).q : { label, ...guessType(label) };
      if (options && !word) q = withOptions(q, options, MULTI.test(label));
      if (word) q = applyType(q, word, options);
      if (get(r, "unit")) q = { ...q, type: "number", unit: get(r, "unit") };
      items.push({ kind: "question", ...q, ...(get(r, "hint") ? { hint: get(r, "hint") } : {}), ...(/^(si|x|1|vero|true|obbligator)/.test(norm(get(r, "required"))) ? { required: true } : {}) });
    }
    return { name: "", dropped: 0, skipped: [], items };
  });
  return { name: "", dropped: parts.reduce((n, p) => n + p.dropped, 0), skipped: parts.flatMap(p => p.skipped), items: parts.flatMap(p => p.items) };
}

// ---------------------------------------------------------------- appunti
export const textLines = text => {
  let gap = true;
  return String(text || "").split(/\r?\n/).flatMap(l => { if (!l.trim()) { gap = true; return []; } const out = { text: l, gap }; gap = false; return [out]; });
};
// Righe copiate da una tabella (Excel, Word): celle separate da tabulazioni.
export const parseText = text => {
  const rows = String(text || "").split(/\r?\n/);
  const tabbed = rows.filter(l => /\S\t+\S/.test(l)).length;
  return tabbed && tabbed >= rows.filter(l => l.trim()).length / 2 ? parseSheets([{ name: "", rows: rows.map(l => (l.trim() ? l.split("\t") : [])) }]) : parseLines(textLines(text));
};

// ---------------------------------------------------------------- PDF
// pages: [[{ str, x, y, size, right }]]. Il corpo del testo più grande è un titolo, uno spazio più alto è una riga vuota,
// e una frase andata a capo si ricuce.
export function pdfLines(pages) {
  const weight = new Map();
  for (const it of pages.flat()) { const s = Math.round(it.size * 2) / 2; weight.set(s, (weight.get(s) || 0) + it.str.trim().length); }
  const body = [...weight].sort((a, b) => b[1] - a[1])[0]?.[0] || 10;
  const out = [];
  for (const page of pages) {
    const rows = [];
    for (const it of page) {
      if (!it.str.trim()) continue;
      const row = rows.find(r => Math.abs(r.y - it.y) <= 2.5);
      if (row) row.parts.push(it); else rows.push({ y: it.y, parts: [it] });
    }
    rows.sort((a, b) => b.y - a.y);
    const width = Math.max(0, ...rows.map(r => Math.max(...r.parts.map(p => p.right))));
    let before = null;
    for (const r of rows) {
      r.parts.sort((a, b) => a.x - b.x);
      // Il pallino degli elenchi di Word esce come carattere privato del suo font.
      r.parts = r.parts.map(p => ({ ...p, str: p.str.replace(/[\uf0b7\uf0a7]/g, "• ").replace(/\uf0a8/g, "☐") }));
      const text = r.parts.reduce((s, p, i) => s + (i && p.x - r.parts[i - 1].right > p.size * 0.15 && !s.endsWith(" ") ? " " : "") + p.str, "").replace(/\s+/g, " ").trim();
      // I numeri di pagina non sono domande.
      if (/^(pag(ina|\.)?\s*)?\d{1,3}(\s*(di|\/)\s*\d{1,3})?$/i.test(text)) continue;
      const size = Math.max(...r.parts.map(p => p.size)), right = Math.max(...r.parts.map(p => p.right));
      const gap = !before || before.y - r.y > Math.max(size, before.size) * 1.9;
      // Due colonne staccate sono le celle di una tabella (le caselle da segnare invece restano insieme).
      const cells = [""];
      r.parts.forEach((p, i) => { if (i && p.x - r.parts[i - 1].right > size * 2.5 && tidy(cells[cells.length - 1])) cells.push(""); cells[cells.length - 1] += ` ${p.str}`; });
      if (cells.length > 1 && !HAS_BOX.test(text) && !BLANK_LINE.test(text) && !BULLET.test(text) && !/^\d{1,3}[.)]?$/.test(tidy(cells[0]))) {
        out.push(...(cells.every(c => /[:?]/.test(c)) ? cells.map(c => ({ text: tidy(c), gap })) : [{ cells: cells.map(tidy) }]));
        before = null; continue;
      }
      const heading = size > body * 1.12 && text.length <= 80;
      const prev = out[out.length - 1];
      const wraps = before && !gap && !heading && prev?.text && !prev.heading && before.right > width * 0.82 && !BULLET.test(text) && !NUMBER.test(text) && !BOX_ONE.test(text);
      if (wraps && !/[?:_]$/.test(prev.text)) prev.text += ` ${text}`;
      else out.push({ text, heading, gap });
      before = { y: r.y, size, right };
    }
  }
  return out;
}

// ---------------------------------------------------------------- dal foglio di controllo al questionario
// Una domanda che c'è già (stesso testo) tiene chiave e collegamenti; una uguale a quelle di partenza dell'app prende i suoi.
export function markKnown(items, form) {
  const mine = new Map(questionsOf(form).map(x => [norm(x.label), x]));
  const base = new Map(questionsOf(FULL_FORM).map(x => [norm(x.label), x]));
  let n = 0;
  return items.map(it => {
    const id = `r${n++}`;
    if (it.kind !== "question") return { ...it, id };
    const known = mine.get(norm(it.label)), start = base.get(norm(it.label));
    // Il file dice solo il testo («Fumi?»): tipo e scelte si prendono dalla domanda uguale che c'è già.
    const like = known || start;
    const vague = like && !it.options && (it.type === "text" || it.type === guessType(it.label).type) && like.type !== it.type;
    return { ...it, id, ...(vague ? { type: like.type, options: like.options, unit: like.unit } : {}), exists: Boolean(known), keep: true };
  });
}

/** items scelti → questionario nuovo. mode "add" aggiunge in coda (sezioni con lo stesso titolo si uniscono), "replace" sostituisce. */
export function buildForm(form, items, { mode = "add", name = "" } = {}) {
  const mine = new Map(questionsOf(form).map(x => [norm(x.label), x]));
  const base = new Map(questionsOf(FULL_FORM).map(x => [norm(x.label), x]));
  const out = mode === "replace" ? { ...form, name: name || form.name, sections: [] } : { ...form, sections: form.sections.map(s => ({ ...s, questions: [...s.questions] })) };
  const free = m => m && !questionsOf(out).some(x => x.maps_to === m);
  let current = null, prev = null, added = 0;
  const open = (title, intro) => {
    current = out.sections.find(s => norm(s.title) === norm(title));
    if (!current) { current = { title: title || "Domande", ...(intro ? { intro } : {}), questions: [] }; out.sections.push(current); }
    prev = null;
  };
  for (const it of items) {
    if (it.kind === "section") { open(it.title, it.intro); continue; }
    // Lasciata fuori perché c'è già: «Se sì, quali?» che viene dopo si lega a quella che ho.
    if (!it.keep || !it.label.trim()) { prev = (mode === "add" && mine.get(norm(it.label))) || null; continue; }
    if (!current) { const before = prev; open("Domande"); prev = before; }
    const old = mode === "replace" ? mine.get(norm(it.label)) : null;
    const like = old || base.get(norm(it.label));
    const taken = old && questionsOf(out).some(x => x.key === old.key);
    const q = { key: old && !taken ? old.key : newQuestionKey({ sections: [...out.sections, ...(mode === "replace" ? form.sections : [])] }, it.label), label: it.label.trim(), type: it.type };
    if (it.unit && it.type === "number") q.unit = it.unit;
    if (hasOptions(it.type)) q.options = it.options || [];
    if (it.required) q.required = true;
    if (it.hint || like?.hint) q.hint = it.hint || like.hint;
    if (like?.auto && it.type === "date") q.auto = like.auto;
    if (free(like?.maps_to) && mapFits(like.maps_to, it.type)) q.maps_to = like.maps_to;
    if (it.after && prev?.type === "yesno") q.show_if = { key: prev.key, is: it.after };
    else if (old?.show_if) q.show_if = old.show_if;
    current.questions.push(q); prev = q; added += 1;
  }
  out.sections = out.sections.filter(s => s.questions.length || (mode === "add" && form.sections.some(x => x.title === s.title)));
  return { form: cleanForm(out).form, added };
}

// Domande collegate all'app che con «sostituisci» si perderebbero: si dice prima.
export const lostLinks = (form, next) => {
  const maps = new Set(questionsOf(next).map(x => x.maps_to));
  return questionsOf(form).filter(x => x.maps_to && !maps.has(x.maps_to)).map(x => x.label);
};

// Il questionario in Excel: serve da modello e si può ricaricare dopo averlo cambiato.
export const formSheet = form => ({ name: "Questionario", columns: [
  { header: "Sezione", width: 24 }, { header: "Domanda", type: "long", width: 48 }, { header: "Tipo", width: 16 }, { header: "Scelte", type: "long", width: 44 },
  { header: "Unità", width: 10 }, { header: "Obbligatoria", width: 13 }, { header: "Suggerimento", type: "long", width: 44 }],
rows: form.sections.flatMap(s => s.questions.map(x => [s.title, x.label, QUESTION_TYPES[x.type], (x.options || []).join(" / "), x.unit || "", x.required ? "Sì" : "", x.hint || ""])) });

// ---------------------------------------------------------------- file
const MAX = 15e6;
export async function readIntakeFile(file) {
  const ext = (/\.([a-z0-9]+)$/i.exec(file.name || "")?.[1] || "").toLowerCase();
  if (file.size > MAX) throw new Error("Il file è troppo grande: fino a 15 MB.");
  if (ext === "doc" || ext === "xls") throw new Error(`È un formato vecchio: aprilo e salvalo come .${ext}x, poi caricalo di nuovo.`);
  const office = ["docx", "xlsx", "xlsm"].includes(ext);
  if (!office && !["pdf", "csv", "tsv", "txt", "md"].includes(ext)) throw new Error("Questo tipo di file non si legge. Vanno bene Excel, Word, PDF, CSV e testo.");
  if (office && typeof DecompressionStream === "undefined") throw new Error("Questo browser è troppo vecchio per aprire Word ed Excel: aggiornalo, o incolla il testo.");
  let found;
  try {
    if (ext === "pdf") found = parseLines(pdfLines(await readPdf(file)));
    else if (office) {
      const { docxLines, xlsxSheets } = await import("./officeText.js");
      const bytes = new Uint8Array(await file.arrayBuffer());
      found = ext === "docx" ? parseLines(await docxLines(bytes)) : parseSheets(await xlsxSheets(bytes));
    } else {
      const { csvRows } = await import("./officeText.js");
      const raw = new Uint8Array(await file.arrayBuffer());
      // I CSV salvati da Excel in italiano spesso non sono UTF-8: senza questo gli accenti si rompono.
      let text;
      try { text = new TextDecoder("utf-8", { fatal: true }).decode(raw); } catch { text = new TextDecoder("windows-1252").decode(raw); }
      found = ext === "csv" || ext === "tsv" ? parseSheets([{ name: "", rows: csvRows(text) }]) : parseText(text);
    }
  } catch { throw new Error("Non riesco a leggere il file: potrebbe essere rovinato o protetto da password."); }
  if (!found.items.some(x => x.kind === "question")) {
    throw new Error(ext === "pdf" ? "In questo PDF non trovo testo: forse è una scansione. Prova con il Word di partenza, o incolla le domande."
      : "Non trovo domande in questo file. Prova a incollare il testo.");
  }
  return found;
}

async function readPdf(file) {
  const [{ getDocument, GlobalWorkerOptions }, worker] = await Promise.all([import("pdfjs-dist/build/pdf.mjs"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
  GlobalWorkerOptions.workerSrc = worker.default;
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const doc = await task.promise;
    const pages = [];
    for (let n = 1; n <= Math.min(doc.numPages, 30); n += 1) {
      const page = await doc.getPage(n);
      const { items } = await page.getTextContent();
      pages.push(items.filter(i => i.str).map(i => ({ str: i.str, x: i.transform[4], y: i.transform[5], size: Math.hypot(i.transform[2], i.transform[3]) || i.height || 10, right: i.transform[4] + (i.width || 0) })));
      page.cleanup();
    }
    return pages;
  } finally { await task.destroy(); }
}
