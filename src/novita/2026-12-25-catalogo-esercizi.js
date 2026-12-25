import { Combine, PersonStanding, Users } from "lucide-react";

export default {
  date: "2026-12-25",
  items: [
    { for: ["coach"], icon: PersonStanding, title: "Catalogo esercizi più chiaro", text: "Ogni esercizio mostra il muscolo che lavora. In cima scegli la zona del corpo con un tocco.", to: "/esercizi" },
    { for: ["coach"], icon: Users, title: "Chi fa ogni esercizio", text: "Aprilo per vedere video, istruzioni e gli atleti che ce l'hanno nella scheda attiva.", to: "/esercizi" },
    { for: ["coach"], icon: Combine, title: "Unisci i doppioni, archivia il resto", text: "Unisci due esercizi uguali o togli dall'elenco quelli che non usi. Lo storico degli atleti resta.", to: "/esercizi" },
  ],
};
