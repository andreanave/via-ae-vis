// Configurazione passo passo di uno studio o di un professionista (Nave 23/12).
// Non ha impostazioni sue: mostra una alla volta quelle dell'app, con i valori che ci sono già.
export const SETUP_STEPS = [
  { key: "aspetto", short: "Aspetto", title: "Il tuo studio", sub: "Nome, logo e colore: li vedono i coach e gli atleti dello studio. Quello che non cambi resta com'è." },
  { key: "allenamento", short: "Allenamento", title: "Come alleni", sub: "Metodiche, ripetizioni e riscaldamento. Cambia solo quello che fai in modo diverso." },
  { key: "alimentazione", short: "Nutrizione", title: "Come imposti la dieta", sub: "Sostituzioni, tolleranze e regole dei pasti." },
  { key: "questionario", short: "Questionario", title: "Le domande per chi inizia", sub: "Il questionario che ogni nuovo atleta riceve al primo accesso." },
  { key: "strumenti", short: "Strumenti", title: "I tuoi strumenti", sub: "Notifiche, calendario e archivi. Puoi tornarci quando vuoi." },
  { key: "atleta", short: "Invito", title: "Il primo atleta", sub: "Manda un invito, oppure fallo più avanti dalla prima pagina." },
];
const KEYS = SETUP_STEPS.map(s => s.key);
export const doneSteps = progress => KEYS.filter(k => (progress || []).includes(k));
// Da dove si riprende: il primo passo non ancora visto, o il primo se sono stati visti tutti.
export const resumeStep = progress => KEYS.find(k => !(progress || []).includes(k)) || KEYS[0];
export const nextStep = key => KEYS[KEYS.indexOf(key) + 1] || null;
