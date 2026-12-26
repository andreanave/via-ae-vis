// Informativa sui dati, scritta per chi usa l'app. Il titolare è lo studio che segue l'atleta; per chi usa l'app da solo è NaveLab.
// La versione si salva con il consenso: se il testo cambia, cambia anche la versione.
// Testo approvato da Nave il 26/12; il parere di un consulente resta consigliato (docs/DECISIONI.md, «Privacy e inviti»).
export const NOTICE_VERSION = "2026-12-27";
// Nave 26/12: 18 anni per chi usa l'app da solo; con uno studio dai 16, e dei minorenni risponde lo studio.
export const minAge = solo => solo ? 18 : 16;

export const controllerLine = c => [c?.name || "Il tuo studio", c?.address, c?.tax_id && `P. IVA o codice fiscale ${c.tax_id}`].filter(Boolean).join(", ");
// Mancano i dati con cui una persona può davvero scrivere al titolare. NaveLab è un progetto personale: l'indirizzo di casa non si chiede.
export const controllerIncomplete = (c, person = false) => !(c?.name?.trim() && (person || c?.address?.trim()) && c?.email?.trim());

// controllers: uno per ogni studio (o coach senza studio) che segue la persona.
export function privacyNotice({ controllers = [], platform = null, solo = false } = {}) {
  const list = controllers.length ? controllers : [platform || { name: "NaveLab" }];
  const who = `${list.map(controllerLine).join("; ")}.${solo ? "" : ` ${platform?.name || "NaveLab"} gestisce l'app per suo conto.`}`;
  const mails = [...new Set(list.map(c => c?.email).filter(Boolean))];
  return [
    ["Chi è il titolare dei dati", `${who}${mails.length ? ` Per ogni richiesta scrivi a ${mails.join(" o ")}.` : solo ? "" : " Per ogni richiesta scrivi al tuo coach."}`],
    ["Cosa registri", "Allenamenti, dieta, peso, sonno, sensazioni, note, foto e messaggi. Molti sono dati sulla tua salute: si usano solo con il tuo consenso."],
    ["A cosa servono", solo ? "A farti vedere piano, progressi e riepiloghi." : "A farti seguire dal tuo coach e a farti vedere piano, progressi e riepiloghi."],
    ["Chi li vede", solo ? "Solo tu. Chi gestisce l'app può aprirli soltanto se glielo permetti tu, per i giorni che scegli."
      : "Il coach che ti segue, per le aree che segue. Chi gestisce l'app può aprirli per darti assistenza. Gli altri atleti vedono solo quello che pubblichi nella community."],
    ["Età minima", solo ? `${minAge(true)} anni.` : `${minAge(false)} anni. Se hai meno di 18 anni ne risponde lo studio che ti segue, che si accorda con i tuoi genitori.`],
    ["Dove stanno", "In un database nell'Unione Europea, con copie di sicurezza cifrate. Ci appoggiamo a fornitori per database, sito e invio delle e-mail. Telegram e Google Calendar ricevono qualcosa solo se li colleghi tu. Non vendiamo i dati e non facciamo pubblicità."],
    ["Intelligenza artificiale", solo ? "Parte spenta. Se un giorno sarà attiva, riceverà solo la foto o il testo che scegli di mandare."
      : "Riceve la foto o il testo che scegli di mandare, senza il tuo nome. Il riassunto della settimana per il coach parte solo se lo accetti a parte."],
    ["Per quanto tempo", "Finché usi l'app. Quando l'account viene cancellato, i dati spariscono subito dall'app ed entro 90 giorni dalle copie di sicurezza."],
    ["I tuoi diritti", `Puoi vedere, scaricare e correggere i tuoi dati, ${solo ? "ed eliminare l'account" : "ritirare il consenso e chiedere la cancellazione"} dalle impostazioni. Puoi anche rivolgerti al Garante per la protezione dei dati personali.`],
    ["Cosa l'app non fa", "Non dà consigli medici e non sostituisce il medico."],
  ];
}
