// Dieta scritta in modo qualunque (righe di testo, tabelle di Word o Excel) → struttura semplice, sul dispositivo e senza IA:
//   { name, days: [{ name, weekdays, totals, meals: [{ name, totals, notes, groups }] }], supplements, notes, unplaced }
// La stessa struttura la prepara l'IA per le foto (supabase/functions/_shared/dietAi.js); dietPlan.js la trasforma nel piano.
// Righe in ingresso: { text } oppure { cells: [...] }. Quello che non si capisce finisce in unplaced: si chiede, non si butta.
import { food, hasQuantity, parseFood, parseFoodLine, toNumber, unitOf } from "./dietFood.js";

const plain = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : s);
const soften = s => { const t = String(s).trim(); return /[a-zà-ù]/.test(t) ? cap(t) : cap(t.toLowerCase()); };
const words = s => s.split(/\s+/).filter(Boolean).length;
const clean = s => String(s || "").replace(/[\uf0b7\uf0a7]/g, "•").replace(/[^\S\n]+/g, " ").trim();

const WD = ["lun(?:edi)?", "mar(?:tedi)?", "mer(?:coledi)?", "gio(?:vedi)?", "ven(?:erdi)?", "sab(?:ato)?", "dom(?:enica)?"];
const WD_ANY = `(?:${WD.join("|")})`;
const WD_LINE = new RegExp(`^(?:il |ogni |giorno |giorni |di )*${WD_ANY}\\b['’.]?(?:\\s*(?:,|/|-|–|\\+|e|al|a)\\s*${WD_ANY}\\b['’.]?)*$`);
export function weekdaysIn(text) {
  const t = plain(text).replace(/['’.]/g, "");
  const at = [...t.matchAll(new RegExp(`\\b${WD_ANY}\\b`, "g"))].map(m => WD.findIndex(w => new RegExp(`^${w}$`).test(m[0])) + 1);
  // «dal lunedì al venerdì», «lun-ven»: un intervallo; con tre o più giorni il trattino li separa e basta.
  if (at.length === 2 && at[1] > at[0] + 1 && (/\bal?\b/.test(t) || /[a-z]\s*[-–]\s*[a-z]/.test(t))) return Array.from({ length: at[1] - at[0] + 1 }, (_, i) => at[0] + i);
  if (!at.length && /\bweek ?end\b|fine settimana/.test(t)) return [6, 7];
  return [...new Set(at)].sort();
}
// Intestazione di un giorno: { name, weekdays, rest }. rest è quello che segue i due punti.
const DAY = /^(?:giorn[oi]|day|menu|schema|piano)\s*(?:n\.?\s*)?(?:[a-g]|\d{1,2}|on|off)$|^(?:giorn[oi]\s+|day\s+)?(?:di\s+|con\s+|senza\s+|no\s+)?(?:allenamento|riposo|workout|training|rest|on|off)(?:\s+day)?$|^giorn[oi]\s+(?:di\s+|con\s+|senza\s+|dell?['’a]\s*)[a-z' ]{3,30}$|^tutti i giorni$|^(?:nel\s+)?(?:week ?end|fine settimana)$/;
export function dayHeader(text) {
  const [, head, rest = ""] = clean(text).match(/^([^:]{2,60}?)\s*(?::\s*(.*))?$/) || [];
  if (!head || (hasQuantity(head) && !/^(?:giorn|day|menu)/i.test(head))) return null;
  const t = plain(head).replace(/^[-–•*#]+\s*/, "").replace(/[.\s]+$/, "");
  const base = t.replace(/\s*\([^)]*\)$/, "").replace(/\s+[-–]\s+(?!.*\b(?:lun|mar|mer|gio|ven|sab|dom)).*$/, "").replace(/^(?:dal?|nei|nel|il)\s+/, "");
  if (!DAY.test(base) && !WD_LINE.test(base)) return null;
  return { name: soften(clean(head).replace(/^[-–•*#]+\s*/, "")), weekdays: weekdaysIn(head), rest };
}
const MEAL = /^(?:(?:prima|seconda)\s+colazione|colazione|pranzo|cena|(?:primo |secondo |terzo )?spuntino|merenda|snack|break|brunch|aperitivo|(?:meta|mezza)\s+mattin[ao]|(?:meta\s+|mezzo\s+)?pomeriggio|mattina|dopo\s*cena|pasto\s*(?:n\.?\s*)?\d|(?:pre|post|intra|durante)[\s-]*(?:workout|wo|allenamento|nanna|gara)|prima di dormire|prima dell['’]?\s*allenamento|dopo l['’]?\s*allenamento)\b/;
const TIME = /\(?\b(?:(?:alle\s+)?ore\s+|alle\s+)?([01]?\d|2[0-3])[:.]([0-5]\d)\)?|\(?\b(?:alle\s+)?ore\s+([01]?\d|2[0-3])\b\)?/i;
const KCAL_TAIL = /[(\-–\s]*\b\d{2,4}\s*(?:kcal|cal)\b\)?/i;
export function mealHeader(text) {
  let t = clean(text).replace(/^[-–•*#]+\s*/, "");
  const time = t.match(TIME);
  // L'ora fa parte del titolo solo se sta all'inizio: «Pasta 80 g alle 13:00» no.
  if (time && (time.index === 0 || MEAL.test(plain(t)))) t = t.replace(TIME, " ").replace(/\s+/g, " ").replace(/^[\s\-–:,]+/, "").trim();
  const kcal = t.match(KCAL_TAIL);
  if (kcal) t = t.replace(KCAL_TAIL, " ").replace(/\s+/g, " ").trim();
  const m = plain(t).match(MEAL);
  if (!m) return null;
  // Nome del pasto, qualche parola di precisazione, poi i due punti, un trattino o la fine.
  const [, head, sep = "", rest = ""] = t.match(/^(.*?)(?:\s*(:|\s[-–=]\s)\s*(.*))?$/) || [];
  const freeMeal = head.match(/\s+\(?(liber[oa]|sgarro)\)?\s*$/i);
  if (freeMeal) return { name: soften(head.slice(0, freeMeal.index)), rest: "", time: timeText(time), kcal: "", note: [soften(freeMeal[1]), rest].filter(Boolean).join(". ") };
  // «Pasto 2 - Pranzo»: il nome vero è il secondo.
  if (/^pasto/.test(m[0]) && MEAL.test(plain(rest)) && words(rest) <= 3) return { name: soften(rest), rest: "", time: timeText(time), kcal: "" };
  if (hasQuantity(head.replace(/\d+\s*$/, "").slice(m[0].length))) {
    // «Colazione 200 ml di latte»: senza due punti, il nome del pasto e poi subito il cibo.
    const after = t.slice(m[0].length).trim();
    return hasQuantity(after) ? { name: soften(t.slice(0, m[0].length)), rest: after, time: timeText(time), kcal: "" } : null;
  }
  if (words(head) > words(m[0]) + 3 || (!sep && /[.!?]$/.test(head) && words(head) > 2)) return null;
  return { name: soften(head.replace(/[\s.,;]+$/, "")), rest, time: timeText(time), kcal: kcal ? kcal[0].replace(/^[\s(\-–]+|\)$/g, "") : "" };
}
const timeText = m => (m ? `${String(m[1] ?? m[3]).padStart(2, "0")}:${m[2] ?? "00"}` : "");
const SUPPLEMENTS = /^(?:integrazione|integratori|supplement\w*|integratori alimentari|integrazione (?:alimentare|consigliata|giornaliera))\s*(?::|$)/;
const NOTES = /^(?:note?|indicazioni|consigli|avvertenze|regole|raccomandazioni|linee guida|suggerimenti|osservazioni|istruzioni|alimenti (?:da evitare|vietati|consentiti|liberi|sconsigliati)|da evitare|idratazione|acqua|condimenti|cotture|sgarro|pasto libero)\b[^:]{0,30}(?::|$)/;
const OPTION = /^(?:opzione|alternativa|variante|scelta|proposta)\s*(?:n\.?\s*)?(\d|[a-f])\b\s*[:.)\-–]?\s*(.*)$/i;
const OR_LINE = /^[-–•*\s]*(?:oppure|in alternativa|alternativa|alternative|o)\b\s*:?\s*(.+)$/i;
const TITLE = /^(?:(?:il\s+)?(?:mio\s+|tuo\s+)?(?:piano|schema|programma|regime|dieta|menu)\b.*|pag(?:ina|\.)?\s*\d+.*|\d{1,3}(?:\s*(?:di|\/)\s*\d{1,3})?|data\b.*|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})$/;
// Intestazioni e dati della persona: non sono dieta e non si riportano.
const PERSONAL = /^(?:nome|cognome|paziente|cliente|atleta|assistit[oa]|dott\.?|dott\.?ssa|dr\.?|nutrizionista|dietista|biologo|tel\.?|cell\.?|telefono|e-?mail|p\.? ?iva|c\.?f\.?|codice fiscale|indirizzo|via|studio|eta|sesso|altezza|peso(?= attuale| corporeo| iniziale|\s*[:=])|bmi|nat[oa] il|data di nascita)\b/;

// «Totale 2000 kcal, C 230 g, P 150 g, G 55 g»: si usa solo se ci sono tutti e quattro i valori.
export function readTotals(text) {
  const t = plain(text), n = "(\\d+(?:[.,]\\d+)?)";
  const near = label => { const m = t.match(new RegExp(`\\b(?:${label})\\b\\s*(?:tot\\w*)?\\s*[:=]?\\s*${n}`)) || t.match(new RegExp(`${n}\\s*g?r?\\s*(?:di\\s+)?(?:${label})\\b`)); return m ? toNumber(m[1]) : null; };
  const kcal = t.match(new RegExp(`${n}\\s*k?cal`)) || t.match(new RegExp(`(?:kcal|calorie|energia)\\s*[:=]?\\s*${n}`));
  const out = { kcal: kcal ? toNumber(kcal[1]) : null, carbs: near("carboidrati|carbo|carb|cho|c"), protein: near("proteine|prot|pro|p"), fat: near("grassi|lipidi|lip|fat|g") };
  return Object.values(out).every(v => v !== null) ? out : null;
}

/** Riga di un integratore: «Creatina 5 g dopo pranzo», «Omega 3: 2 capsule a cena». */
export function readSupplement(text) {
  const raw = clean(text).replace(/^[-–•*]+\s*/, "");
  const f = parseFood(raw);
  if (!f || words(f.c.name) > 7) return null;
  const when = plain(raw).match(/\b(?:a colazione|a pranzo|a cena|prima di dormire|al mattino|la mattina|la sera|(?:prima|dopo|durante)\s+(?:(?:di\s+)?(?:colazione|pranzo|cena|dormire)|l['’]?\s*allenamento|dell['’]?\s*allenamento|i pasti)|ai pasti|a digiuno|pre[\s-]?workout|post[\s-]?workout|a stomaco (?:vuoto|pieno))\b/);
  const instructions = when ? clean(f.note.replace(new RegExp(when[0].replace(/['’]/g, "['’]?"), "i"), "")).replace(/^[,;\s]+/, "") : f.note;
  // «Creatina dopo pranzo 5 g»: il momento non è parte del nome.
  const name = when ? clean(f.c.name.replace(new RegExp(`\\s*[,(\\-–]?\\s*${when[0]}.*$`, "i"), "")) || f.c.name : f.c.name;
  return { name, dose: f.c.qty === null ? null : { qty: f.c.qty, unit: f.c.unit }, moment: when ? cap(when[0]) : null, instructions: instructions || null, alternate: /giorni altern|un giorno si/.test(plain(raw)), raw };
}

// ---------------------------------------------------------------- Tabelle
const COLS = [["day", /^(?:giorn[oi]|day)$/], ["meal", /^(?:past[oi]|momento|quando|meal|orario|ora)$/], ["food", /^(?:aliment[oi]|cib[oi]|descrizione|food|prodotto|ingredient[ei]|cosa)\b/],
  ["qty", /^(?:quantita|q\.?ta|qta|grammi|grammatura|g|gr|peso|dose|porzione|quantity)(?:\s*[([].*)?$/], ["unit", /^(?:unita|u\.?m\.?|misura)\b/],
  ["alt", /^(?:alternativ[ae]|sostituzion[ei]|oppure|in alternativa|equivalent[ei])\b/], ["note", /^(?:note?|osservazioni|commenti)\b/],
  ["kcal", /^(?:kcal|calorie|energia|cal)\b/], ["carbs", /^(?:carboidrati|carbo|carb|cho|c|glucidi)(?:\s*[([].*)?$/], ["protein", /^(?:proteine|prot|pro|p)(?:\s*[([].*)?$/], ["fat", /^(?:grassi|lipidi|fat|lip)(?:\s*[([].*)?$/]];
const headerOf = cells => {
  const map = {};
  cells.forEach((c, i) => { const k = COLS.find(([, re]) => re.test(plain(c)))?.[0]; if (k && !(k in map)) map[k] = i; });
  return "food" in map && Object.keys(map).length >= 2 ? map : null;
};
const many = (cells, test) => cells.filter(c => c && test(c)).length;
const lines = cell => String(cell || "").split(/\n/).map(clean).filter(Boolean);

// Una tabella diventa righe nell'ordine in cui si leggerebbe a voce: giorno, pasto, alimenti.
export function tableToRows(table, name = "") {
  const rows = table.map(r => Array.from(r, c => String(c ?? "").trim()));
  const at = rows.findIndex(r => headerOf(r) || many(r.slice(0), dayHeader) >= 2 || many(r, c => mealHeader(c) && !mealHeader(c).rest) >= 2);
  if (at < 0) return rows.map(cells => ({ cells }));
  const before = rows.slice(0, at).map(cells => ({ cells }));
  const head = rows[at], body = rows.slice(at + 1);
  const cols = headerOf(head);
  if (cols) {
    const out = [];
    let unit = plain(head[cols.qty]).match(/\b(g|gr|grammi|ml|peso)\b/) ? (/\bml\b/.test(plain(head[cols.qty])) ? "ml" : "g") : "";
    let lastDay = "", lastMeal = "";
    for (const r of body) {
      const get = k => (k in cols ? clean(r[cols[k]]) : "");
      if (!r.some(Boolean)) continue;
      if (headerOf(r)) { unit = unit || ""; continue; } // intestazione ripetuta a ogni pagina
      if (get("day") && get("day") !== lastDay) { lastDay = get("day"); lastMeal = ""; out.push({ day: lastDay }); }
      if (get("meal") && get("meal") !== lastMeal) { lastMeal = get("meal"); out.push({ meal: lastMeal }); }
      const f = get("food"), q = get("qty");
      if (!f) { if (!get("day") && !get("meal")) out.push({ text: r.filter(Boolean).join(" ") }); continue; }
      // Riga con una sola cella piena: è un titolo (il pasto o il giorno) dentro la tabella.
      if (r.filter(Boolean).length === 1) { out.push({ text: f }); continue; }
      if (/^tot/i.test(f)) { out.push({ text: r.map((c, i) => (c ? `${i === cols.food ? "" : head[i]} ${c}` : "")).filter(Boolean).join(" ") }); continue; }
      const values = Object.fromEntries(["kcal", "carbs", "protein", "fat"].map(k => [k, toNumber(get(k).replace(/[^\d.,]/g, ""))]));
      out.push({ item: { food: f, qty: q, unit: get("unit") || unit, alt: get("alt"), note: get("note"), values } });
    }
    return [...before, ...out];
  }
  const days = many(head, dayHeader) >= 2;
  const out = [];
  if (days) {
    // Settimana in orizzontale: i giorni nelle colonne, i pasti nelle righe.
    head.forEach((h, x) => {
      if (!h || !dayHeader(h)) return;
      out.push({ day: h });
      let meal = "";
      for (const r of body) {
        const first = head.findIndex(c => dayHeader(c)) > 0 ? r[0] : "";
        if (first && first !== meal) { meal = first; out.push(...lines(first).slice(0, 1).map(m => ({ meal: m }))); }
        out.push(...lines(r[x]).map(text => ({ text })));
      }
    });
  } else {
    // I pasti nelle colonne, i giorni nelle righe.
    for (const r of body) {
      if (!r.some(Boolean)) continue;
      if (r[0] && dayHeader(r[0])) out.push({ day: r[0] });
      head.forEach((h, x) => { if (h && mealHeader(h) && r[x]) { out.push({ meal: h }); out.push(...lines(r[x]).map(text => ({ text }))); } });
    }
  }
  return [...(name && dayHeader(name) ? [{ day: name }] : []), ...before, ...out];
}
/** Fogli di Excel → righe. Un foglio che si chiama come un giorno («Lunedì», «ON») apre quel giorno. */
export const sheetRows = sheets => sheets.flatMap(s => {
  const rows = tableToRows(s.rows);
  return s.name && dayHeader(s.name) && !rows.some(r => r.day) ? [{ day: s.name }, ...rows] : rows;
});
/** Righe di Word: le tabelle (righe con cells consecutive) si leggono come tabelle, il resto come testo. */
export function documentRows(list) {
  const out = [];
  for (let i = 0; i < list.length; i += 1) {
    if (!list[i].cells) { out.push(...lines(list[i].text).map(text => ({ text }))); continue; }
    const table = [];
    while (i < list.length && list[i].cells) { table.push(list[i].cells); i += 1; }
    i -= 1;
    out.push(...tableToRows(table));
  }
  return out;
}
export const textRows = text => String(text || "").split(/\r?\n/).map(t => (t.includes("\t") ? { cells: t.split("\t") } : { text: t }));
/** Testo leggibile delle righe, per l'IA e per ritrovare i numeri. */
export const rowsToText = rows => rows.map(r => r.day ? `\n# ${r.day}` : r.meal ? `## ${r.meal}` : r.item
  ? [r.item.food, [r.item.qty, r.item.unit].filter(Boolean).join(" "), r.item.alt && `oppure ${r.item.alt}`, r.item.note].filter(Boolean).join(" | ")
  : r.cells ? r.cells.map(c => String(c).replace(/\s*\n\s*/g, "; ")).filter(c => c.trim()).join(" | ") : r.text).filter(t => t !== undefined).join("\n").replace(/\n{3,}/g, "\n\n").trim();

// ---------------------------------------------------------------- Lettura
export function readDiet(input) {
  const rows = input.flatMap(r => {
    if (!r.cells) return [r];
    const cells = r.cells.map(clean).filter(Boolean);
    if (!cells.length) return [];
    // Riga di tabella senza intestazione: «Colazione | latte 200 ml», oppure «Pasta | 80 g | oppure riso».
    if (cells.length > 1 && dayHeader(cells[0])) return [{ day: cells[0] }, ...cells.slice(1).flatMap(c => lines(c).map(text => ({ text })))];
    if (cells.length > 1 && mealHeader(cells[0]) && !mealHeader(cells[0]).rest) return [{ meal: cells[0] }, ...r.cells.slice(r.cells.findIndex(c => clean(c)) + 1).flatMap(c => lines(c).map(text => ({ text })))];
    return [{ text: cells.join(cells.length === 2 && /^\d/.test(cells[1]) ? " " : " ") }];
  });
  const texts = rows.filter(r => r.text).map(r => clean(r.text)).filter(Boolean);
  // Gli appunti scritti tutti in minuscolo non hanno righe «che continuano»: si riconoscono solo se di solito si inizia maiuscolo.
  const lowerStyle = texts.filter(t => /^[a-zà-ù]/.test(t)).length > texts.length * 0.4;
  const diet = { name: "", days: [], supplements: [], notes: [], unplaced: [], warnings: [] };
  let day = null, meal = null, section = "", option = null, lastText = "", sums = null;

  const openDay = h => { day = { name: h.name, weekdays: h.weekdays || [], totals: null, meals: [] }; diet.days.push(day); meal = null; option = null; section = ""; };
  const openMeal = h => {
    if (!day) openDay({ name: "Tutti i giorni" });
    meal = { name: h.name, totals: null, notes: [], groups: [] }; sums = null;
    if (h.time) meal.notes.push(`Ore ${h.time}`);
    if (h.kcal) meal.notes.push(h.kcal);
    if (h.note) meal.notes.push(h.note);
    day.meals.push(meal); option = null; section = "";
  };
  const addGroups = groups => {
    if (option) { for (const g of groups) { option.foods.push(...g.options[0].foods); if (g.options.length > 1) diet.unplaced.push({ text: `${meal.name}: ${g.options.slice(1).map(o => o.foods.map(f => f.c.raw).join(" + ")).join(" oppure ")}` }); } return; }
    meal.groups.push(...groups);
  };
  const item = it => {
    if (!meal) { diet.unplaced.push({ text: [it.food, it.qty, it.unit].filter(Boolean).join(" ") }); return; }
    const u = unitOf(it.unit) || "";
    const qtyText = it.qty && /^[\d.,/ ½¼¾-]+$/.test(it.qty) ? `${it.qty} ${u}`.trim() : it.qty;
    const main = parseFoodLine(it.qty ? `${it.food}: ${qtyText}` : it.food);
    if (!main.groups.length) return;
    if (it.note) main.groups[main.groups.length - 1].options[0].foods.forEach((f, i) => { if (!i) f.note = [f.note, it.note].filter(Boolean).join(". "); });
    if (it.alt && main.groups.length === 1) {
      const base = main.groups[0].options[0].foods[0]?.c;
      for (const part of it.alt.split(/\s*(?:\n|;|\/|,(?!\d)|\boppure\b)\s*/i).filter(Boolean)) {
        // Il numero nella colonna delle alternative ha la stessa unità della colonna delle quantità.
        const a = u && /\p{L}\s+\d+(?:[.,]\d+)?$/u.test(part) ? `${part} ${u}` : part;
        const f = parseFood(a);
        if (!f) continue;
        if (f.c.qty === null && !f.c.free && base?.qty != null) f.c = { ...f.c, qty: base.qty, unit: base.unit, doubt: { why: "Vale la stessa quantità dell'altro?", seen: `${it.food} ${qtyText} · ${a}` } };
        main.groups[0].options.push({ foods: [f] });
      }
    }
    addGroups(main.groups);
    sums ||= { list: [] };
    sums.list.push(it.values);
    // Valori scritti accanto a ogni alimento: il totale del pasto è la loro somma, solo se ci sono tutti.
    meal.totals = sums.list.length === meal.groups.length && sums.list.every(v => Object.values(v).every(n => n !== null))
      ? Object.fromEntries(["kcal", "carbs", "protein", "fat"].map(k => [k, Math.round(sums.list.reduce((s, v) => s + v[k], 0) * 10) / 10])) : null;
  };

  for (const r of rows) {
    if (r.day) { const h = dayHeader(r.day); openDay(h || { name: soften(clean(r.day)), weekdays: weekdaysIn(r.day) }); continue; }
    if (r.meal) { const h = mealHeader(r.meal); openMeal(h || { name: soften(clean(r.meal)) }); if (h?.rest) addGroups(parseFoodLine(h.rest).groups); continue; }
    if (r.item) { item(r.item); continue; }
    const line = clean(r.text);
    const t = plain(line).replace(/^[-–•*#]+\s*/, "");
    if (!t || /^[-–_=.*|\s]+$/.test(t)) { lastText = ""; continue; }
    if (SUPPLEMENTS.test(t)) { section = "supplements"; meal = option = null; const rest = line.split(/:\s*/).slice(1).join(": "); if (rest) pushSupplement(rest); continue; }
    if (NOTES.test(t) && !hasQuantity(t.split(":")[0])) { section = "notes"; option = null; const [, rest = ""] = line.match(/:\s*(.*)$/) || []; if (!/^note?\b/.test(t)) diet.notes.push(line); else if (rest) diet.notes.push(rest); lastText = ""; continue; }
    const opt = meal && line.match(OPTION);
    if (opt) {
      if (!option) { option = { group: { options: [] } }; meal.groups.push(option.group); }
      option = { group: option.group, foods: [] };
      option.group.options.push(option);
      if (opt[2]) addGroups(parseFoodLine(opt[2]).groups);
      continue;
    }
    const d = dayHeader(line);
    if (d) { openDay(d); if (d.rest) { const m = mealHeader(d.rest); if (m) { openMeal(m); if (m.rest) addGroups(parseFoodLine(m.rest).groups); } else diet.unplaced.push({ text: d.rest }); } continue; }
    const m = mealHeader(line);
    if (m) {
      openMeal(m);
      if (m.rest) (hasQuantity(m.rest) || words(m.rest) <= 6 && !/\bliber[ao]\b/i.test(m.rest) ? addGroups(parseFoodLine(m.rest).groups) : meal.notes.push(m.rest));
      lastText = "";
      continue;
    }
    if (section === "supplements") { pushSupplement(line); continue; }
    const totals = readTotals(line);
    if (totals && (meal || day)) { if (/giorn/.test(t) || !meal || meal.totals) day.totals = totals; else meal.totals = totals; continue; }
    if (section === "notes") { diet.notes.push(line); continue; }
    if (!meal) {
      if (PERSONAL.test(t) || TITLE.test(t)) continue;
      if (hasQuantity(line) && words(line) <= 12) diet.unplaced.push({ text: line });
      else if (day || words(line) > 5) diet.notes.push(line);
      continue;
    }
    if (/^tot(?:ale)?\b/.test(t) || /^\d+(?:[.,]\d+)?\s*k?cal\b/.test(t)) { meal.notes.push(line); continue; }
    const or = line.match(OR_LINE);
    if (or && (!/^[-–•*\s]*o\b/i.test(line) || hasQuantity(line))) {
      const read = parseFoodLine(or[1]);
      const target = !option && meal.groups[meal.groups.length - 1];
      if (target && read.groups.length) {
        const base = target.options[0].foods.length === 1 ? target.options[0].foods[0].c : null;
        const options = read.groups.length > 1 ? [{ foods: read.groups.flatMap(g => g.options[0].foods) }] : read.groups[0].options;
        for (const o of options) for (const f of o.foods) if (f.c.qty === null && !f.c.free && base?.qty != null && o.foods.length === 1) f.c = { ...f.c, qty: base.qty, unit: base.unit, doubt: { why: "Vale la stessa quantità dell'altro?", seen: line } };
        target.options.push(...options);
      } else diet.unplaced.push({ text: line });
      lastText = "";
      continue;
    }
    const known = hasQuantity(line);
    // Riga andata a capo: «Petto di pollo alla griglia con» + «limone 150 g».
    if (!lowerStyle && !option && lastText && /^[a-zà-ù(]/.test(line)) {
      const g = meal.groups[meal.groups.length - 1];
      const f = g?.options.at(-1).foods.at(-1);
      if (f && f.c.qty === null && !f.c.free && known) { const again = parseFoodLine(`${lastText} ${line}`); if (again.groups.length === 1) { meal.groups[meal.groups.length - 1] = again.groups[0]; lastText = ""; continue; } }
      if (f && !known && /^(?:\(|(?:a|al|alla|alle|con|di|da|del|della|in|per|senza|ben|non|e|o|anche|crud[oa]|cott[oa]|sgocciolat[oa]|pesat[oa]|tipo|possibilmente|preferibilmente|es\.?)\b)/.test(line)) { f.note = [f.note, line].filter(Boolean).join(" "); continue; }
    }
    // Una frase senza quantità è un'indicazione sul pasto, non un alimento.
    if (!known && (words(line) > 7 || /[.!]$/.test(line) && words(line) > 3 || /^\(.*\)$/.test(line))) { meal.notes.push(line.replace(/^\((.*)\)$/, "$1")); lastText = ""; continue; }
    const read = parseFoodLine(line);
    if (read.groups.length) addGroups(read.groups); else diet.unplaced.push({ text: line });
    lastText = line;
  }
  function pushSupplement(line) { const s = readSupplement(line); if (s) diet.supplements.push(s); else diet.notes.push(line); }

  for (const d of diet.days) {
    for (const x of d.meals) x.groups = x.groups.map(g => ({ options: g.options.map(o => ({ foods: o.foods })).filter(o => o.foods.length) })).filter(g => g.options.length);
    for (const x of d.meals) if (!x.groups.length && !x.notes.length) diet.warnings.push(`${d.name}, ${x.name.toLowerCase()}: non ho letto nessun alimento.`);
    d.meals = d.meals.filter(x => x.groups.length || x.notes.length);
  }
  diet.days = diet.days.filter(d => d.meals.length);
  return diet;
}

export const foodsOf = diet => diet.days.flatMap(d => d.meals.flatMap(m => m.groups.flatMap(g => g.options.flatMap(o => o.foods))));
/** Si può usare così com'è? Altrimenti la rilegge l'IA. */
export function isClear(diet) {
  const foods = foodsOf(diet);
  const sure = foods.filter(f => f.c.qty !== null || f.c.free).length;
  const meals = Math.max(0, ...diet.days.map(d => d.meals.length));
  return meals >= 2 && foods.length >= 4 && sure / foods.length >= 0.6 && diet.unplaced.length <= foods.length * 0.25;
}
export { food };
