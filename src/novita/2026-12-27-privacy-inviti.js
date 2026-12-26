import { Link2, ShieldCheck, UserPlus } from "lucide-react";

export default {
  date: "2026-12-27",
  items: [
    { for: ["atleta"], icon: ShieldCheck, title: "I tuoi dati, più chiari", text: "In Privacy leggi chi li tratta, ritiri il consenso o chiedi di cancellare l'account.", to: "/privacy" },
    { for: ["coach"], icon: UserPlus, title: "Inviti con un link", text: "Non serve più l'e-mail: mandi il link e l'atleta scrive la sua. Gli inviti in attesa sono nella stessa finestra.", to: "/" },
    { for: ["coach"], icon: ShieldCheck, title: "Titolare dei dati", text: "Ne «Il mio metodo», voce Privacy, il titolare scrive i dati dello studio per l'informativa.", to: "/metodo?sez=privacy" },
    { for: ["master"], icon: Link2, title: "Inviti senza e-mail", text: "Un link per un atleta di uno studio o autonomo. Le richieste di cancellazione sono in Da sistemare.", to: "/gestione/inviti" },
  ],
};
