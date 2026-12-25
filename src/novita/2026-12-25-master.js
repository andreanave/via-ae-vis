import { ListChecks, ShieldCheck } from "lucide-react";

export default {
  date: "2026-12-25",
  items: [
    { for: ["master"], icon: ListChecks, title: "Sistemi dalla Panoramica", text: "Inviti scaduti e anomalie si risolvono dalla loro riga. Le altre righe aprono subito la persona giusta.", to: "/gestione" },
    { for: ["master"], icon: ShieldCheck, title: "Il tuo account si chiama Master", text: "Nome nuovo, stesso accesso. Se manca il codice dal telefono, la Panoramica te lo ricorda.", to: "/accesso" },
  ],
};
