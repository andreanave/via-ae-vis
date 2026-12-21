// Metodiche di allenamento (10/12): le spiegazioni vengono dal documento di Nave "Istruzioni diario allenamento".
// Servono all'atleta che non conosce un approccio: nella seduta e nella scheda si tocca il nome (Carico fisso,
// Serie target @ 12 RM, Jump set, RIR...) e si apre la spiegazione con l'esempio.
// Qui c'è solo il testo e il riconoscimento del nome nel campo libero dell'approccio: la logica di progressione
// dei carichi sta altrove (suggestedSet, thread "Aggiungere progressione carichi").

import { practice } from "./practice.js";

// Approcci (10/12): solo quelli del documento di Nave "Istruzioni diario allenamento", che l'atleta può toccare
// per leggerne la spiegazione. Nave 10/12: tolti quelli che nel documento non ci sono.
// Combinazioni come "Carico fisso + drop meccanico" si scrivono in "Altro" e vengono riconosciute lo stesso.
export const APPROACHES = ["Carico fisso", "Back-off carico", "Back-off intensità", "Add-on carico", "Serie target", "Ripetizioni target",
  "Weight-drop", "Drop meccanico", "Superserie", "Jump set", "Parziali", "Isometrica"];

export const METHOD_GROUPS = [
  { id: "coach", title: "Metodiche del coach", intro: "Quelle scritte dal tuo coach per le sue schede." },
  { id: "primari", title: "Approcci primari", intro: "Come si gestiscono carico e ripetizioni nelle serie allenanti, e quando aumentare il peso." },
  { id: "secondari", title: "Approcci secondari", intro: "Tecniche che si aggiungono a un approccio primario. Per la progressione del carico vale sempre quella dell'approccio primario." },
  { id: "parametri", title: "Come leggere la scheda", intro: "Serie, ripetizioni, intensità, recupero e tempo sotto tensione." },
];

export const METHODS = [
  // Approcci primari
  {
    id: "carico-fisso", group: "primari", name: "Carico fisso",
    aliases: ["carico fisso"],
    text: "Usa un carico che ti permetta di restare dentro l'intervallo di ripetizioni in tutte le serie allenanti.\nQuando fai il massimo delle ripetizioni dell'intervallo in tutte le serie, aumenta il carico quanto basta per fare almeno il minimo dell'intervallo.",
    example: { label: "Carico fisso: 3 × 8-13", text: "Con 10 kg faccio 13 ripetizioni nella prima e nella seconda serie, ma non nella terza. La seduta dopo faccio 13 ripetizioni in tutte e tre con 10 kg. La seduta successiva passo a 15 kg, così da fare almeno 8 ripetizioni. Quando arrivo a 13 ripetizioni in ogni serie con 15 kg, aumento di nuovo." },
  },
  {
    id: "back-off-carico", group: "primari", name: "Back-off carico",
    aliases: ["back-off carico", "back off carico", "backoff carico", "top set + back off", "top set + back-off", "back-off", "back off", "backoff"],
    text: "Nella prima serie allenante usa un carico che ti tenga dentro l'intervallo indicato. Nella seconda usa un carico più basso, che ti tenga in un intervallo di ripetizioni più alto.\nQuando in una serie fai il massimo dell'intervallo, aumenta il carico su quella serie quanto basta per fare almeno il minimo, qualunque cosa succeda nelle altre.",
    example: { label: "Back-off: 1 × 5-7 + 1 × 8-13", text: "Con 10 kg faccio 7 ripetizioni nella prima serie e con 5 kg ne faccio 11 nella seconda. La seduta dopo metto 15 kg nella prima serie per farne almeno 5, mentre nella seconda resto a 5 kg." },
  },
  {
    id: "back-off-intensita", group: "primari", name: "Back-off intensità",
    aliases: ["back-off intensità", "back off intensità", "back-off intensita", "back off intensita", "backoff intensità"],
    text: "Nella prima serie allenante usa un carico che ti tenga dentro l'intervallo indicato. Nella seconda usa un carico più basso, per fare l'esercizio con un'intensità percepita minore (vedi RIR).\nPunta ad aumentare il carico solo nella prima serie.",
    example: { label: "Back-off: 1 × 5-7 + 1 × 8-13", text: "Con 10 kg faccio 7 ripetizioni nella prima serie e con 5 kg ne faccio 11 nella seconda. La seduta dopo metto 15 kg nella prima serie per farne almeno 5, mentre nella seconda resto a 5 kg." },
  },
  {
    id: "add-on-carico", group: "primari", name: "Add-on carico",
    aliases: ["add-on carico", "add on carico", "addon carico", "add-on", "add on"],
    text: "Nella prima serie allenante usa un carico che ti tenga dentro l'intervallo indicato. Nella seconda usa un carico più alto, che ti tenga in un intervallo di ripetizioni più basso.\nQuando in una serie fai il massimo dell'intervallo, aumenta il carico su quella serie quanto basta per fare almeno il minimo, qualunque cosa succeda nelle altre.",
    example: { label: "Add-on carico: 1 × 12-20 + 1 × 8-11", text: "Con 10 kg faccio 20 ripetizioni nella prima serie e con 20 kg ne faccio 9 nella seconda. La seduta dopo metto 15 kg nella prima serie per farne almeno 12, mentre nella seconda resto a 20 kg." },
  },
  {
    id: "serie-target", group: "primari", name: "Serie target (RM)",
    aliases: ["serie target", "target set", "target-set", "targetset"],
    text: "Scegli un carico con cui pensi di fare il numero di ripetizioni scritto prima di RM (ripetizioni massime) e arriva a cedimento già nella prima serie, anche se ne fai di più o di meno.\nRecupera come indicato e, con lo stesso carico, fai un'altra serie a cedimento. Continua così fino a fare tutte le serie scritte prima della @.\nAumenta il carico quando nella prima serie fai 5 ripetizioni in più delle RM indicate.",
    example: { label: "Serie target: 3 @ 15 RM", text: "Penso di fare al massimo 15 ripetizioni con 15 kg: nella prima serie ne faccio 16, recupero e sempre con 15 kg ne faccio 9, recupero ancora e ne faccio 5. Quando arriverò a 20 (15 + 5) nella prima serie aumenterò il peso, qualunque cosa faccia nelle due serie dopo." },
  },
  {
    id: "ripetizioni-target", group: "primari", name: "Ripetizioni target",
    aliases: ["ripetizioni target", "target rep", "target reps", "rep target"],
    text: "Si usa di solito negli esercizi a corpo libero. Devi arrivare al numero di ripetizioni indicato con meno serie possibili, andando a cedimento in ognuna, con recuperi abbastanza brevi.\nNel diario, invece delle ripetizioni, segna quante serie ti sono servite per arrivare al totale.",
    example: { label: "Target rep: 100 @ BW / 30s", text: "BW vuol dire body-weight, peso corporeo: fai 100 ripetizioni nel minor numero di serie possibile, recuperando 30 secondi tra una serie e l'altra." },
  },
  // Approcci secondari
  {
    id: "weight-drop", group: "secondari", name: "Weight-drop",
    aliases: ["weight-drop", "weight drop", "drop set", "dropset", "drop-set"],
    pattern: /\bWD\s*\d+\s*%/i,
    text: "Finita la serie allenante, senza recuperare, continua lo stesso esercizio abbassando il peso della percentuale scritta dopo WD.",
    example: { label: "Carico fisso + Weight-drop: 2 × 7-10 + WD20%", text: "Con 10 kg arrivo a cedimento, poi abbasso il peso del 20%, a 8 kg, e continuo l'esercizio fino a cedimento." },
  },
  {
    id: "drop-meccanico", group: "secondari", name: "Drop meccanico",
    aliases: ["drop meccanico", "mechanical drop"],
    text: "Finita la serie allenante, senza recuperare, fai il secondo esercizio con lo stesso carico.",
  },
  {
    id: "superserie", group: "secondari", name: "Superserie",
    aliases: ["superserie", "super serie", "superset", "super set"],
    text: "Fai la prima serie del primo esercizio con un carico che ti tenga dentro l'intervallo indicato. Finita la serie, senza recuperare, fai la prima serie del secondo esercizio, sempre dentro il suo intervallo.\nOra recupera come indicato, poi riprendi con la seconda serie del primo esercizio, e così via.",
  },
  {
    id: "jump-set", group: "secondari", name: "Jump set",
    aliases: ["jump set", "jump-set", "jumpset"],
    text: "Fai la prima serie del primo esercizio con un carico che ti tenga dentro l'intervallo indicato. Recupera come indicato, poi fai la prima serie del secondo esercizio, sempre dentro il suo intervallo.\nRecupera come indicato nel secondo esercizio, poi riprendi con la seconda serie del primo, e così via.",
  },
  {
    id: "parziali", group: "secondari", name: "Parziali",
    aliases: ["parziali", "ripetizioni parziali"],
    pattern: /\b\d+\s*-?\s*P\s*@\s*\d+\s*%/i,
    text: "Quando arrivi al cedimento tecnico, cioè non riesci più a fare una ripetizione completa, continua con ripetizioni a movimento incompleto. Lo fai nella serie scritta prima della lettera P, e ti fermi quando hai perso la percentuale di movimento indicata rispetto a quello completo.",
    example: { label: "Carico fisso + Parziali: 3 × 7-10 + 2-P@50% + 3-P@100%", text: "La prima serie è a movimento completo, rispettando l'eventuale RIR. Nella seconda, arrivato al cedimento tecnico, fai parziali finché riesci a fare solo metà (50%) del movimento. Nella terza, arrivato al cedimento tecnico, fai parziali finché non riesci a muovere più nemmeno un tratto (100%)." },
  },
  {
    id: "isometrica", group: "secondari", name: "Isometrica",
    aliases: ["isometrica", "isometria", "iso"],
    pattern: /\bISO\s*-?\s*[LSM]\b/i,
    text: "Nella contrazione isometrica il muscolo fa forza senza cambiare lunghezza: non si accorcia (concentrica) e non si allunga (eccentrica).\nLa fai nella serie scritta prima di ISO. Dopo ISO trovi la posizione: -L massimo allungamento, -S massimo accorciamento, M a metà. Dopo la @ trovi per quanti secondi restare fermo.",
    example: { label: "Carico fisso + Isometrica: 2 × 7-10 + 2-ISO-L@10s", text: "Finite le ripetizioni rispettando il RIR, nella seconda serie resta fermo in massimo allungamento per 10 secondi." },
  },
  // Parametri della scheda
  {
    id: "riscaldamento", group: "parametri", name: "Serie di riscaldamento",
    aliases: ["riscaldamento"],
    text: "Le serie di riscaldamento sono quelle col pallino vuoto, prima delle allenanti. Si calcolano dal carico allenante:\n1 serie: 70% × 8 ripetizioni\n2 serie: 60% × 8 + 80% × 4\n3 serie: 50% × 8 + 70% × 4 + 90% × 2\nTra le serie di riscaldamento non serve il recupero indicato: bastano 45-90 secondi.",
  },
  {
    id: "volume", group: "parametri", name: "Serie e ripetizioni",
    aliases: ["volume"],
    text: "Il volume si scrive serie allenanti × intervallo di ripetizioni (minimo-massimo).\nLe ripetizioni sono quante volte ripeti il movimento. Le serie sono quante volte ripeti l'esercizio.\nLe serie allenanti hanno il pallino col numero (1 prima, 2 seconda...), quelle di riscaldamento il pallino vuoto.",
  },
  {
    id: "rir", group: "parametri", name: "RIR, ripetizioni in riserva",
    aliases: ["rir"],
    text: "Quante ripetizioni potresti ancora fare prima del cedimento tecnico, cioè prima di non riuscire a farne un'altra con la stessa tecnica (ROM e TUT). Il cedimento tecnico si sente perché la fase di spinta rallenta da sola.\nSe ci sono più numeri separati da un trattino, il primo vale per la prima serie, il secondo per la seconda e così via.\nSe il RIR non c'è (e l'approccio non prevede il cedimento in ogni serie, come la serie target), sei all'inizio del percorso e non hai ancora l'esperienza per stimarlo.",
    example: { label: "RIR 3", text: "Potrei fare ancora 3 ripetizioni prima del cedimento." },
  },
  {
    id: "rpe", group: "parametri", name: "RPE, percezione dello sforzo",
    aliases: ["rpe"],
    text: "Scala da 0 a 10 per misurare quanto senti faticoso lo sforzo. Si usa negli esercizi senza ripetizioni classiche, come il plank. Davanti ai numeri trovi scritto RPE.\n6 sufficientemente forte\n7 discretamente forte\n8 abbastanza pesante\n9 molto pesante\n10 sforzo massimale",
  },
  {
    id: "recupero", group: "parametri", name: "Recupero",
    aliases: ["recupero"],
    text: "I secondi tra una serie allenante e la successiva.\nNegli esercizi con un solo braccio o una sola gamba, inizia sempre dal lato più debole: il recupero è il tempo tra un lato e l'altro e poi di nuovo il primo. Se la differenza di forza è grande, non recuperare tra il lato debole e quello forte, ma solo dopo aver fatto anche il forte.\nTra le serie di riscaldamento bastano 45-90 secondi.",
  },
  {
    id: "tut", group: "parametri", name: "TUT, tempo sotto tensione",
    aliases: ["tut", "tempo sotto tensione"],
    text: "Il tempo totale di una ripetizione, diviso in quattro numeri: i secondi di ogni fase, in quest'ordine.\n1. Fase eccentrica: il muscolo si allunga e accompagni il carico senza farti trascinare. Nello squat è la discesa, nella lat machine la salita.\n2. Punto di allungamento: i secondi di fermo alla fine della fase eccentrica. Nello squat è quando sei accosciato, nella lat machine quando le braccia sono distese in alto.\n3. Fase concentrica: il muscolo si accorcia e fa forza per muovere il carico. È una durata minima, perché vicino al cedimento si allunga da sola. Nello squat è la salita, nella lat machine la discesa.\n4. Punto di accorciamento: i secondi di fermo alla fine della fase concentrica. Nello squat è quando sei in piedi, nella lat machine quando la sbarra è vicina al petto.",
    example: { label: "TUT 2-1-1-1", text: "2 secondi di fase eccentrica, 1 secondo fermo in allungamento, almeno 1 secondo di fase concentrica, 1 secondo fermo in accorciamento." },
  },
];

// Le metodiche da mostrare: quelle dell'app con i testi e i numeri del coach, più le sue.
let built = { from: null, list: METHODS, byId: null };
const pctText = v => String(Math.round(v * 10) / 10).replace(".", ",");
function withRules(m, t) {
  const own = t.methodTexts[m.id];
  if (own) return { ...m, text: own, example: undefined };
  if (m.id === "serie-target" && t.rmBonus !== 5) return { ...m, text: m.text.replace("5 ripetizioni in più", `${t.rmBonus} ripetizioni in più`), example: undefined };
  if (m.id === "riscaldamento" && Object.keys(t.warmup).length) {
    const lines = [1, 2, 3].map(n => {
      const rows = t.warmup[n] || { 1: [[70, 8]], 2: [[60, 8], [80, 4]], 3: [[50, 8], [70, 4], [90, 2]] }[n];
      return `${n} serie: ${rows.map(([p, r]) => `${pctText(p)}% × ${r}`).join(" + ")}`;
    });
    const all = m.text.split("\n");
    return { ...m, text: [all[0], ...lines, all.at(-1)].join("\n") };
  }
  return m;
}
function build() {
  const t = practice().training;
  if (built.from !== t) {
    const list = [...METHODS.map(m => withRules(m, t)), ...t.customMethods.map(m => ({ ...m, group: "coach", aliases: [m.name], text: m.text || "Chiedi al tuo coach come si esegue." }))];
    built = { from: t, list, byId: Object.fromEntries(list.map(m => [m.id, m])), aliases: aliasesOf(list) };
  }
  return built;
}
export const methodById = id => build().byId[id] || null;
// Guida: senza gli approcci che il coach ha spento (se compaiono in una scheda si riconoscono lo stesso).
export const guideMethods = () => {
  const off = new Set(practice().training.hiddenMethods.map(name => methodsIn(name)[0]));
  return build().list.filter(m => m.group === "parametri" || m.group === "coach" || !off.has(m.id));
};
// Voci del menu «Approccio»: quelle accese dell'app più le metodiche del coach.
export const approachNames = () => {
  const t = practice().training;
  return [...APPROACHES.filter(a => !t.hiddenMethods.includes(a)), ...t.customMethods.map(m => m.name)];
};
export const customMethodIn = text => {
  const id = methodsIn(text).find(x => x.startsWith("x-"));
  return id ? practice().training.customMethods.find(m => m.id === id) || null : null;
};

const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
// Alias dal più lungo al più corto: "back-off intensità" vince su "back-off", "drop meccanico" non diventa "drop set".
const aliasesOf = list => list.filter(m => m.group !== "parametri")
  .flatMap(m => m.aliases.map(a => ({ id: m.id, a: norm(a) })))
  .sort((x, y) => y.a.length - x.a.length);

// Riconosce le metodiche scritte nel campo dell'approccio, es. "Carico fisso + drop meccanico", "Target set @ 12RM",
// "3 × 7-10 + WD20%". Restituisce gli id in ordine di comparsa, senza doppioni.
export function methodsIn(text) {
  const raw = String(text || "");
  let t = ` ${norm(raw).replace(/[·,;/()]/g, " ")} `;
  const found = [];
  for (const { id, a } of build().aliases) {
    const re = new RegExp(`(^|[^a-z])${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=[^a-z]|$)`);
    const m = t.match(re);
    if (!m) continue;
    found.push({ id, at: m.index });
    t = t.slice(0, m.index) + " ".repeat(m[0].length) + t.slice(m.index + m[0].length); // non riconoscere due volte lo stesso pezzo
  }
  for (const m of METHODS) if (m.pattern && m.pattern.test(raw) && !found.some(f => f.id === m.id)) found.push({ id: m.id, at: raw.search(m.pattern) });
  // "@ 12 RM" da solo è una serie target.
  if (!found.length && /\d\s*RM\b/i.test(raw)) found.push({ id: "serie-target", at: 0 });
  return found.sort((x, y) => x.at - y.at).map(f => f.id).filter((id, i, all) => all.indexOf(id) === i);
}

// Il tipo del blocco A1/A2 nella seduta: drop meccanico e superserie si leggono dall'approccio o dalle note
// degli esercizi del blocco; se non c'è scritto niente resta "Jump set", come finora.
export function blockMethod(items) {
  const ids = (items || []).flatMap(ex => [...methodsIn(ex.load), ...methodsIn(ex.notes)]);
  return ["drop-meccanico", "superserie", "jump-set"].find(id => ids.includes(id)) || "jump-set";
}
