// Testo che chi entra da solo legge prima di acconsentire. La versione si salva con il consenso: se il testo cambia,
// cambia anche la versione. Provvisorio: prima di invitare persone vere lo deve rivedere un consulente privacy.
export const NOTICE_VERSION = "2026-12-25";

export const NOTICE = [
  ["Cosa registri", "Allenamenti, dieta, peso, sonno, sensazioni e note. Alcuni sono dati sulla tua salute: servono solo a farti vedere piano, progressi e riepiloghi."],
  ["Chi li vede", "Solo tu. Chi gestisce l'app può aprirli soltanto se glielo permetti tu, per i giorni che scegli."],
  ["Dove stanno", "In un database nell'Unione Europea. Non li vendiamo e non li usiamo per la pubblicità."],
  ["Intelligenza artificiale", "Parte spenta. Se un giorno sarà attiva, riceverà solo la foto o il testo che scegli di mandare."],
  ["Quando vuoi", "Puoi scaricare tutto, correggere quasi tutto ed eliminare il tuo account dalle impostazioni."],
  ["Cosa l'app non fa", "Non crea diete né schede e non dà consigli medici."],
];

// Cosa vede un coach, area per area: si legge prima di accettare il suo invito.
export const COACH_SEES = {
  training: "Scheda, sedute, carichi e note di allenamento, anche quelli già registrati",
  nutrition: "Piano alimentare, pasti segnati, ricette e note sui pasti, anche passati",
  checkin: "Check-in di ogni giorno e settimanali con peso, sonno e note, anche passati",
};
export const coachSees = modules => ["training", "nutrition", "checkin"].filter(m => (modules || []).includes(m)).map(m => ({ module: m, text: COACH_SEES[m] }));
export const keepsOwn = (own, invited) => (own || []).filter(m => !(invited || []).includes(m));
