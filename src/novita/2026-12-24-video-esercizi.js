import { CirclePlay } from "lucide-react";

export default {
  date: "2026-12-24",
  items: [
    { for: ["atleta"], module: "training", icon: CirclePlay, title: "Il video dentro l'esercizio", text: "In seduta tocca «Guarda la tecnica»: il video si apre lì, senza uscire dall'allenamento.", to: "/allenamento" },
    { for: ["coach"], icon: CirclePlay, title: "Video degli esercizi", text: "Incolla un link di YouTube, Vimeo o Drive: l'atleta lo guarda senza uscire dalla seduta.", to: "/esercizi" },
  ],
};
