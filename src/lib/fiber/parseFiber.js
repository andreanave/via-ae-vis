// Lettura del piano alimentare esportato da Fiber (PDF -> righe di testo -> piano strutturato).
//
// Come è fatto il PDF:
// - pagina 1: intestatario, distribuzione settimanale (A/B per lunedì..domenica) e media settimanale;
// - una sezione per tipo di giorno ("A Giorni di allenamento", "B GIORNI di RIPOSO") con i totali stampati;
// - i pasti con i propri totali; ogni pasto è una sequenza di gruppi: la prima riga del pasto e ogni riga
//   che inizia con "+" aprono un gruppo, le righe "oppure ..." sono alternative dello stesso gruppo;
//   un'opzione può essere composta ("Filetto di tonno 130g + Olive verdi 30g");
// - le altre righe sono note dell'opzione precedente (marca, varietà, frequenza settimanale);
// - "Note": integratori (tutti i giorni / giorni alterni, per momento) e tabelle porzioni ("PORZIONI FRUTTA").
// I gruppi continuano oltre il salto pagina, perché il parser legge le righe di seguito.
//
// Variante "giorno unico" (piano uguale tutti i giorni): al posto di "A Giorni..." c'è "TUTTI I GIORNI",
// senza distribuzione settimanale; i pasti possono chiamarsi "Pranzo / Cena" e "Cena / Pranzo" (si scambiano).
// A volte Fiber stampa il nome del pasto da solo e i totali in fondo alla riga dopo, attaccati a una nota del pasto.
//
// Il parser non inventa valori: conserva i totali stampati, calcola la somma dei pasti e segnala le differenze.

import { parseFoodText, parseHousehold, parseQuantity, toNumber } from "./quantity.js";
import { linkFor, parseDiscount } from "./supplementLinks.js";

export const PARSER_VERSION = "fiber-1";

export const WEEKDAYS = ["lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"];
const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto",
  "settembre", "ottobre", "novembre", "dicembre"];

const MACROS = ["carbs", "protein", "fat", "kcal"];
const NUM = "(\\d+(?:[.,]\\d+)?)";
const FOUR_NUMBERS = new RegExp(`^${NUM}\\s+${NUM}\\s+${NUM}\\s+${NUM}$`);
const MEAL_HEADER = new RegExp(`^(?![+]|oppure\\b)(.+?)\\s+${NUM}\\s+${NUM}\\s+${NUM}\\s+${NUM}$`, "i");
// "A Giorni di allenamento", ma anche un giorno a sé col nome del giorno della settimana ("D Domenica", Guè 13/12).
const DAY_HEADER = new RegExp(`^([A-Z])\\s+((?:giorn[io]|lunedì|martedì|mercoledì|giovedì|venerdì|sabato|domenica)\\b.*?)(?:\\s+${NUM}\\s+${NUM}\\s+${NUM}\\s+${NUM})?$`, "i");
const MACRO_LABELS = /^carb\s+prot\s+grassi\s+calorie$/i;
const NOISE = [/^\[pagina \d+\]$/i, /^powered by tcpdf/i];
const FREQUENCY = /frequenza\s+consumo\s+settimanale\s*:\s*massimo\s+(\d+)\s+volt[ae]\.?/i;
const EVERY_DAY = /^tutti\s+i\s+giorni$/i;
// Nome di pasto stampato da solo (i totali arrivano nella riga dopo).
const MEAL_NAME = /^(colazione|pranzo|cena|spuntino|merenda|pre|post|intra)\b[^\d+]*$/i;
const TRAILING_FOUR = new RegExp(`^(.*?)\\s*${NUM}\\s+${NUM}\\s+${NUM}\\s+${NUM}$`);
const QTY_ONLY = /^\d+(?:[.,]\d+)?\s*(?:g|gr|ml|kg)\.?$/i;
const URL_AT_END = /https?:\/\/\S*$/i;
const OPTION = /^oppure\s+(.+)$/i;
const GROUP = /^\+\s*(.+)$/;
const PORTION_TITLE = /^porzioni\s+(.+)$/i;
const PORTION_ENTRY = new RegExp(`^([^:]+):\\s*${NUM}\\s*(g|ml)\\b\\s*(?:→\\s*(.*))?$`, "i");
const AVERAGE_LINE = new RegExp(`^(carboidrati|proteine|grassi)\\s+${NUM}\\s*g(?:\\s+${NUM}\\s*g/kg)?$`, "i");
const AVERAGE_KCAL = new RegExp(`^${NUM}\\s*kcal$`, "i");

const slug = text => String(text || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const foodKey = name => slug(name);
const macrosFrom = values => Object.fromEntries(MACROS.map((k, i) => [k, toNumber(values[i])]));
const sumMacros = list => Object.fromEntries(MACROS.map(k => [k, list.reduce((s, m) => s + (m?.[k] || 0), 0)]));
const diffMacros = (a, b) => Object.fromEntries(MACROS.map(k => [k, Math.round(((a[k] || 0) - (b[k] || 0)) * 10) / 10]));
const isUpperHeading = line => {
  const letters = line.replace(/[^A-Za-zÀ-ÿ]/g, "");
  if (letters.length < 4 || line.includes(":")) return false;
  const upper = letters.replace(/[^A-ZÀ-Þ]/g, "").length;
  return upper / letters.length >= 0.7;
};

// Unisce le righe di una nota spezzata; un URL spezzato a fine riga si ricompone senza spazio.
const appendText = (previous, next) => {
  if (!previous) return next;
  const lastToken = previous.split(" ").pop();
  return /^https?:\/\//i.test(lastToken) ? `${previous}${next}` : `${previous} ${next}`;
};

// "1-Nome-Alimentazione-da-19-Ottobre-26.pdf" -> versione 1, inizio 2026-10-19.
export const parseFileName = (fileName = "") => {
  const base = String(fileName).replace(/\.pdf$/i, "").replace(/[_-]+/g, " ");
  const out = { version: null, startDate: null };
  const version = base.match(/^(\d+)\s/);
  if (version) out.version = Number(version[1]);
  const date = base.match(new RegExp(`\\bda(?:l)?\\s+(\\d{1,2})\\s+(${MONTHS.join("|")})\\s+(\\d{2,4})\\b`, "i"));
  if (date) {
    const year = date[3].length === 2 ? 2000 + Number(date[3]) : Number(date[3]);
    const month = MONTHS.indexOf(date[2].toLowerCase()) + 1;
    out.startDate = `${year}-${String(month).padStart(2, "0")}-${String(date[1]).padStart(2, "0")}`;
  }
  return out;
};

const toLines = input => {
  if (Array.isArray(input)) {
    return input.flatMap(entry => (typeof entry === "string" ? entry.split(/\r?\n/) : entry.lines || []));
  }
  if (input && Array.isArray(input.pages)) return input.pages.flatMap(p => p.lines);
  return String(input || "").split(/\r?\n/);
};

const parseComponents = text => text.split(/\s+\+\s+/).map(part => parseFoodText(part));

export const parseFiberPlan = (input, { fileName = "" } = {}) => {
  const lines = toLines(input).map(l => l.replace(/\s+/g, " ").trim())
    .filter(l => l && !NOISE.some(p => p.test(l)));

  const plan = {
    schema: 1,
    parserVersion: PARSER_VERSION,
    source: "fiber_pdf",
    athleteName: "",
    ...parseFileName(fileName),
    weekPattern: [],
    weeklyAverage: null,
    dayTypes: [],
    supplements: [],
    discounts: [],
    portionTables: [],
    notes: [],
    frequencyRules: [],
    warnings: [],
  };
  const warn = (code, message, where = null) => plan.warnings.push({ code, message, where });

  let section = "intro";
  let day = null;
  let meal = null;
  let group = null;
  let option = null;
  let pendingDayTotals = false;
  let schedule = null;
  let moment = null;
  let table = null;
  const intro = [];
  const average = {};

  const startGroup = text => {
    group = { key: `${meal.key}.${meal.groups.length + 1}`, options: [] };
    meal.groups.push(group);
    addOption(text);
  };
  const addOption = text => {
    option = {
      key: `${group.key}.${group.options.length + 1}`,
      isDefault: group.options.length === 0,
      components: parseComponents(text),
      notes: [],
      maxPerWeek: null,
    };
    group.options.push(option);
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    if (/^note$/i.test(line)) { section = "notes"; meal = group = option = null; continue; }

    if (EVERY_DAY.test(line) && section !== "notes" && !plan.dayTypes.length) {
      section = "days";
      day = { key: "A", label: "Tutti i giorni", training: null, everyDay: true, printed: null, meals: [] };
      plan.dayTypes.push(day);
      pendingDayTotals = true;
      meal = group = option = null;
      continue;
    }

    const dayMatch = line.match(DAY_HEADER);
    if (dayMatch && section !== "notes") {
      section = "days";
      const key = dayMatch[1].toUpperCase();
      const label = dayMatch[2].trim();
      day = {
        key,
        label: label.charAt(0).toUpperCase() + label.slice(1).toLowerCase(),
        // "Giorni di riposo dall'allenamento" (Guè 13/12) è riposo: si guarda prima "ripos".
        training: /ripos/i.test(label) ? false : /allenament/i.test(label) ? true : null,
        printed: dayMatch[3] ? macrosFrom(dayMatch.slice(3, 7)) : null,
        meals: [],
      };
      plan.dayTypes.push(day);
      pendingDayTotals = !day.printed;
      meal = group = option = null;
      continue;
    }

    if (section === "intro") { intro.push(line); continue; }
    if (MACRO_LABELS.test(line)) continue;

    if (section === "days") {
      if (pendingDayTotals && FOUR_NUMBERS.test(line)) {
        day.printed = macrosFrom(line.match(FOUR_NUMBERS).slice(1, 5));
        pendingDayTotals = false;
        continue;
      }
      const mealMatch = line.match(MEAL_HEADER);
      if (mealMatch) {
        let key = `${day.key}.${slug(mealMatch[1])}`;
        if (day.meals.some(m => m.key === key)) key = `${key}-${day.meals.length + 1}`;
        meal = { key, name: mealMatch[1].trim(), printed: macrosFrom(mealMatch.slice(2, 6)), groups: [] };
        day.meals.push(meal);
        group = option = null;
        continue;
      }
      // Nome del pasto da solo: i totali sono in fondo alla riga successiva, preceduti da una nota del pasto.
      const split = MEAL_NAME.test(line) && lines[i + 1]?.match(TRAILING_FOUR);
      if (split && !/^(\+|oppure\b)/i.test(lines[i + 1])) {
        let key = `${day.key}.${slug(line)}`;
        if (day.meals.some(m => m.key === key)) key = `${key}-${day.meals.length + 1}`;
        meal = { key, name: line.trim(), printed: macrosFrom(split.slice(2, 6)), groups: [] };
        if (split[1].trim()) meal.notes = [split[1].trim()];
        day.meals.push(meal);
        group = option = null;
        i += 1;
        continue;
      }
      if (!meal) { warn("riga_ignorata", `Riga fuori da un pasto: "${line}"`, day.key); continue; }
      // Nota del pasto che continua sulla riga dopo ("... 20g avocado, 20g olive nere").
      if (!group && meal.notes?.length && /^[a-zà-ÿ]/.test(line)) {
        meal.notes[meal.notes.length - 1] = appendText(meal.notes[meal.notes.length - 1], line);
        continue;
      }

      const optionMatch = line.match(OPTION);
      const groupMatch = line.match(GROUP);
      if (optionMatch) {
        if (!group) startGroup(optionMatch[1]);
        else addOption(optionMatch[1]);
        continue;
      }
      if (groupMatch || !group) { startGroup(groupMatch ? groupMatch[1] : line); continue; }

      // Quantità andata a capo: "Pesce bianco magro (cernia, ...)" + "160g".
      const lastComponent = option.components[option.components.length - 1];
      if (QTY_ONLY.test(line) && lastComponent?.needsReview && !option.notes.length) {
        option.components[option.components.length - 1] = parseFoodText(`${lastComponent.raw} ${line}`);
        continue;
      }
      // Unità andata a capo: "Canestrelli al Riso 3" + "biscotti" (Guè 13/12).
      if (lastComponent?.needsReview && !option.notes.length && /\d$/.test(lastComponent.raw) && /^[a-zà-ÿ]+$/.test(line)) {
        const joined = parseFoodText(`${lastComponent.raw} ${line}`);
        if (!joined.needsReview) { option.components[option.components.length - 1] = joined; continue; }
      }
      // La frequenza può stare in mezzo a una nota ("Peso sgocciolato. Frequenza ...: massimo 2 volte.").
      let text = line;
      const freq = text.match(FREQUENCY);
      if (freq) {
        option.maxPerWeek = Number(freq[1]);
        text = text.replace(FREQUENCY, " ").replace(/\s+/g, " ").trim();
        if (!text) continue;
      }
      const last = option.notes.length - 1;
      const prev = last >= 0 ? option.notes[last] : "";
      // Una nota che continua sulla riga successiva inizia in minuscolo o segue un URL spezzato
      // (anche se l'URL finisce con "?"); "/ https://..." è un secondo indirizzo sulla stessa nota.
      const urlGoesOn = URL_AT_END.test(prev) && !/^[A-ZÀ-Þ][a-zà-ÿ]+\s/.test(text);
      if (last >= 0 && /^\/\s/.test(text) && URL_AT_END.test(prev)) {
        option.notes[last] = `${prev} ${text}`;
      } else if (last >= 0 && (urlGoesOn || (/^[a-zà-ÿ]/.test(text) && !/[.!?]$/.test(prev)))) {
        option.notes[last] = appendText(prev, text);
      } else {
        option.notes.push(text);
      }
      continue;
    }

    if (section === "notes") {
      const portionTitle = line.match(PORTION_TITLE);
      if (portionTitle && isUpperHeading(line)) {
        const title = portionTitle[1].trim().toLowerCase();
        table = { key: slug(title), title: `Porzioni ${title}`, rule: "", mixRule: null, entries: [] };
        plan.portionTables.push(table);
        continue;
      }
      if (table) {
        const entry = line.match(PORTION_ENTRY);
        if (entry) {
          table.entries.push({
            name: entry[1].trim(),
            qty: toNumber(entry[2]),
            unit: entry[3].toLowerCase(),
            household: parseHousehold(entry[4] || ""),
          });
        } else if (!table.entries.length) {
          table.rule = appendText(table.rule, line);
        } else {
          warn("porzione_non_letta", `Riga della tabella porzioni non riconosciuta: "${line}"`, table.key);
        }
        continue;
      }
      if (/^tutti\s+i\s+giorni$/i.test(line)) { schedule = "daily"; moment = null; continue; }
      if (/^giorni\s+altern[ie]\b/i.test(line)) {
        // "GIORNI ALTERNI o 4 GIORNI FISSI (lunedì, mercoledì, venerdì, domenica)" (Pino 13/12): restano a giorni
        // alterni, la scelta dei giorni fissi va nelle note perché non si perda.
        schedule = "alternate"; moment = null;
        const extra = line.replace(/^giorni\s+altern[ie]\s*/i, "").trim();
        if (extra) plan.notes.push(`Integratori a giorni alterni ${extra.toLowerCase()}.`.replace(/\.\.$/, "."));
        continue;
      }
      if (isUpperHeading(line)) { moment = line.charAt(0) + line.slice(1).toLowerCase(); continue; }
      // Riga che continua l'integratore di sopra ("... oppure EKFP - Creatina –" / "Nutraff - 3g disciolti ...").
      const lastSupp = plan.supplements[plan.supplements.length - 1];
      if (lastSupp?.continues && !/^[^:]{2,40}:\s/.test(line)) {
        plan.supplements[plan.supplements.length - 1] = parseSupplement(lastSupp.name, `${lastSupp.rest} ${line}`, lastSupp.schedule, lastSupp.moment);
        continue;
      }
      const supplement = line.match(/^([^:]{2,40}):\s*(.+)$/);
      if (supplement && schedule) {
        plan.supplements.push(parseSupplement(supplement[1], supplement[2], schedule, moment));
        continue;
      }
      const discount = parseDiscount(line);
      if (discount) plan.discounts.push(discount);
      // Una nota che va a capo ("... 1 pranzo," + "1 spuntino. ...") resta una nota sola.
      const prevNote = plan.notes[plan.notes.length - 1];
      // Anche senza virgola, se la riga sopra non chiude la frase e questa comincia in minuscolo ("... tenere" +
      // "formula pre-workout ...", Pino 13/12).
      const wraps = prevNote && (/[,;]$/.test(prevNote) || (!/[.!?:)\]]$/.test(prevNote) && /^[a-zà-ù]/.test(line)));
      if (wraps && !discount) plan.notes[plan.notes.length - 1] = `${prevNote} ${line}`;
      else plan.notes.push(line);
    }
  }

  // Link dei prodotti (i nomi degli integratori nel PDF sono cliccabili).
  const links = Array.isArray(input?.pages) ? input.pages.flatMap(p => p.links || []) : [];
  for (const s of plan.supplements) {
    delete s.continues; delete s.rest;
    s.url = linkFor(links, s);
    for (const a of s.alternatives || []) a.url = linkFor(links, a);
  }

  parseIntro(intro, plan, average);
  finalize(plan, warn);
  return plan;
};

// "Creatina X3 – Nutraff - 3 capsule, ciascuna con almeno 150mL di acqua"
// Prodotto – Marca - dose. Con "oppure" segue un prodotto alternativo con la sua dose (Toty 10/12:
// "Creatina X3 – Nutraff - 3 capsule ... oppure EKFP - Creatina – Nutraff - 3g disciolti ...").
const parseProduct = text => {
  // Solo la dose, senza prodotto né marca: "Omega 3: 3 capsule" (Guè 13/12).
  const onlyDose = text.trim().match(/^(\d+(?:[.,]\d+)?\s*[A-Za-zà-ÿ]+)(?:\s*,\s*(.+))?$/);
  if (onlyDose && parseQuantity(onlyDose[1])) {
    return { product: null, brand: null, dose: parseQuantity(onlyDose[1]), instructions: onlyDose[2]?.trim() || null };
  }
  const [productPart, ...afterDash] = text.split(/\s+–\s+/);
  let product = productPart.trim();
  let brand = null;
  let doseText = "";
  if (afterDash.length) {
    const [b, ...doseParts] = afterDash.join(" – ").split(/\s+-\s+/);
    brand = b.trim() || null;
    doseText = doseParts.join(" - ").trim();
  } else {
    const [p, ...doseParts] = productPart.split(/\s+-\s+/);
    product = p.trim();
    doseText = doseParts.join(" - ").trim();
  }
  const [doseHead, ...rest] = doseText.split(/,\s*/);
  let dose = doseHead ? parseQuantity(doseHead) : null;
  let instructions = rest.join(", ");
  if (!dose && doseHead) {
    // "3 capsule in almeno 300mL di acqua": la quantità in testa, il resto è il modo di prenderlo.
    const lead = doseHead.match(/^(\d+(?:[.,]\d+)?\s*[A-Za-z]+)\s+(.+)$/);
    dose = lead ? parseQuantity(lead[1]) : null;
    instructions = dose ? [lead[2], instructions].filter(Boolean).join(", ") : doseText; // "mezza capsula" resta scritto
  }
  return { product: product || null, brand, dose, instructions: instructions || null };
};

const parseSupplement = (name, rest, schedule, moment) => {
  const text = rest.trim();
  const [main, ...others] = text.split(/\s+oppure\s+/i);
  const out = {
    name: name.trim(),
    ...parseProduct(main),
    schedule,
    moment,
    raw: `${name.trim()}: ${text}`,
  };
  const alternatives = others.map(parseProduct).filter(a => a.product);
  if (alternatives.length) out.alternatives = alternatives;
  // Finisce con un trattino, o lascia aperta una parentesi quadra ("[solo in periodi" + "lavorativamente stressanti]").
  const openBracket = (text.match(/\[/g) || []).length > (text.match(/\]/g) || []).length;
  if (/[–-]$/.test(text) || openBracket) Object.assign(out, { continues: true, rest: text });
  return out;
};

const parseIntro = (intro, plan, average) => {
  const titleIndex = intro.findIndex(l => /^piano\s+nutrizionale\s+di$/i.test(l));
  if (titleIndex >= 0 && intro[titleIndex + 1]) plan.athleteName = intro[titleIndex + 1];
  else {
    const inline = intro.map(l => l.match(/^piano\s+nutrizionale\s+di\s+(.+)$/i)).find(Boolean);
    if (inline) plan.athleteName = inline[1];
  }

  // Solo righe fatte di lettere singole ("A A B A B A B"), così la "E" di un titolo non conta.
  const letters = intro.filter(l => /^[A-Z](?:\s+[A-Z])*$/.test(l)).flatMap(l => l.split(" "));
  const days = intro.flatMap(l => l.split(" ")).filter(t => WEEKDAYS.includes(t.toLowerCase()));
  if (letters.length === 7 && days.length === 7) {
    plan.weekPattern = days.map((d, i) => ({ weekday: WEEKDAYS.indexOf(d.toLowerCase()) + 1, dayType: letters[i] }))
      .sort((a, b) => a.weekday - b.weekday).map(d => d.dayType);
  }

  for (const line of intro) {
    const m = line.match(AVERAGE_LINE);
    if (m) {
      const key = { carboidrati: "carbs", proteine: "protein", grassi: "fat" }[m[1].toLowerCase()];
      average[key] = toNumber(m[2]);
      if (m[3]) (average.perKg ||= {})[key] = toNumber(m[3]);
    }
    const k = line.match(AVERAGE_KCAL);
    if (k) average.kcal = toNumber(k[1]);
  }
  if (Object.keys(average).length) plan.weeklyAverage = { printed: average };
};

// "Pane 80g + Marmellata 40g" da solo in un gruppo sono due alimenti da abbinare, non un'unica cosa
// (Nave 10/12): diventano due gruppi, ciascuno con le sue sostituzioni. Il primo tiene la chiave del gruppo,
// così le scelte già salvate nel diario restano valide. Un'opzione composta fra più alternative
// ("Tonno rosso 130g + Olive verdi 30g" oppure salmone...) resta insieme: le olive dipendono dal pesce.
// Si applica anche ai piani già salvati (vedi nutritionApi): è idempotente.
// La nota con un link va all'alimento di cui parla il link ("…/wp-hydro-hydrolyzed-whey-protein" → la Whey,
// non il latte che le sta accanto); le altre note restano sull'ultimo alimento come prima.
const words = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter(w => w.length > 3);
const noteOwner = (note, components, fallback) => {
  const url = String(note || "").match(/https?:\/\/\S+/)?.[0];
  if (!url) return fallback;
  let path;
  try { path = words(new URL(url).pathname).join(" "); } catch { return fallback; }
  let best = fallback;
  let score = 0;
  components.forEach((c, i) => {
    const hits = words(c.name).filter(w => path.includes(w)).length;
    if (hits > score) { score = hits; best = i; }
  });
  return best;
};

export const splitPairedGroups = content => {
  if (!content?.dayTypes) return content;
  let changed = false;
  const dayTypes = content.dayTypes.map(day => ({
    ...day,
    meals: (day.meals || []).map(meal => {
      const groups = (meal.groups || []).flatMap(g => {
        const [option] = g.options || [];
        if ((g.options || []).length !== 1 || (option.components || []).length < 2) return [g];
        changed = true;
        const last = option.components.length - 1;
        return option.components.map((c, i) => {
          const key = i === 0 ? g.key : `${g.key}+${i + 1}`;
          return {
            ...g, key, pairedWith: g.key,
            options: [{ ...option, key: i === 0 ? option.key : `${key}.1`, isDefault: true, components: [c],
              notes: (option.notes || []).filter(n => noteOwner(n, option.components, last) === i), maxPerWeek: i === 0 ? option.maxPerWeek : null }],
          };
        });
      });
      return groups.length === meal.groups?.length && !changed ? meal : { ...meal, groups };
    }),
  }));
  return changed ? { ...content, dayTypes } : content;
};

const finalize = (plan, warn) => {
  plan.dayTypes = splitPairedGroups(plan).dayTypes;
  const tableKeys = new Set(plan.portionTables.map(t => t.key));
  const rules = new Map();

  for (const day of plan.dayTypes) {
    if (!day.printed) warn("totali_giorno_mancanti", `Totali stampati del giorno ${day.key} non trovati.`, day.key);
    day.mealsSum = sumMacros(day.meals.map(m => m.printed));
    if (day.printed) {
      day.delta = diffMacros(day.printed, day.mealsSum);
      // Fiber arrotonda ogni pasto: la somma dei pasti può scostarsi di qualche unità dal totale stampato.
      const tolerance = Math.max(10, day.printed.kcal * 0.01);
      day.totalsCheck = Math.abs(day.delta.kcal) <= tolerance ? "arrotondamento" : "da_verificare";
      if (day.totalsCheck === "da_verificare") {
        warn("totali_diversi", `Giorno ${day.key}: totale stampato ${day.printed.kcal} kcal, somma dei pasti ${day.mealsSum.kcal} kcal.`, day.key);
      }
    }
    for (const meal of day.meals) {
      if (!meal.groups.length) warn("pasto_vuoto", `Il pasto "${meal.name}" non ha alimenti.`, meal.key);
      for (const group of meal.groups) {
        for (const option of group.options) {
          for (const c of option.components) {
            if (c.unit === "porzione") {
              const ref = slug(c.name.replace(/\s+fresc[ao]$/i, ""));
              c.portionRef = tableKeys.has(ref) ? ref : null;
              if (!c.portionRef) warn("porzione_senza_tabella", `"${c.raw}": nel PDF non c'è una tabella porzioni per questo alimento.`, option.key);
            }
            if (c.needsReview) warn("quantita_non_letta", `Quantità non riconosciuta in "${c.raw}".`, option.key);
          }
          if (option.maxPerWeek) {
            const name = option.components[0].name;
            const key = foodKey(name);
            const rule = rules.get(key) || { food: name, maxPerWeek: option.maxPerWeek, appliesTo: [] };
            if (rule.maxPerWeek !== option.maxPerWeek) {
              warn("frequenza_diversa", `"${name}" ha limiti settimanali diversi nei pasti: tengo il più basso.`, option.key);
              rule.maxPerWeek = Math.min(rule.maxPerWeek, option.maxPerWeek);
            }
            rule.appliesTo.push(option.key);
            rules.set(key, rule);
          }
        }
      }
    }
  }
  plan.frequencyRules = [...rules.values()];

  for (const table of plan.portionTables) {
    if (/suddivid|met[àa]\s+dose|un\s+terzo/i.test(table.rule)) table.mixRule = "dividi_per_numero_di_frutti";
  }

  // Piano uguale tutti i giorni: la settimana è fatta solo di quel giorno.
  if (plan.weekPattern.length !== 7 && plan.dayTypes.length === 1 && plan.dayTypes[0].everyDay) {
    plan.weekPattern = Array(7).fill(plan.dayTypes[0].key);
  }
  // Pasti che si scambiano ("Pranzo / Cena" e "Cena / Pranzo"): ciascuno sa qual è l'altro.
  for (const day of plan.dayTypes) {
    for (const meal of day.meals) {
      const parts = meal.name.split(/\s*\/\s*/);
      if (parts.length !== 2) continue;
      const other = day.meals.find(m => m !== meal && m.name.split(/\s*\/\s*/).join("/").toLowerCase() === [parts[1], parts[0]].join("/").toLowerCase());
      if (other) meal.swapWith = other.key;
    }
  }
  if (plan.weekPattern.length !== 7) warn("settimana_mancante", "Distribuzione settimanale dei giorni non trovata.");
  else {
    const missing = [...new Set(plan.weekPattern)].filter(k => !plan.dayTypes.some(d => d.key === k));
    if (missing.length) warn("giorno_mancante", `La settimana usa giorni senza sezione: ${missing.join(", ")}.`);
  }

  // La media stampata in prima pagina è la media pesata dei giorni della settimana.
  if (plan.weeklyAverage && plan.weekPattern.length === 7 && plan.dayTypes.every(d => d.printed)) {
    const byKey = Object.fromEntries(plan.dayTypes.map(d => [d.key, d.printed]));
    const computed = Object.fromEntries(MACROS.map(k => [k,
      Math.round((plan.weekPattern.reduce((s, d) => s + (byKey[d]?.[k] || 0), 0) / 7) * 10) / 10]));
    plan.weeklyAverage.computed = computed;
    plan.weeklyAverage.meaning = "media pesata dei giorni della settimana";
    const printedKcal = plan.weeklyAverage.printed.kcal;
    if (printedKcal && Math.abs(printedKcal - computed.kcal) > 2) {
      warn("media_diversa", `Media settimanale stampata ${printedKcal} kcal, calcolata ${computed.kcal} kcal.`);
    }
  }
  if (!plan.dayTypes.length) warn("nessun_giorno", "Nel testo non c'è nessuna sezione giorno: è un PDF di Fiber?");
};

// Elenco piatto delle opzioni di un pasto, comodo per la UI e per i test.
export const describeGroup = group => group.options.map(o => o.components
  .map(c => `${c.name} ${c.qty ?? ""}${c.unit === "g" || c.unit === "ml" ? c.unit : c.unit ? ` ${c.unit}` : ""}`.trim())
  .join(" + "));
