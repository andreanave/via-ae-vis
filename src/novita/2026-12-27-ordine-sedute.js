import { ListOrdered } from "lucide-react";

export default {
  date: "2026-12-27",
  items: [
    { for: ["coach"], icon: ListOrdered, title: "Sedute nell'ordine giusto", text: "In «Sedute svolte» gli esercizi compaiono nell'ordine in cui l'atleta li ha fatti.", to: "/" },
    { for: ["atleta"], module: "training", icon: ListOrdered, title: "Esercizi in ordine nello storico", text: "In «Le mie sedute» ritrovi gli esercizi nell'ordine in cui li hai fatti.", to: "/allenamento/storico" },
  ],
};
