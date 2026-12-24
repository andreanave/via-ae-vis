import { ImageDown, PartyPopper } from "lucide-react";

export default {
  date: "2026-12-24",
  items: [
    { for: ["atleta"], icon: PartyPopper, title: "Il tuo anno, da sfogliare", text: "Il riepilogo di quello che hai fatto, una pagina alla volta. Salvi o condividi quelle che vuoi.", to: "/anno" },
    { for: ["atleta"], module: "training", icon: ImageDown, title: "La seduta nelle storie", text: "A fine allenamento tocca «Condividi»: trovi un'immagine pronta con i tuoi numeri.", to: "/allenamento" },
  ],
};
