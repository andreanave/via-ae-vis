// Atleta autonomo (Nave 24/12): cosa gestisce da solo in questo momento. Lo riempie SoloProvider prima di disegnare le
// schermate, e da qui lo leggono anche le funzioni fuori da React (messaggi al coach, testi, esportazione).
// Pagine aperte da un link (invito, attivazione, conferma) su cui si entra nell'account restando lì: l'arrivo della sessione
// non deve ricostruirle, altrimenti l'esito appena mostrato sparisce e il link risulta «già usato».
export const isLinkPage = pathname => /^\/(attiva|invito)\/|^\/conferma$/.test(pathname || "");
const NONE = { solo: false, followed: true, modules: [], canLeave: false, canStart: false, supportUntil: null };
let state = NONE;

export const parseSolo = raw => (raw && typeof raw.solo === "boolean" ? {
  solo: raw.solo, followed: Boolean(raw.followed), modules: raw.modules || [],
  canLeave: Boolean(raw.can_leave), canStart: Boolean(raw.can_start), supportUntil: raw.support_until || null,
} : NONE);
export const setSoloState = next => { state = next || NONE; };
export const soloState = () => state;

// Senza nessun coach: niente chat, niente «arriva al coach», marchio neutro.
export const isAlone = () => state.solo && !state.followed;
// Quel modulo lo gestisce l'atleta, anche se per il resto ha un coach.
export const ownsModule = module => state.modules.includes(module);
// Chi guarda è un atleta autonomo: negli editor nati per il coach i testi parlano a chi scrive per sé.
export const isSolo = () => state.solo;
