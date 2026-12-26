// Cosa vede un coach, area per area: si legge prima di accettare il suo invito.
export const COACH_SEES = {
  training: "Scheda, sedute, carichi e note di allenamento, anche quelli già registrati",
  nutrition: "Piano alimentare, pasti segnati, ricette e note sui pasti, anche passati",
  checkin: "Check-in di ogni giorno e settimanali con peso, sonno e note, anche passati",
};
export const coachSees = modules => ["training", "nutrition", "checkin"].filter(m => (modules || []).includes(m)).map(m => ({ module: m, text: COACH_SEES[m] }));
export const keepsOwn = (own, invited) => (own || []).filter(m => !(invited || []).includes(m));
