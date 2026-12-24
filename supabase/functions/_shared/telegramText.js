// Testi e pulsanti del bot Telegram, in un solo punto. Funzioni pure: le provano i test (tests/telegramText.test.js).
// Regola: mai valori dei check-in né altri dati di salute. Escono solo titoli, orari, conteggi e nomi di esercizi.
export const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const appLink = (base, link) => `${base}#${String(link || "/").startsWith("/") ? link || "/" : `/${link}`}`;
const button = (text, url) => ({ inline_keyboard: [[{ text, url }]] });
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const names = list => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} e ${list.at(-1)}`);

// ---------------------------------------------------------------- Avvisi personali (solo in privato)
const KINDS = {
  message: ["💬", "Apri la chat"],
  weekly_confirmed: ["📋", "Apri il check-in"],
  checkin_comment: ["📋", "Apri il report"],
  meal_note: ["🍽", "Apri nell'app"],
  program_active: ["🏋️", "Vedi la scheda"],
  appointment: ["📅", "Apri l'appuntamento"],
  community: ["👥", "Apri la bacheca"],
  reminder: ["⏰", "Apri nell'app"],
  digest: ["📊", "Apri il riepilogo"],
  notice: ["📣", "Leggi l'avviso"],
};
// Il titolo di un messaggio è il nome di chi scrive: da solo non dice cosa è successo.
const line = (kind, title) => (kind !== "message" ? "" : / · nuovo (post|video)$/.test(title) || /^Comunicato di /.test(title) || / · fatto$/.test(title) ? "" : "Ti ha scritto in chat.");

export function privateNotice({ kind = "", title = "", link = "/", studio = "" }, base) {
  const [icon, action] = KINDS[kind] || ["🔔", "Apri nell'app"];
  const rows = [`${icon} <b>${esc(title)}</b>`, line(kind, title), studio && `\n<i>${esc(studio)}</i>`].filter(Boolean);
  return { text: rows.join("\n"), reply_markup: button(action, appLink(base, link)) };
}

// ---------------------------------------------------------------- Avvisi nel gruppo coach-atleta
export function groupNotice({ kind, body = "", link = "/", exercises = [] }, base) {
  const at = body ? ` <b>${esc(body)}</b>` : "";
  if (kind === "program") return { text: "🏋️ <b>C'è una scheda nuova</b>", reply_markup: button("Vedi la scheda", appLink(base, link)) };
  if (kind === "video") {
    const list = (exercises || []).map(e => `• <b>${esc(e.name)}</b>${e.film ? `: ${esc(e.film)}` : ""}`);
    if (!list.length) return null;
    return { text: `🎥 <b>Seduta finita. ${list.length === 1 ? "Manca un video" : `Mancano ${list.length} video`}</b>\n${list.join("\n")}\n\nMandalo qui: ci penso io a segnalarlo al coach.` };
  }
  const text = { reminder: `📅 Promemoria: appuntamento il${at}`, cancelled: `📅 Appuntamento annullato${body ? `:${at}` : ""}`,
    moved: `📅 Appuntamento spostato${body ? ` al${at}` : ""}`, appointment: `📅 Nuovo appuntamento${body ? ` il${at}` : ""}` }[kind];
  return text ? { text: kind === "reminder" && !body ? "📅 Promemoria: hai un appuntamento" : text, reply_markup: button("Apri nell'app", appLink(base, "/")) } : null;
}

// Messaggio della chat dell'app copiato nel gruppo.
export const mirrorText = m => `<b>${esc(m.sender)}</b>${m.kind === "post" ? " · nuovo post" : m.kind === "announcement" ? " · comunicato" : ""}\n${esc(String(m.body).slice(0, 3500))}`;

// ---------------------------------------------------------------- Video
// Un video vero e proprio: normale, tondo o mandato come file. Le GIF no.
export const isVideo = msg => Boolean(msg?.video || msg?.video_note || String(msg?.document?.mime_type || "").startsWith("video/"));

const words = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(w => w.length > 2);
const FILLER = new Set(["con", "alla", "allo", "sul", "sulla", "del", "della", "dei", "alle", "per", "una", "uno", "video", "serie", "ultima", "the"]);
const keys = s => words(s).filter(w => !FILLER.has(w));

// Di quale esercizio è il video? Dalla didascalia, se ne indica uno solo; altrimenti dall'unico video ancora da mandare.
export function guessExercise(caption, list) {
  const said = new Set(keys(caption));
  if (said.size) {
    const scored = list.map(x => { const k = keys(x.name); const hit = k.filter(w => said.has(w)).length; return { x, hit, all: k.length > 0 && hit === k.length }; }).filter(s => s.hit);
    const best = Math.max(0, ...scored.map(s => s.hit));
    const top = scored.filter(s => s.hit === best);
    if (top.length === 1) return top[0].x;
    const full = top.filter(s => s.all);
    if (full.length === 1) return full[0].x;
    const waiting = top.filter(s => s.x.pending);
    if (waiting.length === 1) return waiting[0].x;
    if (top.length) return null;
  }
  const pending = list.filter(x => x.pending);
  return pending.length === 1 ? pending[0] : null;
}

// Pulsanti per scegliere l'esercizio, uno per riga (i nomi sono lunghi). callback_data al massimo 64 byte.
export function exerciseKeyboard(post, list, skip) {
  const seen = new Set();
  const rows = list.filter(x => x.id !== skip && !seen.has(x.name) && seen.add(x.name)).slice(0, 8)
    .map(x => [{ text: `${x.pending ? "🎥 " : ""}${x.name}`.slice(0, 60), callback_data: `v:${post}:${String(x.id).slice(0, 8)}` }]);
  return { inline_keyboard: [...rows, [{ text: "Nessuno di questi", callback_data: "v:no" }]] };
}
export const savedVideoText = name => (name ? `✅ <b>${esc(name)}</b>: segnalato al coach nell'app.` : "✅ Video segnalato al coach nell'app.");
export const parseChoice = data => {
  if (data === "v:no") return { none: true };
  const m = String(data || "").match(/^v:([0-9a-f-]{36}):([0-9a-f]{8}|list)$/);
  return m ? { post: m[1], pick: m[2] } : null;
};
export const changeKeyboard = post => ({ inline_keyboard: [[{ text: "Non è questo esercizio", callback_data: `v:${post}:list` }]] });

export function pendingVideosText(list) {
  if (!list.length) return "👌 Nessun video da mandare.";
  const day = d => String(d || "").split("-").slice(1).reverse().join("/");
  return `🎥 <b>${list.length === 1 ? "Un video da mandare" : `${list.length} video da mandare`}</b>\n${list.slice(0, 15).map(v => `• <b>${esc(v.name)}</b>${v.film ? `: ${esc(v.film)}` : ""} <i>(${day(v.day)})</i>`).join("\n")}`;
}

// ---------------------------------------------------------------- Comandi in privato
export function todayText(rows) {
  return rows.map(r => {
    const out = [`<b>${esc(r.name || "Oggi")}, la tua giornata</b>`];
    for (const a of r.appointments || []) out.push(`📅 ${esc(a.when)} ${esc(a.title)}`);
    if (r.unread) out.push(`💬 ${plural(r.unread, "messaggio da leggere", "messaggi da leggere")}`);
    if (r.videos) out.push(`🎥 ${r.coach ? plural(r.videos, "video da guardare", "video da guardare") : plural(r.videos, "video da mandare", "video da mandare")}`);
    if (r.weeklies) out.push(`📋 ${plural(r.weeklies, "check-in settimanale arrivato", "check-in settimanali arrivati")} nelle ultime 24 ore`);
    if (r.report > 0) out.push(`⏰ Report di oggi: ${plural(r.report, "voce da compilare", "voci da compilare")}`);
    if (out.length === 1) out.push("👌 Niente in sospeso.");
    return out.join("\n");
  }).join("\n\n");
}
export const helpText = studio => [`<b>${studio ? `Il bot di ${esc(studio)}` : "Cosa posso fare"}</b>`,
  "Qui ti mando gli avvisi dell'app: messaggi, appuntamenti, scheda nuova e promemoria.", "",
  "/oggi · cosa c'è in sospeso oggi", "/avvisi · scegli quali ricevere e quando", "/stop · smetti di ricevere avvisi"].join("\n");
export const groupHelpText = () => ["<b>Cosa faccio in questo gruppo</b>",
  "• Copio qui la chat dell'app e porto nell'app quello che scrivete qui.",
  "• Se l'atleta manda un video lo segnalo al coach, con l'esercizio. Il video resta su Telegram.",
  "• Ricordo i video da mandare e gli appuntamenti.", "",
  "/video · video ancora da mandare", "/appuntamento · il prossimo appuntamento", "/scollega · il bot smette (solo il coach)", "",
  "<i>Dati del report e della salute non passano mai di qui.</i>"].join("\n");
export const linkedText = (name, studio) => `<b>Fatto, ${esc(name)}</b>\n${studio ? `Da ora ${esc(studio)} ti avvisa qui` : "Da ora ti avviso qui"}, in privato: messaggi, appuntamenti, scheda nuova e promemoria.\n\nScrivi /oggi per vedere cosa c'è in sospeso.`;
export const groupLinkedText = ({ studio, welcome } = {}) => [`<b>Gruppo collegato${studio ? ` a ${esc(studio)}` : ""}</b>`, welcome ? esc(welcome) : "",
  "", "Mancano due conferme nell'app, in Collegamenti:", "1. il coach conferma il gruppo;", "2. l'atleta collega il suo Telegram e permette di copiare la chat.",
  "", "Poi scrivi /aiuto per vedere cosa so fare."].filter((r, i, a) => r || a[i - 1]).join("\n");
