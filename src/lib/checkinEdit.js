// Modifiche alle domande del report di un atleta (Nave 24/12: «creare o modificare i campi presenti su un atleta,
// ovviamente mantenendo storico dati»). Funzioni pure: ricevono la configurazione e restituiscono quella nuova.
// Regola: un campo già salvato non sparisce mai. Tolto, si archivia; se cambia il tipo di dato, il vecchio si archivia
// con le sue risposte e ne nasce uno nuovo, così un «sì» di ieri non viene letto come un numero.
import { CUSTOM_KINDS, DAY_KINDS, FIELD_BY_KEY, MOMENT_LABELS, WEEKDAYS, cleanCustom, customKey, normalizeConfig } from "./checkinFields.js";

const MOMENTS = ["morning", "evening", "weekly"];
export const keysOf = (config, m) => (m === "weekly" ? (config.weekly || []).map(w => w.key) : config[m] || []);

export const addTo = (config, m, key) => (keysOf(config, m).includes(key) ? config : m === "weekly"
  ? { ...config, weekly: [...config.weekly, { key, required: false, locked: false }] }
  : { ...config, [m]: [...config[m], key] });

export const removeFrom = (config, m, key) => (m === "weekly"
  ? { ...config, weekly: config.weekly.filter(w => w.key !== key) }
  : { ...config, [m]: config[m].filter(k => k !== key), requiredDaily: { ...config.requiredDaily, [m]: (config.requiredDaily?.[m] || []).filter(k => k !== key) } });

export const isRequired = (config, m, key) => (m === "weekly" ? Boolean(config.weekly.find(w => w.key === key)?.required) : Boolean(config.requiredDaily?.[m]?.includes(key)));
export const setRequired = (config, m, key, on) => (m === "weekly"
  ? { ...config, weekly: config.weekly.map(w => (w.key === key ? { ...w, required: on } : w)) }
  : { ...config, requiredDaily: { ...config.requiredDaily, [m]: [...(config.requiredDaily?.[m] || []).filter(k => k !== key), ...(on ? [key] : [])] } });

export const moveIn = (config, m, key, d) => {
  const list = [...config[m]];
  const i = list.findIndex(x => (m === "weekly" ? x.key : x) === key), j = i + d;
  if (i < 0 || j < 0 || j >= list.length) return config;
  [list[i], list[j]] = [list[j], list[i]];
  return { ...config, [m]: list };
};

// Cosa rende le risposte vecchie non confrontabili con le nuove: tipo, unità e ampiezza della scala.
export const changesData = (a, b) => a.kind !== b.kind || (a.kind === "number" && (a.unit || "").trim() !== (b.unit || "").trim())
  || (a.kind === "scale" && (a.max === 5) !== (b.max === 5));

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export function archiveQuestion(config, key, { saved = true, day = today() } = {}) {
  let next = config;
  for (const m of MOMENTS) next = removeFrom(next, m, key);
  // Mai salvato: nessuno può aver risposto, si toglie e basta.
  return normalizeConfig({ ...next, custom: saved
    ? next.custom.map(c => (c.key === key ? { ...c, archived: c.archived || day } : c))
    : next.custom.filter(c => c.key !== key) });
}

export function restoreQuestion(config, key) {
  const q = config.custom.find(c => c.key === key);
  if (!q) return config;
  const { archived, ...rest } = q; // eslint-disable-line no-unused-vars
  const moments = rest.moments?.length ? rest.moments : ["evening", "weekly"];
  let next = { ...config, custom: config.custom.map(c => (c.key === key ? { ...rest, moments } : c)) };
  for (const m of moments) next = addTo(next, m, key);
  return normalizeConfig(next);
}

// Mette o toglie una voce da un momento. Per le domande del coach si aggiorna anche dove si chiedono; tolta dall'ultimo
// momento, la domanda si archivia (le risposte restano).
export function placeIn(config, m, key, on, opts = {}) {
  const own = config.custom.find(c => c.key === key);
  if (!own) return normalizeConfig(on ? addTo(config, m, key) : removeFrom(config, m, key));
  const moments = MOMENTS.filter(x => (x === m ? on : keysOf(config, x).includes(key)));
  if (!moments.length) return archiveQuestion(config, key, opts);
  const { archived, ...row } = { ...own, moments }; // eslint-disable-line no-unused-vars
  const next = { ...config, custom: config.custom.map(c => (c.key === key ? row : c)) };
  return normalizeConfig(on ? addTo(next, m, key) : removeFrom(next, m, key));
}
// Domanda già scritta altrove (altro atleta o modello): stessa chiave, così resta la stessa voce ovunque.
export const addFromLibrary = (config, question, m) => normalizeConfig(addTo({ ...config, custom: [...config.custom.filter(c => c.key !== question.key), { ...question, moments: [m] }] }, m, question.key));

// Voci che arrivano da sole: la nota della giornata a fine giornata; nel settimanale evacuazioni e note dei giorni.
export const isAutomatic = (config, m, key) => (key === "day_notes" && m !== "morning")
  || (m === "weekly" && (key === "bristol" || FIELD_BY_KEY[key]?.type === "text") && [...config.morning, ...config.evening].includes(key));

// Crea o aggiorna una domanda del coach. savedKeys: chiavi già salvate nel database (possono avere risposte).
export function saveQuestion(config, draft, { savedKeys = [], day = today(), makeKey = customKey } = {}) {
  const before = draft.key ? config.custom.find(c => c.key === draft.key) : null;
  const fork = Boolean(before && savedKeys.includes(draft.key) && changesData(before, draft));
  const key = fork || !draft.key ? makeKey() : draft.key;
  const { archived, ...row } = { ...draft, key, label: String(draft.label || "").trim() }; // eslint-disable-line no-unused-vars
  // Il campo nuovo prende il posto del vecchio, nello stesso punto e con la stessa obbligatorietà.
  let next = fork
    ? { ...config,
      morning: config.morning.map(k => (k === draft.key ? key : k)),
      evening: config.evening.map(k => (k === draft.key ? key : k)),
      weekly: config.weekly.map(w => (w.key === draft.key ? { ...w, key } : w)),
      requiredDaily: Object.fromEntries(["morning", "evening"].map(m => [m, (config.requiredDaily?.[m] || []).map(k => (k === draft.key ? key : k))])),
      custom: [...config.custom.map(c => (c.key === draft.key ? { ...c, archived: day } : c)), row] }
    : { ...config, custom: before ? config.custom.map(c => (c.key === key ? row : c)) : [...config.custom, row] };
  for (const m of MOMENTS) next = row.moments.includes(m) ? addTo(next, m, key) : removeFrom(next, m, key);
  return { config: normalizeConfig(next), key, forked: fork };
}

export const saveOverride = (config, key, patch) => normalizeConfig({ ...config, fields: { ...config.fields, [key]: patch } });
export const resetOverride = (config, key) => { const { [key]: gone, ...fields } = config.fields || {}; return normalizeConfig({ ...config, fields }); }; // eslint-disable-line no-unused-vars

// Modello o versione passata sopra la configurazione di un atleta: i campi già salvati che nel modello non ci sono si
// archiviano. Il giorno del resoconto resta quello dell'atleta: spostarlo cambierebbe i confini delle settimane già inviate.
export function applyConfig(current, incoming, { savedKeys = [], keepWeekday = true, day = today() } = {}) {
  const wanted = cleanCustom(incoming?.custom);
  const mine = current.custom || [];
  const renamed = {};
  const custom = wanted.map(c => {
    const own = mine.find(x => x.key === c.key);
    if (!own || !savedKeys.includes(c.key) || !changesData(own, c)) return c;
    renamed[c.key] = customKey();
    return { ...c, key: renamed[c.key] };
  });
  const kept = mine.filter(c => savedKeys.includes(c.key) && !custom.some(x => x.key === c.key)).map(c => ({ ...c, archived: c.archived || day }));
  const k = key => renamed[key] || key;
  return normalizeConfig({ ...incoming,
    custom: [...custom, ...kept],
    morning: (incoming.morning || []).map(k), evening: (incoming.evening || []).map(k),
    weekly: (incoming.weekly || []).map(w => ({ ...w, key: k(w.key) })),
    requiredDaily: { morning: (incoming.requiredDaily?.morning || []).map(k), evening: (incoming.requiredDaily?.evening || []).map(k) },
    weekday: keepWeekday ? current.weekday : incoming.weekday });
}

// Domande scritte per altri atleti (o nei modelli) che qui non ci sono ancora; le uguali compaiono una volta sola.
export function questionLibrary(configs, current) {
  const seen = new Set((current.custom || []).map(c => c.key));
  const same = new Set((current.custom || []).filter(c => !c.archived).map(c => `${c.label.toLowerCase()}|${c.kind}`));
  const out = [];
  for (const c of configs.flatMap(x => cleanCustom(x?.custom))) {
    const id = `${c.label.toLowerCase()}|${c.kind}`;
    if (c.archived || seen.has(c.key) || same.has(id)) continue;
    seen.add(c.key); same.add(id); out.push(c);
  }
  return out.sort((a, b) => a.label.localeCompare(b.label, "it"));
}

// Differenze tra due configurazioni salvate, in parole. Le etichette si leggono dalle configurazioni stesse.
export function diffConfigs(before, after) {
  const label = key => {
    for (const c of [after, before]) {
      const own = (c?.custom || []).find(x => x.key === key)?.label || c?.fields?.[key]?.label;
      if (own) return `«${own}»`;
    }
    return `«${FIELD_BY_KEY[key]?.label || key}»`;
  };
  const out = [];
  for (const m of MOMENTS) {
    const a = keysOf(before || {}, m), b = keysOf(after || {}, m);
    const where = MOMENT_LABELS[m].toLowerCase();
    const added = b.filter(k => !a.includes(k)), gone = a.filter(k => !b.includes(k));
    if (added.length) out.push(`${MOMENT_LABELS[m]}: ${added.length === 1 ? "aggiunta" : "aggiunte"} ${added.map(label).join(", ")}`);
    if (gone.length) out.push(`${MOMENT_LABELS[m]}: ${gone.length === 1 ? "tolta" : "tolte"} ${gone.map(label).join(", ")}`);
    const kept = b.filter(k => a.includes(k));
    if (kept.join() !== a.filter(k => b.includes(k)).join()) out.push(`Ordine cambiato (${where})`);
    for (const k of kept) {
      const ra = isRequired({ weekly: [], ...before }, m, k), rb = isRequired({ weekly: [], ...after }, m, k);
      if (ra !== rb) out.push(`${label(k)} ${rb ? "ora obbligatoria" : "non più obbligatoria"} (${where})`);
    }
  }
  const kindText = c => `${CUSTOM_KINDS[c.kind]?.label.toLowerCase() || c.kind}${c.unit ? ` in ${c.unit}` : ""}`;
  for (const c of after?.custom || []) {
    const old = (before?.custom || []).find(x => x.key === c.key);
    if (!old) continue;
    if (!old.archived && c.archived) out.push(`Archiviata ${label(c.key)} (${kindText(c)})`);
    if (old.label !== c.label) out.push(`«${old.label}» ora si chiama «${c.label}»`);
    const rest = ({ label: _l, archived: _a, moments: _m, ...x }) => JSON.stringify(Object.entries(x).filter(([, v]) => v !== undefined).sort());
    if (rest(old) !== rest(c)) out.push(`Cambiate le opzioni di ${label(c.key)}`);
  }
  const fa = before?.fields || {}, fb = after?.fields || {};
  for (const k of new Set([...Object.keys(fa), ...Object.keys(fb)])) {
    if (JSON.stringify(fa[k] || {}) === JSON.stringify(fb[k] || {})) continue;
    const base = fa[k]?.label || FIELD_BY_KEY[k]?.label || k;
    out.push(fb[k]?.label && fb[k].label !== fa[k]?.label ? `Nome cambiato in «${fb[k].label}»` : `Cambiati testi o giorni di «${base}»`);
  }
  if (before && (before.weekday ?? 0) !== (after?.weekday ?? 0)) out.push(`Resoconto spostato a ${WEEKDAYS[after?.weekday ?? 0].toLowerCase()}`);
  return out;
}

export const daysText = days => (days && days !== "all" ? DAY_KINDS[days].toLowerCase() : "");
