import { ListOrdered, Timer } from "lucide-react";

export default {
  date: "2026-12-27",
  items: [
    { for: ["coach"], icon: ListOrdered, title: "Sedute nell'ordine giusto", text: "In «Sedute svolte» gli esercizi compaiono nell'ordine in cui l'atleta li ha fatti.", to: "/" },
    { for: ["atleta"], module: "training", icon: ListOrdered, title: "Esercizi in ordine nello storico", text: "In «Le mie sedute» ritrovi gli esercizi nell'ordine in cui li hai fatti.", to: "/allenamento/storico" },
    { for: ["atleta", "coach"], module: "training", icon: Timer, title: "Plank in secondi", text: "Gli esercizi a tempo si leggono «50 kg × 30 s» e non entrano più nel volume in kg.", to: "/" },
  ],
};
