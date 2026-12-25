import { KeyRound, LayoutDashboard, Settings2, UserPlus } from "lucide-react";

export default {
  date: "2026-12-24",
  items: [
    { for: ["master"], icon: LayoutDashboard, title: "Gestione più semplice", text: "Il menu ha cinque voci e ogni schermata mostra solo quello che serve più spesso.", to: "/gestione" },
    { for: ["master"], icon: UserPlus, title: "Inviti dentro Persone", text: "Gli inviti da accettare sono una linguetta di Persone. Per invitare c'è un pulsante solo.", to: "/gestione/inviti" },
    { for: ["master"], icon: KeyRound, title: "Aiuta a entrare", text: "Password, link di attivazione ed e-mail stanno insieme nella scheda della persona.", to: "/gestione/persone" },
    { for: ["master"], icon: Settings2, title: "Piattaforma", text: "Controlli, avvisi, IA, contenuti, stato e registro sono raccolti in un elenco solo.", to: "/gestione/piattaforma" },
  ],
};
