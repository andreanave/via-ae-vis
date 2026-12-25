import { AtSign, House } from "lucide-react";

export default {
  date: "2026-12-25",
  items: [
    { for: ["atleta", "coach", "master"], icon: AtSign, title: "Cambio e-mail più chiaro", text: "Arrivano due conferme e ognuna dice per quale indirizzo è. Se scrivi male l'indirizzo, l'app te lo dice subito.", to: "/accesso" },
    { for: ["atleta", "coach"], icon: House, title: "Mettere l'app sulla schermata Home", text: "La Guida all'app nel profilo ora spiega i passaggi per ogni telefono e browser.", to: "/" },
    { for: ["master"], icon: House, title: "Messaggi con l'indirizzo dell'app", text: "Inviti e link di attivazione dicono anche dove trovare l'app dopo. Al primo accesso una guida aiuta a cambiare icona.", to: "/gestione/persone" },
  ],
};
