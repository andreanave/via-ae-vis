import { Palette } from "lucide-react";

export default {
  date: "2026-12-24",
  items: [
    { for: ["atleta"], icon: Palette, title: "Scegli il tuo colore", text: "Dieci tinte per la tua app: apri il profilo e tocca Colore. Puoi sempre tornare a quella dello studio." },
    { for: ["coach"], icon: Palette, title: "Ogni atleta ha il suo colore", text: "Il colore dello studio resta quello di partenza. Chi vuole ne sceglie un altro, solo per sé.", to: "/metodo" },
  ],
};
