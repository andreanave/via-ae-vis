// Messaggi leggibili per gli errori delle funzioni del database.
const MESSAGES = {
  invite_not_found: "Questo invito non esiste. Chiedi al tuo coach un nuovo link.",
  invite_already_used: "Questo invito è già stato usato.",
  invite_expired: "L'invito è scaduto. Chiedi al tuo coach di mandartene uno nuovo.",
  invite_email_mismatch: "Sei entrato con un'e-mail diversa da quella dell'invito. Esci ed entra con l'e-mail giusta.",
  not_authenticated: "Devi prima accedere.",
  forbidden: "Non hai i permessi per questa operazione.",
  label_photo_required: "Per l'approvazione da etichetta serve la foto dell'etichetta.",
  label_photo_not_found: "La foto dell'etichetta non risulta caricata: riprova a scattarla.",
  invalid_provenance: "Provenienza dei valori non valida.",
  same_food: "Scegli una voce diversa da quella da accorpare.",
  target_merged: "Quella voce è già stata accorpata a un'altra: scegli la voce principale.",
  read_only: "Stai vedendo l'app di un'altra persona: qui non si può modificare nulla.",
  not_professional: "La persona scelta non è un professionista.",
  not_athlete: "La persona scelta non è un atleta.",
  no_modules: "Scegli almeno un modulo.",
  invalid_email: "Controlla l'indirizzo e-mail.",
  email_taken: "Questa e-mail è già di un altro account.",
  already_linked: "Questa persona è già seguita da questo coach.",
  already_professional: "Questa e-mail è già di un coach.",
  master_locked: "L'account del super amministratore non si può modificare da qui.",
  demo_no_login: "L'atleta di prova non ha un accesso: guardalo con «Vedi l'app come».",
  person_not_found: "Questa persona non esiste più.",
  not_demo: "Questo non è un atleta di prova: non si può eliminare da qui.",
  invalid_fix: "Questa anomalia si sistema a mano: apri la scheda.",
  invalid_kind: "Questa correzione non è disponibile per questa registrazione.",
  invalid_day: "Scegli un giorno da un anno fa a domani.",
  day_taken: "Quel giorno ha già la sua compilazione: spostandola qui se ne perderebbe una.",
  record_not_found: "Questa registrazione è già cambiata. Riapri l'elenco e riprova.",
  same_person: "Scegli due account diversi.",
  different_role: "I due account hanno ruoli diversi: prima metti lo stesso ruolo.",
  person_suspended: "L'account da tenere è sospeso: prima riattivalo.",
  other_login: "Uno dei due entra con Google o un altro servizio: questi account non si possono unire da qui.",
  studio_not_found: "Questo studio non esiste più.",
  studio_suspended: "Lo studio è sospeso: prima riattivalo.",
  link_not_found: "Questo rapporto non esiste più.",
};

export const rpcErrorMessage = error => {
  const msg = `${error?.code || ""} ${error?.message || ""}`;
  const key = Object.keys(MESSAGES).find(k => msg.includes(k));
  return key ? MESSAGES[key] : "Qualcosa non è andato a buon fine. Riprova.";
};
